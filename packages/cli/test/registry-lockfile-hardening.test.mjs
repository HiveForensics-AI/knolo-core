import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  cachePath,
  readLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';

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
    '\uFEFF' +
      JSON.stringify({ registry: 'https://registry.example', packs: {} }),
    'utf8'
  );
  const parsed = await readLockfile(bomPath);
  assert.equal(parsed.registry, 'https://registry.example');
  assert.deepEqual(parsed.packs, {});

  // 3. Passing null options must not throw TypeError on destructuring.
  const missing = await readLockfile(path.join(dir, 'missing.lock.json'), null);
  assert.deepEqual(missing, { packs: {} });

  // 4. Empty JSON object parses cleanly without requiring optional registry or packs fields.
  const cleanPath = path.join(dir, 'clean.lock.json');
  writeFileSync(cleanPath, '{}', 'utf8');
  const clean = await readLockfile(cleanPath);
  assert.deepEqual(clean, {});
});

test('cachePath, readLockfile, and validateLockfileUpdate reject invalid homeDir, non-files, __proto__, and inherited sha256', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-lockfile-fd-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  for (const badHome of ['', '   ', 'home\0dir', null, undefined, 123]) {
    assert.throws(
      () => cachePath(badHome, 'a'.repeat(64)),
      /Invalid home directory for cache path/
    );
  }

  await assert.rejects(
    () => readLockfile(dir),
    /knolo\.lock\.json must be a regular file/
  );
  await assert.rejects(
    () => readLockfile(path.join(dir, 'bad\0.lock.json')),
    /path must be a non-empty string/
  );

  const rootProto = path.join(dir, 'root-proto.lock.json');
  writeFileSync(
    rootProto,
    '{"__proto__":{"polluted":true},"packs":{}}',
    'utf8'
  );
  await assert.rejects(
    () => readLockfile(rootProto),
    /must not contain __proto__/
  );

  const packsProto = path.join(dir, 'packs-proto.lock.json');
  writeFileSync(packsProto, '{"packs":{"__proto__":{"sha256":"x"}}}', 'utf8');
  await assert.rejects(
    () => readLockfile(packsProto),
    /must not contain __proto__/
  );

  await assert.rejects(
    () =>
      validateLockfileUpdate({
        cwd: dir,
        registry: 'https://hub.example',
        manifest: {
          name: '__proto__',
          version: '1.0.0',
          sha256: 'a'.repeat(64),
        },
      }),
    /Invalid pack manifest for lockfile update/
  );

  // Non-object / array / revoked Proxy manifests fail closed with clean manifest error.
  const revokedManifest = Proxy.revocable(
    { name: 'acme/demo', version: '1.0.0', sha256: 'a'.repeat(64) },
    {}
  );
  revokedManifest.revoke();
  for (const badManifest of [null, 'bad', [], revokedManifest.proxy]) {
    await assert.rejects(
      () =>
        validateLockfileUpdate({
          cwd: dir,
          registry: 'https://hub.example',
          manifest: badManifest,
        }),
      /Invalid pack manifest for lockfile update/
    );
  }

  const lockPath = path.join(dir, 'knolo.lock.json');
  writeFileSync(
    lockPath,
    '{' +
      ' '.repeat(140 * 1024) +
      '"registry":"https://hub.example","packs":{"acme/demo":{}}}',
    'utf8'
  );
  const multiChunk = await readLockfile(lockPath);
  assert.equal(multiChunk.registry, 'https://hub.example');
  assert.deepEqual(multiChunk.packs, { 'acme/demo': {} });

  // Inherited options.required must be ignored (no Object.prototype mutation).
  const inheritedOpts = Object.create({ required: true });
  const missingOptional = await readLockfile(
    path.join(dir, 'absent.lock.json'),
    inheritedOpts
  );
  assert.deepEqual(missingOptional, { packs: {} });

  // Inherited sha256 on manifest must be rejected via own-property check.
  const inheritedManifest = Object.create({ sha256: 'c'.repeat(64) });
  inheritedManifest.name = 'acme/demo';
  inheritedManifest.version = '1.0.0';
  await assert.rejects(
    () =>
      validateLockfileUpdate({
        cwd: dir,
        registry: 'https://hub.example',
        manifest: inheritedManifest,
      }),
    /Invalid pack manifest for lockfile update/
  );

  // Inherited optional metadata on manifest must not leak into lockfile entry.
  const manifestWithInheritedExtras = Object.create({
    stateRoot: 'inherited-root',
    license: 'MIT',
  });
  manifestWithInheritedExtras.name = 'acme/demo';
  manifestWithInheritedExtras.version = '1.0.0';
  manifestWithInheritedExtras.sha256 = 'd'.repeat(64);
  const result = await validateLockfileUpdate({
    cwd: dir,
    registry: 'https://hub.example',
    manifest: manifestWithInheritedExtras,
  });
  assert.equal(result.entry.sha256, 'd'.repeat(64));
  assert.equal(Object.hasOwn(result.entry, 'stateRoot'), false);
  assert.equal(Object.hasOwn(result.entry, 'license'), false);
});
