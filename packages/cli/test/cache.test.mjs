import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cachePath } from '../bin/registry/lockfile.mjs';

// Every case runs the real knolo entry point in a child process with an
// isolated HOME. Nothing reads or writes the developer's ~/.knolo.

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../bin/knolo.mjs');
const core = await import(
  pathToFileURL(path.resolve(here, '../../core/dist/index.js')).href
);

const REGISTRY = 'https://registry.invalid';
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fixtureImage(text) {
  return core.createKnowledgeImageV5({
    actor: 'knolo-box',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'docs/guide.md' },
      },
    ],
  });
}

// Two fictional V5 packs. Both are owned by the test suite, so the open
// license is declared only for the fixture.
function fixtures() {
  const alpha = fixtureImage('alpha pack: refund window is 30 days');
  const beta = fixtureImage('beta pack: shipping takes five business days');
  return {
    alpha: {
      name: 'fixtures-owner/alpha-notes',
      version: '1.0.0',
      license: 'MIT',
      image: alpha,
      sha256: sha256(alpha.bytes),
    },
    beta: {
      name: 'fixtures-owner/beta-notes',
      version: '2.0.0',
      license: 'Apache-2.0',
      image: beta,
      sha256: sha256(beta.bytes),
    },
  };
}

function lockFor(packs) {
  const lock = { registry: REGISTRY, packs: {} };
  for (const pack of packs) {
    lock.packs[pack.name] = {
      version: pack.version,
      sha256: pack.sha256,
      stateRoot: pack.image.stateRoot,
      license: pack.license,
    };
  }
  return `${JSON.stringify(lock, null, 2)}\n`;
}

async function layout(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-cache-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dirs = {
    root,
    publisherHome: path.join(root, 'home-publisher'),
    receiverHome: path.join(root, 'home-receiver'),
    source: path.join(root, 'project-source'),
    receiver: path.join(root, 'project-receiver'),
  };
  for (const dir of [
    dirs.publisherHome,
    dirs.receiverHome,
    dirs.source,
    dirs.receiver,
  ]) {
    await mkdir(dir, { recursive: true });
  }
  return dirs;
}

function runCli(args, { cwd, home }) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [cli, ...args],
      {
        cwd,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH ?? '',
          HOME: home,
          USERPROFILE: home,
          TMPDIR: tmpdir(),
          TEMP: tmpdir(),
          TMP: tmpdir(),
        },
      },
      (error, stdout, stderr) => {
        resolve({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          stdout,
          stderr,
        });
      }
    );
  });
}

async function seedCache(home, packs) {
  for (const pack of packs) {
    await seedRaw(home, pack.sha256, pack.image.bytes);
  }
}

async function seedRaw(home, sha, bytes) {
  const target = cachePath(home, sha);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

async function seedProject(dir, packs) {
  await writeFile(path.join(dir, 'knolo.lock.json'), lockFor(packs));
}

async function listFiles(dir) {
  return (await readdir(dir)).sort();
}

test('knolo cache help lists the three actions and the root help lists cache', async (t) => {
  const { root } = await layout(t);
  const help = await runCli(['cache', '--help'], { cwd: root, home: root });
  assert.equal(help.code, 0);
  for (const word of [
    'check',
    'export',
    'import',
    '--confirm-redistribution',
  ]) {
    assert.match(help.stdout, new RegExp(word));
  }
  const root_ = await runCli(['--help'], { cwd: root, home: root });
  assert.equal(root_.code, 0);
  assert.match(root_.stdout, /^\s+cache\s+Check, export, or import/m);
});

test('cache without an action or with an unknown action is a usage error', async (t) => {
  const { root } = await layout(t);
  const none = await runCli(['cache'], { cwd: root, home: root });
  assert.equal(none.code, 2);
  assert.match(none.stderr, /requires check, export, or import/);
  const unknown = await runCli(['cache', 'mirror'], { cwd: root, home: root });
  assert.equal(unknown.code, 2);
  assert.match(unknown.stderr, /Unknown cache command mirror/);
});

test('check reports every missing pin deterministically and exits 1', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  const first = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  const second = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  assert.equal(first.code, 1);
  assert.equal(first.stdout, second.stdout);
  const report = JSON.parse(first.stdout);
  assert.equal(report.version, 'knolo-cache-check-v1');
  assert.equal(report.ready, false);
  assert.equal(report.counts.missing, 2);
  assert.deepEqual(
    report.entries.map((entry) => [entry.pack, entry.status]),
    [
      ['fixtures-owner/alpha-notes', 'missing'],
      ['fixtures-owner/beta-notes', 'missing'],
    ]
  );
  assert.equal(first.stdout.includes(dirs.publisherHome), false);
});

test('check is ready once every pinned image is in the cache', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const result = await runCli(['cache', 'check'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /2 of 2 pinned packs ready/);
});

test('check distinguishes mismatched, incompatible, unreadable, and invalid pins', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  const junk = new TextEncoder().encode('not a knowledge image at all');
  const junkSha = sha256(junk);

  // Each pin names one cache path. Seed each path with bytes that fail in a
  // different way, or leave it unreadable or invalid.
  const lock = {
    registry: REGISTRY,
    packs: {
      'fixtures-owner/alpha-notes': {
        version: packs.alpha.version,
        sha256: packs.alpha.sha256,
        stateRoot: packs.alpha.image.stateRoot,
        license: 'MIT',
      },
      // Pinned bytes are right, but the stateRoot pin is wrong.
      'fixtures-owner/beta-notes': {
        version: packs.beta.version,
        sha256: packs.beta.sha256,
        stateRoot: packs.alpha.image.stateRoot,
        license: 'Apache-2.0',
      },
      // The pinned sha256 matches the junk bytes, but the file is not V5.
      'fixtures-owner/junk-notes': {
        version: '0.1.0',
        sha256: junkSha,
        stateRoot: packs.alpha.image.stateRoot,
      },
      // A directory sits where the cache file should be.
      'fixtures-owner/dir-notes': {
        version: '0.1.0',
        sha256: 'a'.repeat(64),
        stateRoot: packs.alpha.image.stateRoot,
      },
      // A pin with a bad digest cannot be looked up at all.
      'fixtures-owner/bad-digest': {
        version: '0.1.0',
        sha256: 'not-hex',
        stateRoot: packs.alpha.image.stateRoot,
      },
      'Not A Pack': { version: '0.1.0', sha256: 'b'.repeat(64) },
    },
  };
  await writeFile(
    path.join(dirs.source, 'knolo.lock.json'),
    `${JSON.stringify(lock)}\n`
  );
  // Seed each cache file the lock needs, at the path its pin names.
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  await seedRaw(dirs.publisherHome, junkSha, junk);
  await mkdir(cachePath(dirs.publisherHome, 'a'.repeat(64)), {
    recursive: true,
  });

  const result = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  assert.equal(result.code, 1);
  const byPack = Object.fromEntries(
    JSON.parse(result.stdout).entries.map((entry) => [entry.pack, entry])
  );
  assert.equal(byPack['fixtures-owner/alpha-notes'].status, 'ready');
  assert.equal(byPack['fixtures-owner/beta-notes'].status, 'mismatched');
  assert.match(byPack['fixtures-owner/beta-notes'].detail, /stateRoot/);
  assert.equal(byPack['fixtures-owner/junk-notes'].status, 'incompatible');
  assert.equal(byPack['fixtures-owner/dir-notes'].status, 'unreadable');
  assert.equal(byPack['fixtures-owner/bad-digest'].status, 'invalid');
  assert.equal(byPack['Not A Pack'].status, 'invalid');
});

test('check reports a pinned digest whose bytes are corrupt as corrupt', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  const corruptBytes = new Uint8Array(packs.alpha.image.bytes);
  corruptBytes[corruptBytes.length - 5] ^= 0xff;
  const pin = {
    name: 'fixtures-owner/corrupt-notes',
    version: '1.0.0',
    license: 'MIT',
    image: { stateRoot: packs.alpha.image.stateRoot, bytes: corruptBytes },
    sha256: sha256(corruptBytes),
  };
  await seedProject(dirs.source, [pin]);
  await seedCache(dirs.publisherHome, [pin]);
  const result = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  assert.equal(result.code, 1);
  const [entry] = JSON.parse(result.stdout).entries;
  assert.equal(entry.status, 'corrupt');
  assert.match(entry.detail, /V5 verification failed/);
});

test('check accepts an explicit --lockfile and fails clearly when it is missing', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedCache(dirs.publisherHome, [packs.alpha]);
  await mkdir(path.join(dirs.source, 'locks'), { recursive: true });
  await writeFile(
    path.join(dirs.source, 'locks', 'team.lock.json'),
    lockFor([packs.alpha])
  );
  const ok = await runCli(
    ['cache', 'check', '--lockfile', 'locks/team.lock.json'],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(ok.code, 0, ok.stderr);
  const missing = await runCli(['cache', 'check'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /knolo\.lock\.json is missing/);
});

test('export writes only named packs, keeps pins, and omits unselected entries and private fields', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const lockBefore = await readFile(path.join(dirs.source, 'knolo.lock.json'));
  const out = path.join(dirs.root, 'bundle');
  const result = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.includes(dirs.publisherHome), false);
  assert.deepEqual(await listFiles(out), [
    `${packs.alpha.sha256}.knolo`,
    'manifest.json',
  ]);
  const manifestText = await readFile(path.join(out, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestText);
  assert.deepEqual(Object.keys(manifest), ['version', 'entries']);
  assert.equal(manifest.version, 'knolo-cache-export-v1');
  assert.deepEqual(manifest.entries, [
    {
      pack: 'fixtures-owner/alpha-notes',
      version: '1.0.0',
      sha256: packs.alpha.sha256,
      stateRoot: packs.alpha.image.stateRoot,
      license: 'MIT',
      file: `${packs.alpha.sha256}.knolo`,
      sizeBytes: packs.alpha.image.bytes.byteLength,
    },
  ]);
  // No registry URL, no absolute local path, no beta pack, and no lock bytes.
  assert.equal(manifestText.includes(REGISTRY), false);
  assert.equal(manifestText.includes(dirs.root), false);
  assert.equal(manifestText.includes('beta'), false);
  const copied = await readFile(path.join(out, `${packs.alpha.sha256}.knolo`));
  assert.deepEqual(Buffer.from(copied), Buffer.from(packs.alpha.image.bytes));
  assert.deepEqual(
    await readFile(path.join(dirs.source, 'knolo.lock.json')),
    lockBefore
  );
});

test('export output is deterministic regardless of --pack order', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const first = path.join(dirs.root, 'first');
  const second = path.join(dirs.root, 'second');
  const common = ['--confirm-redistribution'];
  const a = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/beta-notes',
      ...common,
      '--out',
      first,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  const b = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/beta-notes',
      '--pack',
      'fixtures-owner/alpha-notes',
      ...common,
      '--out',
      second,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  assert.deepEqual(
    await readFile(path.join(first, 'manifest.json')),
    await readFile(path.join(second, 'manifest.json'))
  );
  assert.deepEqual(await listFiles(first), await listFiles(second));
});

test('export refuses without redistribution confirmation, usage gaps, and non-allowlisted licenses', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  const proprietary = {
    ...packs.beta,
    name: 'fixtures-owner/closed-notes',
    license: 'LicenseRef-Proprietary',
  };
  await seedProject(dirs.source, [packs.alpha, proprietary]);
  await seedCache(dirs.publisherHome, [packs.alpha, proprietary]);
  const out = path.join(dirs.root, 'bundle');

  const noConfirm = await runCli(
    ['cache', 'export', '--pack', 'fixtures-owner/alpha-notes', '--out', out],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(noConfirm.code, 1);
  assert.match(noConfirm.stderr, /--confirm-redistribution/);

  const noPack = await runCli(
    ['cache', 'export', '--confirm-redistribution', '--out', out],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(noPack.code, 2);

  const withVersion = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes@1.0.0',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(withVersion.code, 2);
  assert.match(withVersion.stderr, /without a version/);

  const closed = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/closed-notes',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(closed.code, 1);
  assert.match(closed.stderr, /not on the redistribution allowlist/);
  await assert.rejects(stat(out), { code: 'ENOENT' });
});

test('export is all or nothing: one bad selection writes no directory', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  // Only alpha is cached. Beta is selected but missing.
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const out = path.join(dirs.root, 'bundle');
  const result = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/beta-notes',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /beta-notes cache entry is missing/);
  assert.match(result.stderr, /Nothing was written/);
  await assert.rejects(stat(out), { code: 'ENOENT' });
});

test('export never overwrites an existing directory', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha]);
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const out = path.join(dirs.root, 'existing');
  await mkdir(out);
  await writeFile(path.join(out, 'keep.txt'), 'do not touch\n');
  const result = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /already exists/);
  assert.deepEqual(await listFiles(out), ['keep.txt']);
  assert.equal(
    await readFile(path.join(out, 'keep.txt'), 'utf8'),
    'do not touch\n'
  );
});

test('export refuses a cache file that does not match its pin', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha]);
  const tampered = new Uint8Array(packs.alpha.image.bytes);
  tampered[tampered.length - 5] ^= 0xff;
  await mkdir(path.dirname(cachePath(dirs.publisherHome, packs.alpha.sha256)), {
    recursive: true,
  });
  await writeFile(cachePath(dirs.publisherHome, packs.alpha.sha256), tampered);
  const out = path.join(dirs.root, 'bundle');
  const result = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      out,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /is mismatched/);
  await assert.rejects(stat(out), { code: 'ENOENT' });
});

test('import into a receiver with the same lockfile makes the cache ready and is idempotent', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const bundle = path.join(dirs.root, 'bundle');
  const exported = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/beta-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(exported.code, 0, exported.stderr);

  // The receiver gets a byte-identical copy of the lockfile and an empty home.
  const sourceLock = await readFile(path.join(dirs.source, 'knolo.lock.json'));
  await writeFile(path.join(dirs.receiver, 'knolo.lock.json'), sourceLock);

  const before = await runCli(['cache', 'check'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(before.code, 1);
  assert.match(before.stdout, /missing/);

  const imported = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(imported.code, 0, imported.stderr);
  assert.match(
    imported.stdout,
    /imported\s+fixtures-owner\/alpha-notes@1\.0\.0/
  );
  assert.match(imported.stdout, /lockfile knolo\.lock\.json unchanged/);

  for (const pack of [packs.alpha, packs.beta]) {
    const copied = await readFile(cachePath(dirs.receiverHome, pack.sha256));
    assert.deepEqual(Buffer.from(copied), Buffer.from(pack.image.bytes));
  }

  const ready = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(ready.code, 0, ready.stderr);
  assert.equal(JSON.parse(ready.stdout).ready, true);

  const repeat = await runCli(['cache', 'import', bundle, '--json'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(repeat.code, 0, repeat.stderr);
  const repeatReport = JSON.parse(repeat.stdout);
  assert.deepEqual(
    repeatReport.entries.map((entry) => entry.status),
    ['present', 'present']
  );
  assert.deepEqual(
    await readFile(path.join(dirs.receiver, 'knolo.lock.json')),
    sourceLock
  );
});

test('import rejects a receiver lock that pins a different digest and writes nothing', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const bundle = path.join(dirs.root, 'bundle');
  await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/beta-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );

  const other = fixtureImage('a different alpha pack revision');
  const receiverLock = lockFor([
    { ...packs.alpha, image: other, sha256: sha256(other.bytes) },
    packs.beta,
  ]);
  await writeFile(path.join(dirs.receiver, 'knolo.lock.json'), receiverLock);

  const result = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /fixtures-owner\/alpha-notes sha256 is/);
  assert.match(
    result.stderr,
    /The lockfile was not changed\. Nothing was written\./
  );
  await assert.rejects(stat(path.join(dirs.receiverHome, '.knolo')), {
    code: 'ENOENT',
  });
  assert.equal(
    await readFile(path.join(dirs.receiver, 'knolo.lock.json'), 'utf8'),
    receiverLock
  );
});

test('import rejects a bundle pack the receiver lock does not pin, and a missing receiver lock', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha]);
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const bundle = path.join(dirs.root, 'bundle');
  await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );

  const noLock = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(noLock.code, 1);
  assert.match(noLock.stderr, /knolo\.lock\.json is missing/);

  await writeFile(
    path.join(dirs.receiver, 'knolo.lock.json'),
    lockFor([packs.beta])
  );
  const unpinned = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(unpinned.code, 1);
  assert.match(unpinned.stderr, /fixtures-owner\/alpha-notes is not pinned/);
  await assert.rejects(stat(path.join(dirs.receiverHome, '.knolo')), {
    code: 'ENOENT',
  });
});

test('import rejects a tampered image, an unlisted file, and unknown manifest fields', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha]);
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const bundle = path.join(dirs.root, 'bundle');
  await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  await writeFile(
    path.join(dirs.receiver, 'knolo.lock.json'),
    lockFor([packs.alpha])
  );

  const image = path.join(bundle, `${packs.alpha.sha256}.knolo`);
  const original = await readFile(image);
  const tampered = Buffer.from(original);
  tampered[tampered.length - 5] ^= 0xff;
  await writeFile(image, tampered);
  const badBytes = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(badBytes.code, 1);
  assert.match(badBytes.stderr, /Nothing was written/);
  await assert.rejects(stat(cachePath(dirs.receiverHome, packs.alpha.sha256)), {
    code: 'ENOENT',
  });
  await writeFile(image, original);

  await writeFile(path.join(bundle, 'notes.txt'), 'extra\n');
  const extra = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(extra.code, 1);
  assert.match(extra.stderr, /notes\.txt, which the manifest does not list/);
  await rm(path.join(bundle, 'notes.txt'));

  const manifestPath = path.join(bundle, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.entries[0].localPath = '/Users/someone/.knolo/cache';
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const unknownField = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(unknownField.code, 1);
  assert.match(unknownField.stderr, /unknown field localPath/);
  await assert.rejects(stat(cachePath(dirs.receiverHome, packs.alpha.sha256)), {
    code: 'ENOENT',
  });
});

test('import never replaces a cache file that already holds different bytes', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha, packs.beta]);
  await seedCache(dirs.publisherHome, [packs.alpha, packs.beta]);
  const bundle = path.join(dirs.root, 'bundle');
  await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/beta-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  await writeFile(
    path.join(dirs.receiver, 'knolo.lock.json'),
    lockFor([packs.alpha, packs.beta])
  );

  // The receiver already holds different bytes at beta's digest path.
  const conflictPath = cachePath(dirs.receiverHome, packs.beta.sha256);
  await mkdir(path.dirname(conflictPath), { recursive: true });
  const squatter = Buffer.from('local file the user already has');
  await writeFile(conflictPath, squatter);

  const result = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /already exists with different content/);
  assert.match(result.stderr, /Import does not replace files/);
  assert.deepEqual(await readFile(conflictPath), squatter);
  // Alpha was valid, but no partial import is left behind.
  await assert.rejects(stat(cachePath(dirs.receiverHome, packs.alpha.sha256)), {
    code: 'ENOENT',
  });
});

test('import rejects a non-directory or missing bundle path', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.receiver, [packs.alpha]);
  const notDir = path.join(dirs.root, 'plain.txt');
  await writeFile(notDir, 'not a bundle\n');
  const asFile = await runCli(['cache', 'import', notDir], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(asFile.code, 1);
  assert.match(asFile.stderr, /not a directory/);
  const absent = await runCli(
    ['cache', 'import', path.join(dirs.root, 'nope')],
    {
      cwd: dirs.receiver,
      home: dirs.receiverHome,
    }
  );
  assert.equal(absent.code, 1);
  assert.match(absent.stderr, /Bundle directory was not found/);
});

test('an image shared by two pack names is exported and imported once', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  const alias = { ...packs.alpha, name: 'fixtures-owner/alpha-mirror' };
  await seedProject(dirs.source, [packs.alpha, alias]);
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const bundle = path.join(dirs.root, 'bundle');
  const exported = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--pack',
      'fixtures-owner/alpha-mirror',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(exported.code, 0, exported.stderr);
  assert.deepEqual(await listFiles(bundle), [
    `${packs.alpha.sha256}.knolo`,
    'manifest.json',
  ]);
  await writeFile(
    path.join(dirs.receiver, 'knolo.lock.json'),
    lockFor([packs.alpha, alias])
  );
  const imported = await runCli(['cache', 'import', bundle, '--json'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(imported.code, 0, imported.stderr);
  assert.deepEqual(
    JSON.parse(imported.stdout).entries.map((entry) => entry.status),
    ['imported', 'imported']
  );
  assert.deepEqual(
    await listFiles(path.join(dirs.receiverHome, '.knolo', 'cache', 'sha256')),
    [`${packs.alpha.sha256}.knolo`]
  );
  const ready = await runCli(['cache', 'check'], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(ready.code, 0, ready.stderr);
});

test('a V4 pack is reported as incompatible and cannot be exported', async (t) => {
  const dirs = await layout(t);
  const v4Bytes = new Uint8Array(
    await core.buildPack([
      {
        id: 'refund.md',
        text: '# Refund policy\n\nCustomers may request a refund.',
      },
    ])
  );
  assert.equal(
    core.isPackV4(
      v4Bytes.buffer.slice(
        v4Bytes.byteOffset,
        v4Bytes.byteOffset + v4Bytes.byteLength
      )
    ),
    true
  );
  // The digest matches the pin, so the V4 format is the only failure.
  const pack = {
    name: 'fixtures-owner/legacy-notes',
    version: '0.9.0',
    license: 'MIT',
    image: { stateRoot: `sha256-${'c'.repeat(64)}` },
    sha256: sha256(v4Bytes),
  };
  await seedProject(dirs.source, [pack]);
  await mkdir(path.dirname(cachePath(dirs.publisherHome, pack.sha256)), {
    recursive: true,
  });
  await writeFile(cachePath(dirs.publisherHome, pack.sha256), v4Bytes);
  const check = await runCli(['cache', 'check', '--json'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  assert.equal(check.code, 1);
  const [entry] = JSON.parse(check.stdout).entries;
  assert.equal(entry.status, 'incompatible');
  assert.match(entry.detail, /V4 packs are not supported/);
  const exported = await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/legacy-notes',
      '--confirm-redistribution',
      '--out',
      path.join(dirs.root, 'bundle'),
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(exported.code, 1);
  assert.match(exported.stderr, /is incompatible/);
});

test('check and export never write into the publisher home', async (t) => {
  const dirs = await layout(t);
  const packs = fixtures();
  await seedProject(dirs.source, [packs.alpha]);
  await seedCache(dirs.publisherHome, [packs.alpha]);
  const cacheDir = path.join(dirs.publisherHome, '.knolo', 'cache', 'sha256');
  const cacheBefore = await listFiles(cacheDir);
  const lockBefore = await readFile(path.join(dirs.source, 'knolo.lock.json'));
  const bundle = path.join(dirs.root, 'bundle');
  await runCli(['cache', 'check'], {
    cwd: dirs.source,
    home: dirs.publisherHome,
  });
  await runCli(
    [
      'cache',
      'export',
      '--pack',
      'fixtures-owner/alpha-notes',
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.deepEqual(await listFiles(cacheDir), cacheBefore);
  assert.deepEqual(
    await readFile(path.join(dirs.source, 'knolo.lock.json')),
    lockBefore
  );
  assert.deepEqual(await listFiles(bundle), [
    `${packs.alpha.sha256}.knolo`,
    'manifest.json',
  ]);
});

test('import refuses a bundle above the aggregate size limit before copying', async (t) => {
  const dirs = await layout(t);
  const { alpha, beta } = fixtures();
  await seedProject(dirs.source, [alpha, beta]);
  await seedProject(dirs.receiver, [alpha, beta]);
  await seedCache(dirs.publisherHome, [alpha, beta]);
  const bundle = path.join(dirs.root, 'large-bundle');
  const exported = await runCli(
    [
      'cache',
      'export',
      '--pack',
      alpha.name,
      '--pack',
      beta.name,
      '--confirm-redistribution',
      '--out',
      bundle,
    ],
    { cwd: dirs.source, home: dirs.publisherHome }
  );
  assert.equal(exported.code, 0, exported.stderr);
  const manifestPath = path.join(bundle, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  for (const entry of manifest.entries) entry.sizeBytes = 300 * 1024 * 1024;
  await writeFile(manifestPath, JSON.stringify(manifest));
  const imported = await runCli(['cache', 'import', bundle], {
    cwd: dirs.receiver,
    home: dirs.receiverHome,
  });
  assert.equal(imported.code, 1);
  assert.match(imported.stderr, /exceed 512 MiB/);
  await assert.rejects(stat(path.join(dirs.receiverHome, '.knolo')), {
    code: 'ENOENT',
  });
});

test('cache check drains the complete JSON report before exiting 1 with many missing pins', async (t) => {
  const dirs = await layout(t);
  const packCount = 2000;
  const packs = Array.from({ length: packCount }, (_, index) => {
    const name = `fixtures-owner/missing-${String(index).padStart(4, '0')}`;
    const digest = sha256(name);
    return {
      name,
      version: '1.0.0',
      license: 'MIT',
      sha256: digest,
      image: { stateRoot: `sha256-${digest}` },
    };
  });
  await seedProject(dirs.receiver, packs);
  const child = spawn(process.execPath, [cli, 'cache', 'check', '--json'], {
    cwd: dirs.receiver,
    env: {
      PATH: process.env.PATH ?? '',
      HOME: dirs.receiverHome,
      USERPROFILE: dirs.receiverHome,
      TMPDIR: dirs.root,
      TEMP: dirs.root,
      TMP: dirs.root,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15000,
  });
  const closed = once(child, 'close');
  const stderr = [];
  child.stderr.on('data', (chunk) => stderr.push(chunk));
  const stdout = [];
  // Model a slow downstream reader so the report exceeds the pipe buffer.
  for await (const chunk of child.stdout) {
    stdout.push(chunk);
    await delay(25);
  }
  const [code, signal] = await closed;
  assert.equal(signal, null);
  assert.equal(code, 1, Buffer.concat(stderr).toString('utf8'));
  const report = JSON.parse(Buffer.concat(stdout).toString('utf8'));
  assert.equal(report.ready, false);
  assert.equal(report.counts.missing, packCount);
  assert.deepEqual(
    report.entries.map(({ pack, status }) => ({ pack, status })),
    packs.map(({ name }) => ({ pack: name, status: 'missing' }))
  );
});
