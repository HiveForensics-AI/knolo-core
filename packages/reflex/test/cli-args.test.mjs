import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/reflex.mjs'
);

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
  });
}

test('reflex CLI rejects unknown options, conflicting mock flags, extra arguments, and trailing help args', () => {
  const helpExtra = runCli(['--help', '--bogus']);
  assert.equal(helpExtra.status, 1);

  const helpWordExtra = runCli(['help', 'extra']);
  assert.equal(helpWordExtra.status, 1);

  const unknownFlag = runCli(['inspect', '/missing.knolo', '--bogus']);
  assert.equal(unknownFlag.status, 1);
  assert.match(unknownFlag.stderr, /Unknown option: --bogus/);

  const unknownShort = runCli(['verify', '/missing.knolo', '-x']);
  assert.equal(unknownShort.status, 1);
  assert.match(unknownShort.stderr, /Unknown option: -x/);

  const extraPos = runCli(['inspect', '/missing.knolo', 'extra']);
  assert.equal(extraPos.status, 1);
  assert.match(extraPos.stderr, /Unexpected argument: extra/);

  const bothMocks = runCli([
    'compare',
    '/missing.knolo',
    'support',
    '/missing-tasks.json',
    '--mock-pass',
    '--mock-fail',
  ]);
  assert.equal(bothMocks.status, 1);
  assert.match(bothMocks.stderr, /not both/);

  const helpOk = runCli(['--help']);
  assert.equal(helpOk.status, 0);
  assert.match(helpOk.stdout, /Usage: reflex/);
});
