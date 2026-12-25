import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

const binFile = fileURLToPath(
  new URL('../bin/evidence-gate.mjs', import.meta.url)
);

test(
  'evidence-gate help forms print usage on stdout and exit 0',
  { timeout: 60_000 },
  () => {
    for (const args of [
      [],
      ['help'],
      ['--help'],
      ['-h'],
      ['check', '--help'],
      ['explain', '-h'],
      ['--help', 'check'],
    ]) {
      const label = args.join(' ') || '(no arguments)';
      const result = spawnSync(process.execPath, [binFile, ...args], {
        encoding: 'utf8',
        timeout: 20_000,
      });
      assert.equal(result.status, 0, label + ': ' + result.stderr);
      assert.match(result.stdout, /Evidence Gate CLI/, label);
      assert.match(result.stdout, /evidence-gate help \| --help \| -h/, label);
      assert.equal(result.stderr, '', label);
    }
  }
);

test('help flags do not let an unknown command succeed', () => {
  for (const args of [
    ['typo', '--help'],
    ['--help', 'typo'],
    ['typo', 'help'],
    ['-h', 'typo'],
  ]) {
    assert.throws(() => runEvidenceGate(args), {
      message: 'Unknown command: typo.',
    });
  }
});

test('help flags are not taken from flag values', () => {
  assert.throws(() => runEvidenceGate(['check', '--out', '--help']), {
    message: '--out requires a value.',
  });
  // '-h' after a value flag is the value, as before: no help, so the
  // missing --image is reported.
  assert.throws(() => runEvidenceGate(['check', '--out', '-h']), {
    message: '--image is required.',
  });
});

test('unknown options are rejected even with a help flag', () => {
  for (const args of [
    ['check', '--nope', '--help'],
    ['--help', '--nope'],
  ]) {
    assert.throws(() => runEvidenceGate(args), {
      message: 'Unknown option: --nope',
    });
  }
});

test('a "help" word after a command is still a positional argument', () => {
  assert.throws(() => runEvidenceGate(['check', 'help']), {
    message: '--image is required.',
  });
});
