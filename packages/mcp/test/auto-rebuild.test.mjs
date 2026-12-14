import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  resolveRebuildCommand,
  runConfiguredRebuild,
} from '../dist/auto-rebuild.js';

test('resolveRebuildCommand wraps .cmd and .bat shims through cmd.exe on Windows only', () => {
  const env = { ComSpec: 'C:\\Windows\\System32\\cmd.exe' };

  const cmdWithSpaces = resolveRebuildCommand(
    {
      command: 'C:\\Program Files\\knolo\\knolo-box.cmd',
      args: ['build', '--config', 'C:\\Users\\Alice Smith\\.knolo\\box.json'],
    },
    'win32',
    env
  );
  assert.equal(cmdWithSpaces.file, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(cmdWithSpaces.windowsVerbatimArguments, true);
  assert.deepEqual(cmdWithSpaces.args, [
    '/d',
    '/s',
    '/c',
    '""C:\\Program Files\\knolo\\knolo-box.cmd" build --config "C:\\Users\\Alice Smith\\.knolo\\box.json""',
  ]);

  const batUpper = resolveRebuildCommand(
    { command: 'C:\\bin\\rebuild.BAT', args: ['--fast'] },
    'win32',
    env
  );
  assert.equal(batUpper.file, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(batUpper.windowsVerbatimArguments, true);
  assert.deepEqual(batUpper.args, [
    '/d',
    '/s',
    '/c',
    'C:\\bin\\rebuild.BAT --fast',
  ]);

  const nativeExe = resolveRebuildCommand(
    { command: 'C:\\Program Files\\nodejs\\node.exe', args: ['build.mjs'] },
    'win32',
    env
  );
  assert.equal(nativeExe.file, 'C:\\Program Files\\nodejs\\node.exe');
  assert.equal(nativeExe.windowsVerbatimArguments, false);
  assert.deepEqual(nativeExe.args, ['build.mjs']);

  const posixCmd = resolveRebuildCommand(
    { command: '/usr/local/bin/knolo-box.cmd', args: ['build'] },
    'linux',
    env
  );
  assert.equal(posixCmd.file, '/usr/local/bin/knolo-box.cmd');
  assert.equal(posixCmd.windowsVerbatimArguments, false);
  assert.deepEqual(posixCmd.args, ['build']);
});

test('runConfiguredRebuild resolves instead of rejecting on synchronous spawn errors', async () => {
  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: 'invalid\0command',
      args: ['build'],
      timeoutMs: 1_000,
    })
  );
  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: process.execPath,
      args: ['bad\0arg'],
      timeoutMs: 1_000,
    })
  );
});

test(
  'runConfiguredRebuild executes a .cmd shim with spaces in both path and arguments on Windows',
  { skip: process.platform !== 'win32' },
  async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knolo mcp rebuild '));
    try {
      const marker = path.join(dir, 'args out.json');
      const helper = path.join(dir, 'record args.mjs');
      const shim = path.join(dir, 'knolo box.cmd');
      writeFileSync(
        helper,
        `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv.slice(2)));\n`
      );
      writeFileSync(shim, `@"${process.execPath}" "${helper}" %*\r\n`);

      const argWithSpace = path.join(dir, 'my box config.json');
      await runConfiguredRebuild({
        command: shim,
        args: ['build', '--config', argWithSpace],
        timeoutMs: 10_000,
      });

      const recorded = JSON.parse(readFileSync(marker, 'utf8'));
      assert.deepEqual(recorded, ['build', '--config', argWithSpace]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
