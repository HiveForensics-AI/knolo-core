import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as autoRebuild from '../dist/auto-rebuild.js';

const { runConfiguredRebuild } = autoRebuild;

test('runConfiguredRebuild resolves without rejecting on synchronous spawn errors', async () => {
  await assert.doesNotReject(() =>
    runConfiguredRebuild({ command: '', args: [], timeoutMs: 5_000 })
  );
  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: 'knolo\0bad',
      args: [],
      timeoutMs: 5_000,
    })
  );
});

test('resolveRebuildSpawn wraps Windows .cmd/.bat hooks via cmd.exe and leaves native/POSIX commands untouched', () => {
  assert.equal(typeof autoRebuild.resolveRebuildSpawn, 'function');
  const { resolveRebuildSpawn } = autoRebuild;

  const winCmd = resolveRebuildSpawn(
    {
      command: 'C:\\Users\\Me User\\knolo-box.cmd',
      args: ['build', '--config', 'C:\\My Box\\box.json', ''],
    },
    'win32',
    { ComSpec: 'C:\\Windows\\System32\\cmd.exe' }
  );
  assert.equal(winCmd.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(winCmd.windowsVerbatimArguments, true);
  assert.deepEqual(winCmd.args, [
    '/d',
    '/s',
    '/c',
    '""C:\\Users\\Me User\\knolo-box.cmd" build --config "C:\\My Box\\box.json" """',
  ]);

  const winBatFallback = resolveRebuildSpawn(
    { command: 'C:\\tools\\REBUILD.BAT', args: ['--quick'] },
    'win32',
    {}
  );
  assert.equal(winBatFallback.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(winBatFallback.windowsVerbatimArguments, true);
  assert.deepEqual(winBatFallback.args, [
    '/d',
    '/s',
    '/c',
    '"C:\\tools\\REBUILD.BAT --quick"',
  ]);

  const winExe = resolveRebuildSpawn(
    { command: 'C:\\Program Files\\nodejs\\node.exe', args: ['build.mjs'] },
    'win32',
    {}
  );
  assert.deepEqual(winExe, {
    command: 'C:\\Program Files\\nodejs\\node.exe',
    args: ['build.mjs'],
  });

  const linuxCmd = resolveRebuildSpawn(
    { command: '/tmp/rebuild.cmd', args: ['--fast'] },
    'linux',
    {}
  );
  assert.deepEqual(linuxCmd, {
    command: '/tmp/rebuild.cmd',
    args: ['--fast'],
  });

  assert.throws(
    () =>
      resolveRebuildSpawn(
        { command: 'C:\\tools\\hook.cmd', args: ['ok\ncalc'] },
        'win32',
        {}
      ),
    /CR, LF, or NUL/
  );
});

test(
  'runConfiguredRebuild executes Windows .cmd hooks with spaces in paths and refuses newline injection',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), 'knolo-mcp-cmd-rebuild-')
    );
    t.after(() => rm(root, { recursive: true, force: true }));

    const hookDir = path.join(root, 'hook dir');
    const outDir = path.join(root, 'out dir');
    await mkdir(hookDir, { recursive: true });
    await mkdir(outDir, { recursive: true });

    const hookPath = path.join(hookDir, 'run rebuild.cmd');
    const markerPath = path.join(outDir, 'marker file.txt');
    const helperPath = path.join(hookDir, 'write-marker.mjs');
    await writeFile(
      helperPath,
      "import { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv[2], process.argv[3], 'utf8');\n"
    );
    await writeFile(
      hookPath,
      `@echo off\r\n"${process.execPath}" "${helperPath}" %1 %2\r\n`
    );

    await runConfiguredRebuild({
      command: hookPath,
      args: [markerPath, 'rebuilt ok'],
      timeoutMs: 15_000,
    });

    const written = await readFile(markerPath, 'utf8');
    assert.equal(written, 'rebuilt ok');

    const blockedPath = path.join(outDir, 'blocked.txt');
    await assert.doesNotReject(() =>
      runConfiguredRebuild({
        command: hookPath,
        args: [blockedPath, 'bad\nline'],
        timeoutMs: 5_000,
      })
    );
    await assert.rejects(() => readFile(blockedPath, 'utf8'), {
      code: 'ENOENT',
    });
  }
);
