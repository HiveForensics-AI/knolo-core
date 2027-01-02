import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as autoRebuild from '../dist/auto-rebuild.js';

const { runConfiguredRebuild } = autoRebuild;

test('runConfiguredRebuild resolves without rejecting on synchronous spawn errors for valid specs', async () => {
  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: 'C:\\tools\\nonexistent-hook.cmd',
      args: ['bad\nline'],
      timeoutMs: 5_000,
    })
  );
  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: 'nonexistent-knolo-rebuild-binary-xyz',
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

test('resolveRebuildSpawn quotes cmd delimiters, escapes percent and trailing backslashes, rejects quotes, and validates spec', () => {
  const { resolveRebuildSpawn } = autoRebuild;
  const quoted = resolveRebuildSpawn(
    {
      command: 'C:\\tools\\hook.cmd',
      args: [
        '--flag=val',
        'a,b',
        'a;b',
        '%TEMP%',
        'C:\\My Dir\\',
        'a\\%TEMP%\\',
      ],
    },
    'win32',
    { ComSpec: 'C:\\Windows\\System32\\cmd.exe' }
  );
  assert.deepEqual(quoted.args, [
    '/d',
    '/s',
    '/c',
    '"C:\\tools\\hook.cmd "--flag=val" "a,b" "a;b" ""^%"TEMP"^%"" "C:\\My Dir\\\\" "a\\\\"^%"TEMP"^%"\\\\""',
  ]);

  assert.throws(
    () =>
      resolveRebuildSpawn(
        { command: 'C:\\tools\\hook.cmd', args: ['a" & calc'] },
        'win32',
        {}
      ),
    /double-quote/i
  );

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const badSpec of [
    null,
    revoked,
    { command: 123, args: [] },
    { command: 'node', args: revoked },
    { command: 'node', args: [123] },
  ]) {
    assert.throws(
      () => resolveRebuildSpawn(badSpec, 'win32', {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Rebuild spec/.test(err.message)
    );
  }
  const revokedEnvRes = resolveRebuildSpawn(
    { command: 'C:\\tools\\hook.cmd', args: ['ok'] },
    'win32',
    revoked
  );
  assert.equal(revokedEnvRes.command, 'C:\\Windows\\System32\\cmd.exe');
});

test(
  'runConfiguredRebuild preserves =, comma, semicolon, %TEMP%, and trailing backslashes across Windows .cmd hooks',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), 'knolo-mcp-cmd-quote-edge-')
    );
    t.after(() => rm(root, { recursive: true, force: true }));

    const hookPath = path.join(root, 'capture args.cmd');
    const outPath = path.join(root, 'captured.json');
    const helperPath = path.join(root, 'capture.mjs');
    await writeFile(
      helperPath,
      "import { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)), 'utf8');\n"
    );
    await writeFile(
      hookPath,
      `@echo off\r\n"${process.execPath}" "${helperPath}" %1 %2 %3 %4 %5 %6\r\n`
    );

    const expectedArgs = ['--flag=val', 'a,b', 'a;b', '%TEMP%', 'C:\\My Dir\\'];
    await runConfiguredRebuild({
      command: hookPath,
      args: [outPath, ...expectedArgs],
      timeoutMs: 15_000,
    });

    const captured = JSON.parse(await readFile(outPath, 'utf8'));
    assert.deepEqual(captured, expectedArgs);
  }
);
