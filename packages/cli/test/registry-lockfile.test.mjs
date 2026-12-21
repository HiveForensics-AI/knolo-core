import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { isHubAddInvocation } from '../bin/registry/commands.mjs';
import {
  LOCKFILE_NAME,
  readLockfile,
  upsertLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';
import { runHubOutdated } from '../bin/registry/outdated.mjs';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { withInstallLocks } from '../bin/registry/install-lock.mjs';

const registry = 'https://hub.example.test';
const registryCli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));
const fetchFixture = new URL('./fixtures/registry-fetch.mjs', import.meta.url)
  .href;

function packFixture(name, version = '1.0.0', text = name + version) {
  const image = createKnowledgeImageV5({
    actor: 'registry-concurrency-test',
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  return {
    metadataUrl: `${registry}/api/v1/packs/${name}/${version}`,
    base64: Buffer.from(image.bytes).toString('base64'),
    manifest: {
      name,
      version,
      sha256,
      stateRoot: image.stateRoot,
      url: `https://blob.example.test/${sha256}.knolo`,
      sizeBytes: image.bytes.length,
      format: 'V5',
      license: 'Apache-2.0',
    },
  };
}

async function installationFixture(t, packs) {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-add-concurrent-')
  );
  const homeDir = path.join(directory, 'home');
  const dataPath = path.join(directory, 'registry.json');
  await mkdir(homeDir);
  await writeFile(dataPath, JSON.stringify(packs));
  const children = [];
  t.after(async () => {
    for (const child of children) {
      if (child.exitCode === null) child.kill();
    }
    await rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });
  async function run(jobs) {
    let ready = 0;
    const active = [];
    return Promise.all(
      jobs.map(
        ({
          pack,
          cwd = directory,
          args = [],
          failCommit = false,
          failRollback = false,
        }) => {
          const manifest = pack.manifest;
          const child = spawn(
            process.execPath,
            [
              '--import',
              fetchFixture,
              registryCli,
              'add',
              `${manifest.name}@${manifest.version}`,
              '--registry',
              registry,
              '--json',
              ...args,
            ],
            {
              cwd,
              env: {
                ...process.env,
                HOME: homeDir,
                USERPROFILE: homeDir,
                KNOLO_TEST_REGISTRY_FIXTURE: dataPath,
                KNOLO_TEST_FAIL_COMMIT: failCommit ? '1' : '0',
                KNOLO_TEST_FAIL_ROLLBACK: failRollback ? '1' : '0',
              },
              stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
            }
          );
          active.push(child);
          children.push(child);
          let stdout = '';
          let stderr = '';
          child.stdout.setEncoding('utf8');
          child.stderr.setEncoding('utf8');
          child.stdout.on('data', (chunk) => {
            stdout += chunk;
          });
          child.stderr.on('data', (chunk) => {
            stderr += chunk;
          });
          child.on('message', (message) => {
            if (message !== 'download-ready') return;
            ready += 1;
            if (ready === jobs.length) {
              for (const peer of active) peer.send('release');
            }
          });
          return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              child.kill();
              reject(new Error('Concurrent CLI installation timed out.'));
            }, 30_000);
            child.once('error', (error) => {
              clearTimeout(timer);
              reject(error);
            });
            child.once('close', (code) => {
              clearTimeout(timer);
              resolve({ code, stdout, stderr, manifest });
            });
          });
        }
      )
    );
  }
  async function assertClean() {
    const entries = await readdir(directory, { recursive: true });
    assert.deepEqual(
      entries.filter((name) =>
        /\.knolo-add\.lock$|\.backup-|\.tmp-|\.download-/.test(name)
      ),
      []
    );
  }
  return { directory, homeDir, run, assertClean };
}

test('parallel CLI additions retain every successful project pin', async (t) => {
  const packs = Array.from({ length: 4 }, (_, index) =>
    packFixture(`fixture/pack-${index}`)
  );
  const fixture = await installationFixture(t, packs);
  const results = await fixture.run(packs.map((pack) => ({ pack })));
  for (const result of results) assert.equal(result.code, 0, result.stderr);
  const lock = await readLockfile(path.join(fixture.directory, LOCKFILE_NAME));
  assert.equal(Object.keys(lock.packs).length, packs.length);
  for (const { manifest } of packs) {
    assert.equal(lock.packs[manifest.name].sha256, manifest.sha256);
  }
  await fixture.assertClean();
});

test('parallel CLI additions require force to replace a conflicting pin', async (t) => {
  const packs = [
    packFixture('fixture/shared', '1.0.0'),
    packFixture('fixture/shared', '2.0.0'),
  ];
  const fixture = await installationFixture(t, packs);
  const results = await fixture.run(packs.map((pack) => ({ pack })));
  const accepted = results.filter((result) => result.code === 0);
  assert.equal(accepted.length, 1, JSON.stringify(results));
  const refused = results.find((result) => result.code !== 0);
  assert.match(refused.stderr, /different digest.*--force/);
  const lock = await readLockfile(path.join(fixture.directory, LOCKFILE_NAME));
  assert.equal(
    lock.packs['fixture/shared'].sha256,
    accepted[0].manifest.sha256
  );
  await fixture.assertClean();
});

test('failed CLI commit preserves a concurrent shared cache install and permits retry', async (t) => {
  const packs = [
    packFixture('fixture/failed', '1.0.0', 'shared bytes'),
    packFixture('fixture/kept', '1.0.0', 'shared bytes'),
  ];
  assert.equal(packs[0].manifest.sha256, packs[1].manifest.sha256);
  const fixture = await installationFixture(t, packs);
  const failedProject = path.join(fixture.directory, 'failed-project');
  const keptProject = path.join(fixture.directory, 'kept-project');
  await mkdir(failedProject);
  await mkdir(keptProject);
  const original = { registry, packs: {} };
  await writeFile(
    path.join(failedProject, LOCKFILE_NAME),
    JSON.stringify(original)
  );
  const output = path.join(failedProject, 'selected.v5');
  await writeFile(output, 'previous output');
  const results = await fixture.run([
    {
      pack: packs[0],
      cwd: failedProject,
      args: ['--out', output],
      failCommit: true,
    },
    { pack: packs[1], cwd: keptProject },
  ]);
  assert.equal(results[0].code, 1, results[0].stderr);
  assert.match(results[0].stderr, /Injected lockfile commit failure/);
  assert.equal(results[1].code, 0, results[1].stderr);
  assert.deepEqual(
    await readLockfile(path.join(failedProject, LOCKFILE_NAME)),
    original
  );
  assert.equal(await readFile(output, 'utf8'), 'previous output');
  const cache = path.join(
    fixture.homeDir,
    '.knolo/cache/sha256',
    `${packs[1].manifest.sha256}.knolo`
  );
  assert.equal(
    createHash('sha256')
      .update(await readFile(cache))
      .digest('hex'),
    packs[1].manifest.sha256
  );
  assert.equal(
    (await readLockfile(path.join(keptProject, LOCKFILE_NAME))).packs[
      'fixture/kept'
    ].sha256,
    packs[1].manifest.sha256
  );
  await fixture.assertClean();
  const [retried] = await fixture.run([
    { pack: packs[0], cwd: failedProject, args: ['--out', output] },
  ]);
  assert.equal(retried.code, 0, retried.stderr);
  assert.equal(
    createHash('sha256')
      .update(await readFile(output))
      .digest('hex'),
    packs[0].manifest.sha256
  );
  await fixture.assertClean();
});

test('parallel forced updates retain unrelated pins and coherent pack metadata', async (t) => {
  const packs = [
    packFixture('fixture/shared', '1.0.0'),
    packFixture('fixture/shared', '2.0.0'),
  ];
  const fixture = await installationFixture(t, packs);
  const original = { version: '1.0.0', sha256: 'a'.repeat(64) };
  await writeFile(
    path.join(fixture.directory, LOCKFILE_NAME),
    JSON.stringify({ registry, packs: { 'fixture/unrelated': original } })
  );
  const results = await fixture.run(
    packs.map((pack) => ({ pack, args: ['--force'] }))
  );
  for (const result of results) assert.equal(result.code, 0, result.stderr);
  const lock = await readLockfile(path.join(fixture.directory, LOCKFILE_NAME));
  assert.deepEqual(lock.packs['fixture/unrelated'], original);
  const selected = packs.find(
    (pack) => pack.manifest.sha256 === lock.packs['fixture/shared'].sha256
  );
  assert.ok(selected);
  assert.equal(lock.packs['fixture/shared'].version, selected.manifest.version);
  assert.equal(
    lock.packs['fixture/shared'].stateRoot,
    selected.manifest.stateRoot
  );
  await fixture.assertClean();
});

test('parallel additions of the same pack remain idempotent', async (t) => {
  const pack = packFixture('fixture/shared');
  const fixture = await installationFixture(t, [pack]);
  const results = await fixture.run([{ pack }, { pack }]);
  for (const result of results) assert.equal(result.code, 0, result.stderr);
  const lock = await readLockfile(path.join(fixture.directory, LOCKFILE_NAME));
  assert.deepEqual(Object.keys(lock.packs), [pack.manifest.name]);
  assert.equal(lock.packs[pack.manifest.name].sha256, pack.manifest.sha256);
  await fixture.assertClean();
});

test('incomplete rollback retains recoverable backups and fences further writers', async (t) => {
  const pack = packFixture('fixture/recovery');
  const fixture = await installationFixture(t, [pack]);
  const lockPath = path.join(fixture.directory, LOCKFILE_NAME);
  const original = {
    registry,
    packs: { 'fixture/original': { version: '1.0.0', sha256: 'a'.repeat(64) } },
  };
  await writeFile(lockPath, JSON.stringify(original));
  const output = path.join(fixture.directory, 'selected.v5');
  await writeFile(output, 'previous output');
  const [result] = await fixture.run([
    { pack, args: ['--out', output], failCommit: true, failRollback: true },
  ]);
  assert.equal(result.code, 1, result.stderr);
  assert.match(result.stderr, /Injected lockfile commit failure/);
  assert.match(result.stderr, /Injected lockfile rollback failure/);
  assert.match(result.stderr, /Stop installers/);
  assert.match(result.stderr, /Retained lock directories.*\.knolo-add\.lock/);
  assert.equal(await readFile(output, 'utf8'), 'previous output');
  const entries = await readdir(fixture.directory, { recursive: true });
  const backup = entries.find((name) =>
    name.startsWith(LOCKFILE_NAME + '.backup-')
  );
  assert.ok(backup);
  assert.deepEqual(
    JSON.parse(await readFile(path.join(fixture.directory, backup), 'utf8')),
    original
  );
  assert.equal(
    entries.filter((name) => name.endsWith('.knolo-add.lock')).length,
    2
  );
  await assert.rejects(
    withInstallLocks(
      [lockPath],
      () => assert.fail('Unrecovered install accepted a writer.'),
      { waitMs: 0 }
    ),
    /Another knolo add/
  );
});

test('lock acquisition timeout releases destinations already acquired', async (t) => {
  const fixture = await installationFixture(t, []);
  const first = path.join(fixture.directory, 'a', 'selected.v5');
  const last = path.join(fixture.directory, 'z', 'selected.v5');
  // Exercise both lock orders so one attempt holds a destination before
  // encountering the occupied one.
  for (const occupied of [first, last]) {
    const available = occupied === first ? last : first;
    let entered;
    let unblock;
    const started = new Promise((resolve) => {
      entered = resolve;
    });
    const pending = new Promise((resolve) => {
      unblock = resolve;
    });
    const owner = withInstallLocks([occupied], async () => {
      entered();
      await pending;
    });
    await started;
    try {
      await assert.rejects(
        withInstallLocks([last, first], () => assert.fail(), { waitMs: 0 }),
        /Another knolo add/
      );
      assert.equal(
        await withInstallLocks([available], () => 'available', { waitMs: 0 }),
        'available'
      );
    } finally {
      unblock();
      await owner;
    }
  }
  await fixture.assertClean();
});

test('directory aliases share the same installation lock', async (t) => {
  const fixture = await installationFixture(t, []);
  const real = path.join(fixture.directory, 'real');
  const alias = path.join(fixture.directory, 'alias');
  await mkdir(real);
  try {
    await symlink(
      real,
      alias,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error?.code)) {
      t.skip('This account cannot create directory aliases.');
      return;
    }
    throw error;
  }
  const realFile = path.join(real, LOCKFILE_NAME);
  const aliasFile = path.join(alias, LOCKFILE_NAME);
  await withInstallLocks(
    [realFile, aliasFile],
    async () => {
      await assert.rejects(
        withInstallLocks([aliasFile], () => assert.fail(), { waitMs: 0 }),
        /Another knolo add/
      );
    },
    { waitMs: 0 }
  );
  await fixture.assertClean();
});

test('programmatic lockfile updates participate in writer coordination', async (t) => {
  const fixture = await installationFixture(t, []);
  await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      upsertLockfile({
        cwd: fixture.directory,
        registry,
        manifest: {
          name: `fixture/pack-${index}`,
          version: '1.0.0',
          sha256: index.toString(16).padStart(64, '0'),
        },
      })
    )
  );
  const lock = await readLockfile(path.join(fixture.directory, LOCKFILE_NAME));
  assert.equal(Object.keys(lock.packs).length, 4);
  await fixture.assertClean();
});

test('installation locks preserve long destination filenames', async (t) => {
  const fixture = await installationFixture(t, []);
  const target = path.join(fixture.directory, 'x'.repeat(240));
  await writeFile(target, 'previous output');
  assert.equal(
    await withInstallLocks([target], () => readFile(target, 'utf8')),
    'previous output'
  );
  await fixture.assertClean();
});

test('an interrupted writer leaves its destinations fenced for recovery', async (t) => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-add-interrupted-')
  );
  const target = path.join(directory, LOCKFILE_NAME);
  const moduleUrl = new URL('../bin/registry/install-lock.mjs', import.meta.url)
    .href;
  const script = `import { withInstallLocks } from ${JSON.stringify(moduleUrl)};
await withInstallLocks([${JSON.stringify(target)}], async () => {
  process.send('locked');
  await new Promise(() => { setInterval(() => {}, 1000); });
});`;
  const child = spawn(
    process.execPath,
    ['--input-type=module', '--eval', script],
    {
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    }
  );
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const closed = new Promise((resolve) => child.once('close', resolve));
  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await closed;
    await rm(directory, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Writer did not acquire its lock. ${stderr}`)),
      15_000
    );
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('message', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  child.kill();
  await closed;
  await assert.rejects(
    withInstallLocks([target], () => assert.fail(), { waitMs: 0 }),
    /Another knolo add/
  );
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
