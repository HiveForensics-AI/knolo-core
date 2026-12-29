import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { note, readSnapshot, summarize } from './snapshot.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const sample = () => readSnapshot(join(here, 'fixture.json'));

test('strict reversals ignore score ties and do not depend on input order', () => {
  const input = sample();
  const expected = summarize(input);
  assert.equal(expected.reversals, 1);
  assert.equal(expected.first, 2);
  input.rows.reverse();
  input.rows[0].bot = 'do not retain';
  input.source = 'https://example.org/ignore';
  assert.deepEqual(summarize(input), expected);
  assert.doesNotMatch(
    note(summarize(input), false),
    /do not retain|example\.org/
  );
});

test('a changed numeric column changes the fingerprint even if the count stays put', () => {
  const input = sample();
  const before = summarize(input);
  input.rows[0].wins++;
  input.rows[0].losses--;
  const after = summarize(input);
  assert.equal(after.reversals, before.reversals);
  assert.notEqual(after.digest, before.digest);
});

test('incomplete, inconsistent and out-of-contract feeds are rejected', () => {
  const input = sample();
  const row = input.rows[0];
  const broken = (changes) => ({
    ...input,
    rows: [{ ...row, ...changes }, ...input.rows.slice(1)],
  });
  assert.throws(
    () => summarize({ ...input, dataset: 'models' }),
    /public bot ladder/
  );
  assert.throws(
    () => summarize({ ...input, updated_at: '2026-02-29T00:00:00.000Z' }),
    /UTC/
  );
  assert.throws(() => summarize({ ...input, rows: [] }), /ranked rows/);
  assert.throws(() => summarize(broken({ rank: 2 })), /consecutive ranks/);
  assert.throws(() => summarize(broken({ score: 1510 })), /descending score/);
  assert.throws(() => summarize(broken({ sets: 81 })), /Unbalanced/);
  for (const rd of [NaN, -3, '10', 1.2, null]) {
    assert.throws(() => summarize(broken({ rd })), /Invalid number/);
  }
});

test('same result on another day has a different pin and cannot replay the first receipt', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'ladder-test-'));
  const cli = join(here, '../../packages/cli/bin/knolo.mjs');
  const opts = {
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
  };
  const replay = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [join(here, 'replay.mjs'), ...args], opts)
    );
  try {
    const a = join(tmp, 'a');
    const b = join(tmp, 'b');
    const c = join(tmp, 'c');
    const next = join(tmp, 'later.json');
    const input = sample();
    writeFileSync(next, JSON.stringify(input));
    const first = replay(a, next);
    input.updated_at = '2026-12-16T12:00:00.000Z';
    writeFileSync(next, JSON.stringify(input));
    const second = replay(b, next);
    assert.equal(second.digest, first.digest);
    assert.notEqual(second.pack.byteSha256, first.pack.byteSha256);
    assert.notEqual(second.pack.stateRoot, first.pack.stateRoot);
    assert.deepEqual(replay(c).pack, {
      byteSha256:
        'a5f3d52809c17d88598e368422b339197959400a50808cee7f62d71a2c25a244',
      stateRoot:
        'sha256-917185ae60360fb377182ae816764f283fe9fb3fb0ff73e6a11b02ac52b3959c',
    });
    const bundle = join(a, 'answer.receipt.json');
    assert.ok(!readFileSync(bundle, 'utf8').includes(tmp));
    for (const command of ['verify', 'cite']) {
      const wrong = spawnSync(
        process.execPath,
        [cli, 'receipt', command, bundle, '--pack', join(b, 'skills.v5')],
        opts
      );
      assert.ok(wrong.status > 0);
      assert.match(wrong.stderr, /pack byte digest mismatch/i);
      assert.equal(wrong.stdout, '');
    }
    assert.throws(() => replay(a), /EEXIST/);
    assert.equal(
      JSON.parse(readFileSync(join(a, 'citation.json'), 'utf8')).pack.stateRoot,
      first.pack.stateRoot
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
