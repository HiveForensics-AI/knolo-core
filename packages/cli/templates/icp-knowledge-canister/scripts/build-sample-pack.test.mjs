import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveKnoloBin, verifyPackOutput } from './build-sample-pack.mjs';

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'build-sample-pack.mjs'
);

test('resolveKnoloBin trims env, keeps bare command names, and resolves relative paths against cwd', () => {
  assert.equal(resolveKnoloBin(undefined, '/work'), 'knolo');
  assert.equal(resolveKnoloBin('   ', '/work'), 'knolo');
  assert.equal(resolveKnoloBin('  knolo  ', '/work'), 'knolo');
  assert.equal(
    resolveKnoloBin('./bin/knolo.mjs', '/work'),
    path.resolve('/work', './bin/knolo.mjs')
  );
});

test('verifyPackOutput rejects missing paths, directories, and 0-byte files', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-pack-out-'));
  try {
    assert.throws(() => verifyPackOutput(path.join(dir, 'missing.knolo')), /Expected non-empty pack file/);

    const asDir = path.join(dir, 'dir.knolo');
    mkdirSync(asDir);
    assert.throws(() => verifyPackOutput(asDir), /Expected non-empty pack file/);

    const emptyFile = path.join(dir, 'empty.knolo');
    writeFileSync(emptyFile, '', 'utf8');
    assert.throws(() => verifyPackOutput(emptyFile), /Expected non-empty pack file/);

    const goodFile = path.join(dir, 'good.knolo');
    writeFileSync(goodFile, 'KNOLO', 'utf8');
    verifyPackOutput(goodFile);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build-sample-pack CLI handles --help and rejects unknown arguments', () => {
  const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' });
  assert.equal(helpRes.status, 0, helpRes.stderr);
  assert.match(helpRes.stdout, /Usage:/);

  const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], { encoding: 'utf8' });
  assert.notEqual(badRes.status, 0);
  assert.match(badRes.stderr, /Usage:/);
});
