import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cachePath, readLockfile } from '../bin/registry/lockfile.mjs';

test('cachePath rejects traversal and non-hex sha256 digests and accepts valid 64-char lowercase hex', () => {
  const home = path.join(os.tmpdir(), 'knolo-home');
  const validDigest = 'a'.repeat(64);
  assert.equal(
    cachePath(home, validDigest),
    path.join(home, '.knolo', 'cache', 'sha256', `${validDigest}.knolo`)
  );

  for (const bad of [
    '../../evil',
    '../outside',
    'a/b',
    'a\\b',
    '',
    'A'.repeat(64),
    'g'.repeat(64),
    'a'.repeat(63),
    'a'.repeat(65),
    null,
    undefined,
  ]) {
    assert.throws(
      () => cachePath(home, bad),
      /Invalid sha256 digest for cache path/
    );
  }
});

test('readLockfile enforces fatal UTF-8, strips UTF-8 BOM, handles null options, and checks own properties', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-lockfile-hardening-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1. Invalid UTF-8 bytes must fail closed instead of substituting U+FFFD.
  const badUtf8Path = path.join(dir, 'bad-utf8.lock.json');
  writeFileSync(
    badUtf8Path,
    Buffer.concat([
      Buffer.from('{"registry":"https://example.test/'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('","packs":{}}'),
    ])
  );
  await assert.rejects(
    () => readLockfile(badUtf8Path),
    /knolo\.lock\.json is not valid UTF-8/
  );

  // 2. UTF-8 BOM (common on Windows editors / PowerShell) must parse cleanly.
  const bomPath = path.join(dir, 'bom.lock.json');
  writeFileSync(
    bomPath,
    '\uFEFF' + JSON.stringify({ registry: 'https://registry.example', packs: {} }),
    'utf8'
  );
  const parsed = await readLockfile(bomPath);
  assert.equal(parsed.registry, 'https://registry.example');
  assert.deepEqual(parsed.packs, {});

  // 3. Passing null options must not throw TypeError on destructuring.
  const missing = await readLockfile(path.join(dir, 'missing.lock.json'), null);
  assert.deepEqual(missing, { packs: {} });

  // 4. Inherited Object.prototype.registry / packs must not fail own-property checks.
  const cleanPath = path.join(dir, 'clean.lock.json');
  writeFileSync(cleanPath, '{}', 'utf8');
  Object.defineProperty(Object.prototype, 'registry', {
    value: 123,
    configurable: true,
  });
  Object.defineProperty(Object.prototype, 'packs', {
    value: 'not-an-object',
    configurable: true,
  });
  try {
    const clean = await readLockfile(cleanPath);
    assert.deepEqual(clean, {});
  } finally {
    delete Object.prototype.registry;
    delete Object.prototype.packs;
  }
});
