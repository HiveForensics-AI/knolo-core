import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as core from '@knolo/core';
import { isHubAddInvocation, runHubAdd } from '../bin/registry/commands.mjs';
import {
  LOCKFILE_NAME,
  cachePath,
  readLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

async function publicInstall(t) {
  const homeDir = await mkdtemp(path.join(os.tmpdir(), 'knolo-add-paths-'));
  t.after(() => rm(homeDir, { recursive: true, force: true }));
  const cwd = path.join(homeDir, 'project');
  await mkdir(cwd);
  const { bytes, stateRoot } = core.createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('Guide'), meta: {} },
    ],
  });
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'acme/guide',
    version: '1.0.0',
    format: 'V5',
    stateRoot,
    sha256,
    sizeBytes: bytes.length,
    url: `https://blob.example.test/sha256/${sha256}.knolo`,
    license: 'Apache-2.0',
    yanked: false,
  };
  const install = (out) =>
    runHubAdd(
      [
        'acme/guide@1.0.0',
        '--registry',
        'https://hub.example.test',
        '--out',
        out,
      ],
      {
        core,
        cwd,
        homeDir,
        env: {},
        print: () => {},
        fetchImpl: async (url) =>
          String(url) === manifest.url
            ? new Response(bytes, {
                headers: { 'content-length': String(bytes.length) },
              })
            : Response.json(manifest),
      }
    );
  return {
    cwd,
    install,
    bytes: Buffer.from(bytes),
    cache: cachePath(homeDir, sha256),
  };
}

test('hub add refuses an output pointing through a directory alias to the lockfile or cache', async (t) => {
  const { cwd, install, bytes, cache } = await publicInstall(t);
  const alias = path.join(cwd, '..', 'alias');
  const cacheAlias = path.join(cwd, '..', 'cache-alias');
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(cwd, alias, type);
  await assert.rejects(
    install(path.join(alias, LOCKFILE_NAME)),
    /Install paths must be unique/
  );
  assert.deepEqual(await readdir(cwd), []);
  assert.deepEqual(await readdir(path.dirname(cache)), []);

  await symlink(path.dirname(cache), cacheAlias, type);
  await assert.rejects(
    install(path.join(cacheAlias, path.basename(cache))),
    /Install paths must be unique/
  );
  assert.deepEqual(await readdir(cwd), []);
  assert.deepEqual(await readdir(path.dirname(cache)), []);
  const result = await install(path.join(alias, 'guide.knolo'));
  assert.deepEqual(await readFile(result.path), bytes);
  assert.deepEqual(await readFile(cache), bytes);
});

test('hub add respects the destination filesystem case rules for --out', async (t) => {
  const { cwd, install, bytes, cache } = await publicInstall(t);
  const lock = path.join(cwd, LOCKFILE_NAME);
  const original = '{"packs":{}}\n';
  await writeFile(lock, original);
  const out = LOCKFILE_NAME.toUpperCase();
  if (existsSync(path.join(cwd, out))) {
    await assert.rejects(install(out), /Install paths must be unique/);
    assert.equal(await readFile(lock, 'utf8'), original);
    assert.deepEqual(await readdir(path.dirname(cache)), []);
  } else {
    const result = await install(out);
    assert.deepEqual(await readFile(result.path), bytes);
    assert.equal(
      (await readLockfile(lock)).packs['acme/guide'].sha256,
      result.sha256
    );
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
