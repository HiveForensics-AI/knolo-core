import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../scripts/benchmark-vqf.mjs'
);

function runBench(args) {
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 3000,
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    };
  }
}

test('benchmark-vqf rejects duplicate CLI options instead of silently overwriting', () => {
  const res = runBench(['--samples', '5', '--samples', '10']);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Duplicate option --samples./);
});

test('benchmark-vqf reports unknown option even when given without a trailing value', () => {
  const res = runBench(['--bogus']);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Unknown option --bogus./);
});

test('benchmark-vqf rejects flag-like or whitespace-only paths for --output and --compare', () => {
  const flagAsOutput = runBench(['--output', '--samples', '10']);
  assert.notEqual(flagAsOutput.status, 0);
  assert.match(flagAsOutput.stderr, /Invalid --output value/);

  const blankOutput = runBench(['--output', '   ']);
  assert.notEqual(blankOutput.status, 0);
  assert.match(blankOutput.stderr, /Invalid --output value/);

  const blankCompare = runBench(['--compare', '   ']);
  assert.notEqual(blankCompare.status, 0);
  assert.match(blankCompare.stderr, /Invalid --compare value/);
});

test('benchmark-vqf does not let --help bypass validation of invalid or extra arguments', () => {
  const combined = runBench(['--bogus', '--help']);
  assert.notEqual(combined.status, 0);
  assert.match(combined.stderr, /Unknown option --bogus./);

  const outputHelp = runBench(['--output', '--help']);
  assert.notEqual(outputHelp.status, 0);
  assert.match(outputHelp.stderr, /Invalid --output value/);
});

test('benchmark-vqf validates --worker payload shape, corpus name, and argument count', () => {
  const missingPayload = runBench(['--worker']);
  assert.notEqual(missingPayload.status, 0);
  assert.match(missingPayload.stderr, /Invalid --worker arguments/);

  const badCorpus = runBench([
    '--worker',
    JSON.stringify({
      corpus: 'unknown-corpus',
      size: 4,
      samples: 2,
      warmup: 0,
      seed: 1,
    }),
  ]);
  assert.notEqual(badCorpus.status, 0);
  assert.match(badCorpus.stderr, /Invalid worker corpus/);
});
