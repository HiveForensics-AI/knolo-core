import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  cachePath,
  lockfilePath,
  readLockfile,
  stageLockfileUpdate,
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

test('readLockfile enforces fatal UTF-8, strips UTF-8 BOM, handles null/revoked options, and checks own properties', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-lockfile-hardening-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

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

  const missingPath = path.join(dir, 'missing.lock.json');
  assert.deepEqual(await readLockfile(missingPath, null), { packs: {} });

  const revokedOpts = Proxy.revocable({ required: true }, {});
  revokedOpts.revoke();
  assert.deepEqual(await readLockfile(missingPath, revokedOpts.proxy), {
    packs: {},
  });

  const throwingOpts = {
    get required() {
      throw new TypeError('required-trap');
    },
  };
  assert.deepEqual(await readLockfile(missingPath, throwingOpts), {
    packs: {},
  });

  const cleanPath = path.join(dir, 'clean.lock.json');
  writeFileSync(cleanPath, '{}', 'utf8');
  const clean = await readLockfile(cleanPath);
  assert.deepEqual(clean, {});
});

test('cachePath, readLockfile, validateLockfileUpdate, and stageLockfileUpdate reject exotic manifests, TOCTOU double-reads, and preserve multi-chunk reads', async (t) => {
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

  const revokedManifest = Proxy.revocable(
    { name: 'acme/demo', version: '1.0.0', sha256: 'a'.repeat(64) },
    {}
  );
  revokedManifest.revoke();
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const exoticFields = {
    name: 'acme/demo',
    version: '1.0.0',
    sha256: 'a'.repeat(64),
  };
  const strippedExotics = [
    Object.setPrototypeOf(Object.assign(new Error('e'), exoticFields), null),
    Object.setPrototypeOf(Object.assign(new WeakRef({}), exoticFields), null),
    Object.setPrototypeOf(
      Object.assign(new FinalizationRegistry(() => {}), exoticFields),
      null
    ),
    Object.setPrototypeOf(Object.assign(rejected, exoticFields), null),
  ];
  for (const badManifest of [
    null,
    'bad',
    [],
    revokedManifest.proxy,
    ...strippedExotics,
  ]) {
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
  const firstPad = 'a'.repeat(70 * 1024);
  const secondPad = 'b'.repeat(70 * 1024);
  writeFileSync(
    lockPath,
    JSON.stringify({
      registry: 'https://hub.example',
      packs: {
        'acme/chunk0': { note: firstPad },
        'acme/chunk2': { note: secondPad },
      },
    }),
    'utf8'
  );
  const multiChunk = await readLockfile(lockPath);
  assert.equal(multiChunk.registry, 'https://hub.example');
  assert.equal(multiChunk.packs['acme/chunk0'].note, firstPad);
  assert.equal(multiChunk.packs['acme/chunk2'].note, secondPad);

  const inheritedOpts = Object.create({ required: true });
  const missingOptional = await readLockfile(
    path.join(dir, 'absent.lock.json'),
    inheritedOpts
  );
  assert.deepEqual(missingOptional, { packs: {} });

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

  let nameReads = 0;
  const toctouManifest = {
    get name() {
      nameReads += 1;
      return nameReads === 1 ? 'acme/single-read' : '__proto__';
    },
    version: '1.0.0',
    sha256: 'e'.repeat(64),
  };
  const staged = await stageLockfileUpdate({
    cwd: dir,
    registry: 'https://hub.example',
    manifest: toctouManifest,
  });
  try {
    assert.equal(nameReads, 1);
    const written = JSON.parse(readFileSync(staged.tempPath, 'utf8'));
    assert.equal(written.packs['acme/single-read'].sha256, 'e'.repeat(64));
  } finally {
    rmSync(staged.tempPath, { force: true });
  }

  // Invalid / revoked / throwing cwd or update option getters must fail closed cleanly (not TypeError or silent fallback).
  const revokedCwd = Proxy.revocable({}, {});
  revokedCwd.revoke();
  for (const badCwd of [revokedCwd.proxy, 123, '', '   ', 'bad\0dir', null]) {
    assert.throws(
      () => lockfilePath(badCwd),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /directory must be a non-empty string/.test(err.message)
    );
    await assert.rejects(
      () =>
        validateLockfileUpdate({
          cwd: badCwd,
          registry: 'https://hub.example',
          manifest: {
            name: 'acme/demo',
            version: '1.0.0',
            sha256: 'f'.repeat(64),
          },
        }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /directory must be a non-empty string/.test(err.message)
    );
  }
  await assert.rejects(
    () =>
      validateLockfileUpdate({
        get cwd() {
          throw new Error('cwd-boom');
        },
        registry: 'https://hub.example',
        manifest: {
          name: 'acme/demo',
          version: '1.0.0',
          sha256: 'f'.repeat(64),
        },
      }),
    /Invalid lockfile update options/
  );
  await assert.rejects(
    () =>
      validateLockfileUpdate({
        cwd: dir,
        get registry() {
          throw new Error('registry-boom');
        },
        manifest: {
          name: 'acme/demo',
          version: '1.0.0',
          sha256: 'f'.repeat(64),
        },
      }),
    /Invalid lockfile update options/
  );
  await assert.rejects(
    () =>
      validateLockfileUpdate({
        cwd: dir,
        registry: 'https://hub.example',
        get force() {
          throw new Error('force-boom');
        },
        manifest: {
          name: 'acme/demo',
          version: '1.0.0',
          sha256: 'f'.repeat(64),
        },
      }),
    /Invalid lockfile update options/
  );
  await assert.rejects(
    () => validateLockfileUpdate(revokedCwd.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Invalid lockfile update options/.test(err.message)
  );
});
