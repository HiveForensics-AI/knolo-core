import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

test('explain rejects --out and missing --pack values instead of crashing path.resolve', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-explain-flags-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(path.join(cwd, 'receipt.json'), '{}', 'utf8');

  const withOut = runCli(
    ['explain', './receipt.json', '--out', './ignored.json'],
    cwd
  );
  assert.equal(withOut.status, 1);
  assert.equal(withOut.stderr.trim(), 'knolo: Unknown flag for explain: --out');
  assert.doesNotMatch(withOut.stderr, /ERR_INVALID_ARG_TYPE/);

  const withTo = runCli(['explain', './receipt.json', '--to', '4'], cwd);
  assert.equal(withTo.status, 1);
  assert.equal(withTo.stderr.trim(), 'knolo: Unknown flag for explain: --to');

  for (const tail of [[], [''], ['--json']]) {
    const missingPack = runCli(
      ['explain', './receipt.json', '--pack', ...tail],
      cwd
    );
    assert.equal(missingPack.status, 1);
    assert.equal(missingPack.stderr.trim(), 'knolo: Missing value for --pack');
  }

  const noPack = runCli(['explain', './receipt.json'], cwd);
  assert.equal(noPack.status, 1);
  assert.match(
    noPack.stderr,
    /Usage: knolo explain <receipt\.json> --pack <pack\.knolo\|image\.v5>/
  );
});

test('migrate, inspect, verify, and diff validate pack flags and reject missing values', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-pack-flags-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(path.join(cwd, 'docs'));
  writeFileSync(path.join(cwd, 'docs', 'alpha.txt'), 'alpha text', 'utf8');

  const built = runCli(
    ['icp', 'build-pack', './docs', '--out', './legacy.knolo'],
    cwd
  );
  assert.equal(built.status, 0, built.stderr);

  const swallowedOut = runCli(
    ['migrate', './legacy.knolo', '--out', '--to', '4'],
    cwd
  );
  assert.equal(swallowedOut.status, 1);
  assert.equal(swallowedOut.stderr.trim(), 'knolo: Missing value for --out');
  assert.equal(existsSync(path.join(cwd, '--to')), false);

  const missingTo = runCli(
    ['migrate', './legacy.knolo', '--out', './migrated.knolo', '--to'],
    cwd
  );
  assert.equal(missingTo.status, 1);
  assert.equal(missingTo.stderr.trim(), 'knolo: Missing value for --to');
  assert.equal(existsSync(path.join(cwd, 'migrated.knolo')), false);

  const migrateWithPack = runCli(
    [
      'migrate',
      './legacy.knolo',
      '--out',
      './migrated.knolo',
      '--pack',
      './legacy.knolo',
    ],
    cwd
  );
  assert.equal(migrateWithPack.status, 1);
  assert.equal(
    migrateWithPack.stderr.trim(),
    'knolo: Unknown flag for migrate: --pack'
  );

  for (const [cmd, args, flag] of [
    ['inspect', ['./legacy.knolo', '--pack', './legacy.knolo'], '--pack'],
    ['verify', ['./legacy.knolo', '--out', './out.knolo'], '--out'],
    ['diff', ['./legacy.knolo', './legacy.knolo', '--to', '4'], '--to'],
  ]) {
    const res = runCli([cmd, ...args], cwd);
    assert.equal(res.status, 1);
    assert.equal(res.stderr.trim(), `knolo: Unknown flag for ${cmd}: ${flag}`);
  }
});

test('valid pack command invocations continue to succeed', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-pack-valid-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(path.join(cwd, 'docs'));
  writeFileSync(
    path.join(cwd, 'docs', 'alpha.txt'),
    'alpha valid text',
    'utf8'
  );

  const built = runCli(
    ['icp', 'build-pack', './docs', '--out', './legacy.knolo'],
    cwd
  );
  assert.equal(built.status, 0, built.stderr);

  const migrated = runCli(
    ['migrate', './legacy.knolo', '--out', './migrated.knolo', '--to', '4'],
    cwd
  );
  assert.equal(migrated.status, 0, migrated.stderr);

  const inspected = runCli(['inspect', './migrated.knolo'], cwd);
  assert.equal(inspected.status, 0, inspected.stderr);
  assert.equal(JSON.parse(inspected.stdout).format, 'v4');

  const verified = runCli(['verify', './migrated.knolo'], cwd);
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(JSON.parse(verified.stdout).verified, true);

  const diffed = runCli(['diff', './legacy.knolo', './migrated.knolo'], cwd);
  assert.equal(diffed.status, 0, diffed.stderr);

  const queried = runCli(
    [
      'query',
      'alpha',
      '--pack',
      './migrated.knolo',
      '--receipt',
      './receipt.json',
      '--json',
    ],
    cwd
  );
  assert.equal(queried.status, 0, queried.stderr);

  const explained = runCli(
    ['explain', './receipt.json', '--pack', './migrated.knolo'],
    cwd
  );
  assert.equal(explained.status, 0, explained.stderr);
  assert.equal(JSON.parse(explained.stdout).verified, true);
});
