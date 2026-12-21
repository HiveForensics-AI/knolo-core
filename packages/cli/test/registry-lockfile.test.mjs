import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isHubAddInvocation } from '../bin/registry/commands.mjs';
import {
  LOCKFILE_NAME,
  readLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

test('readLockfile rejects null packs field fail-closed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lockfile-'));
  const file = path.join(dir, LOCKFILE_NAME);
  try {
    await writeFile(
      file,
      `${JSON.stringify({ registry: 'https://hub.example', packs: null })}\n`
    );
    await assert.rejects(
      readLockfile(file, { required: true }),
      /knolo\.lock\.json\.packs must be an object/
    );
    await assert.rejects(
      validateLockfileUpdate({
        cwd: dir,
        registry: 'https://hub.example',
        manifest: {
          name: 'acme/demo',
          version: '1.0.0',
          sha256: 'a'.repeat(64),
        },
      }),
      /knolo\.lock\.json\.packs must be an object/
    );
    await assert.rejects(
      runHubOutdated([], { cwd: dir }),
      /knolo\.lock\.json\.packs must be an object/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('validateLockfileUpdate ignores inherited Object.prototype keys in packs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lockfile-proto-'));
  const file = path.join(dir, LOCKFILE_NAME);
  const protoKey = 'acme/proto-inherited-test';
  Object.defineProperty(Object.prototype, protoKey, {
    value: { sha256: 'a'.repeat(64) },
    configurable: true,
    writable: true,
  });
  try {
    await writeFile(
      file,
      `${JSON.stringify({ registry: 'https://hub.example', packs: {} })}\n`
    );
    const result = await validateLockfileUpdate({
      cwd: dir,
      registry: 'https://hub.example',
      manifest: {
        name: protoKey,
        version: '1.0.0',
        sha256: 'b'.repeat(64),
      },
    });
    assert.equal(result.entry.version, '1.0.0');
    assert.equal(result.entry.sha256, 'b'.repeat(64));
  } finally {
    delete Object.prototype[protoKey];
    await rm(dir, { recursive: true, force: true });
  }
});

test('forced add cannot redirect unrelated pins to a different registry', async (t) => {
  const { runHubAdd } = await import('../bin/registry/commands.mjs');
  const { createHash } = await import('node:crypto');
  const core = await import('../../core/dist/index.js');
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'knolo-pin-origin-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, LOCKFILE_NAME);
  const registry = 'https://trams.example.test';
  const other = 'https://ferry.example.test';
  const packs = {
    'city/tram': { version: '1.0.0', sha256: 'a'.repeat(64) },
    'city/south': { version: '1.0.0', sha256: 'b'.repeat(64) },
  };
  const original = JSON.stringify({ registry, packs });
  await writeFile(file, original);
  const { bytes, stateRoot } = core.createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: Buffer.from('South ferry timetable'), meta: {} },
    ],
  });
  const manifest = {
    name: 'city/south',
    version: '2.0.0',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    format: 'V5',
    stateRoot,
    sizeBytes: bytes.length,
    url: 'https://files.example.test/south.v5',
  };
  const calls = [];
  const options = { cwd, homeDir: cwd, env: {}, print: () => {} };
  await assert.rejects(
    runHubAdd(['city/south@2.0.0', '--force', '--registry', other], {
      ...options,
      core,
      fetchImpl: async (url) => {
        calls.push(String(url));
        return String(url) === manifest.url
          ? new Response(bytes)
          : Response.json(manifest);
      },
    }),
    /other packs.*separate/i
  );
  assert.deepEqual(calls, [`${other}/api/v1/packs/city/south/2.0.0`]);
  assert.equal(await readFile(file, 'utf8'), original);
  const result = await runHubOutdated(['--json'], {
    ...options,
    fetchImpl: async (url) => {
      assert.equal(url.origin, registry);
      const name = url.pathname.slice('/api/v1/packs/'.length);
      return Response.json({ name, latest: packs[name] });
    },
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.packs.length, 2);
});

test('force can replace a sole pin or update one pack on the same origin', async (t) => {
  const { upsertLockfile } = await import('../bin/registry/lockfile.mjs');
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'knolo-pin-switch-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, LOCKFILE_NAME);
  const registry = 'https://ferry.example.test';
  const pin = { version: '1.0.0', sha256: 'a'.repeat(64) };
  const manifest = {
    name: 'city/south',
    version: '2.0.0',
    sha256: 'b'.repeat(64),
  };
  const options = { cwd, manifest, registry };
  const original = 'https://trams.example.test';
  await writeFile(
    file,
    JSON.stringify({ registry: original, packs: { 'city/south': pin } })
  );
  await assert.rejects(upsertLockfile(options), /--force/);
  await upsertLockfile({ ...options, force: true });
  const moved = await readLockfile(file);
  assert.equal(moved.registry, registry);
  assert.equal(moved.packs['city/south'].sha256, manifest.sha256);

  const packs = { 'city/tram': pin };
  await writeFile(file, JSON.stringify({ registry, packs }));
  await assert.rejects(
    upsertLockfile({ ...options, registry: original, force: true }),
    /other packs.*separate/i
  );
  await writeFile(file, JSON.stringify({ registry: `${registry}/`, packs }));
  await upsertLockfile({ ...options, force: true });
  const updated = await readLockfile(file);
  assert.deepEqual(updated.packs['city/tram'], pin);
  assert.equal(updated.packs['city/south'].sha256, manifest.sha256);
});

test('isHubAddInvocation routes flag-first Hub add invocations without corrupting knolo.config.json', async () => {
  assert.equal(
    isHubAddInvocation(['--out', './docs', 'acme/guide@1.0.0']),
    true
  );
  assert.equal(isHubAddInvocation(['--force', 'acme/guide@1.0.0']), true);
  assert.equal(isHubAddInvocation(['--json', 'acme/guide@1.0.0']), true);
  assert.equal(
    isHubAddInvocation(['--out', '--json', 'acme/guide@1.0.0']),
    true
  );
  assert.equal(isHubAddInvocation(['docs', './knowledge-base']), false);

  const cliPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../bin/knolo.mjs'
  );
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-hub-add-flags-'));
  try {
    const init = spawnSync(process.execPath, [cliPath, 'init'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.equal(init.status, 0, init.stderr || init.stdout);
    const beforeConfig = await readFile(
      path.join(dir, 'knolo.config.json'),
      'utf8'
    );

    const bad = spawnSync(
      process.execPath,
      [cliPath, 'add', '--out', '--json', 'acme/guide@1.0.0'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Missing value for --out/);
    assert.equal(
      await readFile(path.join(dir, 'knolo.config.json'), 'utf8'),
      beforeConfig
    );

    const flagFirst = spawnSync(
      process.execPath,
      [
        cliPath,
        'add',
        '--out',
        './docs',
        '--registry',
        'http://127.0.0.1:1',
        'acme/guide@1.0.0',
      ],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(flagFirst.status, 1);
    assert.equal(
      await readFile(path.join(dir, 'knolo.config.json'), 'utf8'),
      beforeConfig
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('validatePackManifest enforces plain own fields, safe options, clean identifiers, non-negative-zero sizeBytes, and sha256 stateRoot', async () => {
  const { validatePackManifest } = await import('../bin/registry/manifest.mjs');
  const valid = {
    name: 'acme/guide',
    version: '1.0.0',
    sha256: 'a'.repeat(64),
    url: 'https://blob.example/pack.knolo',
    sizeBytes: 128,
    format: 'V5',
    stateRoot: `sha256-${'b'.repeat(64)}`,
  };

  assert.deepEqual(validatePackManifest(valid, null), {
    ...valid,
    yanked: false,
  });

  // Inherited prototype fields must be ignored.
  const inherited = Object.create(valid);
  assert.throws(
    () => validatePackManifest(inherited),
    /invalid pack manifest|missing name/
  );

  // Non-plain objects must be rejected.
  assert.throws(
    () => validatePackManifest(new Date()),
    /invalid pack manifest/
  );

  // Blank, padded, control-char, or reserved name/version must be rejected.
  for (const bad of [
    '   ',
    ' acme/guide',
    'acme/guide\n',
    '__proto__',
    'constructor',
  ]) {
    assert.throws(
      () => validatePackManifest({ ...valid, name: bad }),
      /name is invalid/
    );
    assert.throws(
      () => validatePackManifest({ ...valid, version: bad }),
      /version is invalid/
    );
  }

  // -0 sizeBytes must be rejected.
  assert.throws(
    () => validatePackManifest({ ...valid, sizeBytes: -0 }),
    /sizeBytes/
  );

  // Malformed stateRoot must be rejected while preserving missing V5 error wording.
  assert.throws(
    () => validatePackManifest({ ...valid, stateRoot: '' }),
    /stateRoot is required for V5 manifests/
  );
  assert.throws(
    () => validatePackManifest({ ...valid, stateRoot: 'not-a-digest' }),
    /stateRoot must be a sha256 digest/
  );

  // Control characters in url must be rejected while empty url remains allowed.
  assert.throws(
    () => validatePackManifest({ ...valid, url: 'https://blob.example/\r\n' }),
    /control characters/
  );
  assert.equal(validatePackManifest({ ...valid, url: '' }).url, '');

  // Own __proto__ keys, control chars in license, and non-string options fail closed.
  const protoManifest = JSON.parse(
    `${JSON.stringify(valid).slice(0, -1)},"__proto__":{"polluted":true}}`
  );
  assert.throws(
    () => validatePackManifest(protoManifest),
    /invalid pack manifest/
  );
  assert.throws(
    () => validatePackManifest({ ...valid, license: 'MIT\r\nInjected' }),
    /license contains control characters/
  );
  assert.throws(
    () => validatePackManifest(valid, { expectedName: 123 }),
    /expectedName must be a string/
  );
  assert.throws(
    () => validatePackManifest(valid, { requestedVersion: {} }),
    /requestedVersion must be a string/
  );
});
