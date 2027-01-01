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
  upsertLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

test('lock history keeps previous pins across replacements and skips identical installs', async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'knolo-history-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const registry = 'https://hub.example';
  const name = 'acme/refund';
  const first = { version: '1.0.0', sha256: 'a'.repeat(64) };
  const second = {
    version: '2.0.0',
    sha256: 'b'.repeat(64),
    stateRoot: `sha256-${'c'.repeat(64)}`,
  };
  const file = path.join(cwd, LOCKFILE_NAME);
  const install = (pin, force = false) =>
    upsertLockfile({ cwd, registry, manifest: { name, ...pin }, force });
  const previous = {
    registry,
    packs: { 'zoo/other': first, [name]: { ...first, license: 'MIT' } },
  };
  await writeFile(file, JSON.stringify(previous));
  await assert.rejects(install(second), /use --force/);
  assert.deepEqual(await readLockfile(file), previous);
  const { entry } = await install(second, true);
  assert.ok(
    Array.isArray(entry.history),
    'the replaced pin should be in history'
  );
  assert.deepEqual(
    entry.history.map(({ replacedAt, ...pin }) => pin),
    [first]
  );
  const before = await readFile(file, 'utf8');
  await install(second, true);
  assert.equal(await readFile(file, 'utf8'), before);

  // A new release can reuse exactly the same image bytes.
  const current = { ...second, version: '2.1.0' };
  await install(current);
  const { packs } = await readLockfile(file);
  assert.deepEqual(Object.keys(packs), [name, 'zoo/other']);
  assert.deepEqual(packs['zoo/other'], first);
  const { history, ...pin } = packs[name];
  assert.deepEqual(pin, current);
  assert.deepEqual(
    history.map(({ replacedAt, ...old }) => {
      assert.equal(new Date(replacedAt).toISOString(), replacedAt);
      return old;
    }),
    [first, second]
  );
  assert.deepEqual(history[0], entry.history[0]);

  const cli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));
  const show = (...args) =>
    spawnSync(process.execPath, [cli, 'lock', 'history', ...args], {
      cwd,
      encoding: 'utf8',
    });
  const all = show();
  assert.equal(all.status, 0, all.stderr);
  assert.deepEqual(Object.keys(JSON.parse(all.stdout)), [name, 'zoo/other']);
  assert.deepEqual(JSON.parse(show(name).stdout), {
    [name]: { current, history },
  });
  const missing = show('acme/missing');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /acme\/missing.*knolo\.lock\.json/);
  assert.deepEqual(await readLockfile(file), { registry, packs });
});

test('a malformed pin history cannot be silently discarded by --force', async (t) => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'knolo-history-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, LOCKFILE_NAME);
  const name = 'acme/refund';
  const pin = { version: '1.0.0', sha256: 'a'.repeat(64) };
  for (const history of [null, {}, [null], [{ ...pin, replacedAt: 'bad' }]]) {
    const text = JSON.stringify({ packs: { [name]: { ...pin, history } } });
    await writeFile(file, text);
    await assert.rejects(
      upsertLockfile({
        cwd,
        registry: 'https://hub.example',
        manifest: { name, version: '2.0.0', sha256: 'b'.repeat(64) },
        force: true,
      }),
      /history/
    );
    assert.equal(await readFile(file, 'utf8'), text);
  }
});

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
