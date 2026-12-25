import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cachePath, lockfilePath } from '../bin/registry/lockfile.mjs';

const cli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));
const pin = (text) => ({
  version: '1.0.0',
  sha256: createHash('sha256').update(text).digest('hex'),
});

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cache-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const target = (text) => cachePath(cwd, pin(text).sha256);
  await mkdir(path.dirname(target('a')), { recursive: true });
  const lock = (packs) => writeFile(lockfilePath(cwd), JSON.stringify({ packs }));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, 'cache', 'check', ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
    });
  return { cwd, target, lock, run };
}

test('cache check reports all pins in order without repairing files', async (t) => {
  const { cwd, target, lock, run } = await fixture(t);
  await lock({
    'demo/z': pin('missing'),
    'demo/b': pin('original'),
    'demo/a': pin('present'),
    'demo/c': pin('present'),
    'demo/d': pin('directory'),
  });
  await writeFile(target('present'), 'present');
  await writeFile(target('original'), 'changed');
  await mkdir(target('directory'));
  const before = await readFile(lockfilePath(cwd));
  const result = run('--json');
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).packs, [
    { name: 'demo/a', status: 'ok' },
    { name: 'demo/b', status: 'mismatch' },
    { name: 'demo/c', status: 'ok' },
    { name: 'demo/d', status: 'not-file' },
    { name: 'demo/z', status: 'missing' },
  ]);
  assert.deepEqual(await readFile(lockfilePath(cwd)), before);
  assert.equal(await readFile(target('original'), 'utf8'), 'changed');
  await assert.rejects(readFile(target('missing')), { code: 'ENOENT' });
});

test('cache check succeeds for an empty or fully cached project', async (t) => {
  const { target, lock, run } = await fixture(t);
  await lock({});
  const empty = run('--json');
  assert.equal(empty.status, 0, empty.stderr);
  assert.deepEqual(JSON.parse(empty.stdout), { packs: [] });
  await lock({ 'demo/a': pin('present') });
  await writeFile(target('present'), 'present');
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /demo\/a.*ok/);
});

test('cache check rejects invalid arguments and unusable locks', async (t) => {
  const { lock, run } = await fixture(t);
  assert.match(run('--repair').stderr, /Usage: knolo cache check/);
  assert.match(run().stderr, /knolo\.lock\.json is missing/);
  await lock({ 'demo/a': pin('a'), 'demo/b': { sha256: [pin('b').sha256] } });
  const result = run('--json');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Invalid sha256/);
});

test('cache check streams multi-chunk files and rejects oversized artifacts', async (t) => {
  const { target, lock, run } = await fixture(t);
  const bytes = Buffer.alloc(256 * 1024 + 1, 42);
  await lock({ 'demo/a': pin(bytes), 'demo/b': pin('large') });
  await writeFile(target(bytes), bytes);
  await writeFile(target('large'), '');
  await truncate(target('large'), 250 * 1024 * 1024 + 1);
  const result = run('--json');
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout).packs, [
    { name: 'demo/a', status: 'ok' },
    { name: 'demo/b', status: 'oversized' },
  ]);
});
