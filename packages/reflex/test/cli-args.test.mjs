import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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

test('build and calibrate create the folder of the output file', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'reflex-output-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const fixture = fileURLToPath(
    new URL('../fixtures/support-triage.json', import.meta.url)
  );
  const image = path.join(cwd, 'dist', 'packs', 'support.knolo');
  const missing = runCli(['build', path.join(cwd, 'missing.json'), image]);
  assert.equal(missing.status, 1);
  assert.equal(existsSync(path.join(cwd, 'dist')), false);

  const built = runCli(['build', fixture, image]);
  assert.equal(built.status, 0, built.stderr);
  assert.equal(runCli(['verify', image]).status, 0);

  const observations = path.join(cwd, 'observations.json');
  writeFileSync(
    observations,
    JSON.stringify(
      [true, true, false, false].map((success, index) => ({
        schema: 'knolo.reflex.ablation-observation/v1',
        id: `obs-${index}`,
        modelId: 'm1',
        modelRevision: 'rev-1',
        family: 'support',
        queryId: `q-${index}`,
        datasetSplit: 'calibration',
        atomIds: index % 2 === 0 ? ['atom-a'] : [],
        success,
      }))
    )
  );
  const config = path.join(cwd, 'config.json');
  writeFileSync(
    config,
    JSON.stringify({
      modelId: 'm1',
      modelRevision: 'rev-1',
      family: 'support',
      candidateAtomIds: ['atom-a'],
      datasetSplitDigest: `sha256-${'c'.repeat(64)}`,
      minObservations: 4,
    })
  );
  const output = path.join(cwd, 'reports', 'calibration.json');
  const calibrated = runCli(['calibrate', observations, config, output]);
  assert.equal(calibrated.status, 0, calibrated.stderr);
  assert.deepEqual(
    JSON.parse(readFileSync(output, 'utf8')),
    JSON.parse(calibrated.stdout)
  );
});
