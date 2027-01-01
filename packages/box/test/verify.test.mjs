import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { boxStatus, buildBox, digestScopeSources, verifyBox } =
  await import('../dist/index.js');
const { main } = await import('../dist/cli.js');
const { isDeniedInitPath, isDeniedPath } = await import('../dist/deny.js');

async function setup({ autoRebuild } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-verify-'));
  const grok = path.join(home, 'grok');
  const topicDir = path.join(grok, 'memory-v2', 'topics');
  await mkdir(topicDir, { recursive: true });
  const notePath = path.join(topicDir, 'note.md');
  await writeFile(notePath, 'BOX_VERIFY_PHRASE stays pinned.\n');
  const config = {
    output: path.join(home, 'out'),
    grokHome: grok,
    agents: ['box'],
    ...(autoRebuild ? { autoRebuild: true } : {}),
    scopes: {
      files: { roots: [] },
      skills: { roots: [] },
      memory: { roots: [path.join(grok, 'memory-v2')] },
      transcripts: { roots: [] },
    },
  };
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, JSON.stringify(config));
  return { home, config, configPath, notePath };
}

async function quietMain(argv) {
  const log = console.log;
  const error = console.error;
  const out = [];
  console.log = (line) => out.push(String(line));
  console.error = () => {};
  try {
    const code = await main(argv, {});
    return { code, report: out.length ? JSON.parse(out.join('\n')) : null };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('verify passes when every image matches its pin', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const report = await verifyBox(config);
    assert.equal(report.ok, true);
    assert.equal(report.strict, false);
    assert.equal(report.scopes.length, 1);
    assert.equal(report.scopes[0].id, 'memory');
    assert.equal(report.scopes[0].pinMatches, true);
    assert.equal(report.scopes[0].stale, false);
    assert.equal(report.scopes[0].builtAt, '2026-12-03T00:00:00.000Z');

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 0);
    assert.equal(cli.report.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify, status, and rebuild accept a UTF-8 BOM-prefixed pins.json', async () => {
  const { home, config } = await setup();
  try {
    const first = await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const rawPins = await readFile(pinsPath, 'utf8');
    await writeFile(pinsPath, `\uFEFF${rawPins}`);

    const report = await verifyBox(config);
    assert.equal(report.ok, true);
    assert.equal(report.scopes.length, 1);
    assert.equal(report.scopes[0].id, 'memory');
    assert.equal(report.scopes[0].pinMatches, true);

    const status = await boxStatus(config);
    assert.equal(status.length, 1);
    assert.equal(status[0].id, 'memory');

    // A rebuild must see the previous pins, not treat the box as unbuilt:
    // unchanged sources keep the original builtAt instead of churning.
    const rebuilt = await buildBox(
      config,
      new Date('2026-12-04T00:00:00.000Z')
    );
    assert.deepEqual(rebuilt.scopes.memory, first.scopes.memory);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify fails and names the scope when an image is changed', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bytes = await readFile(imagePath);
    bytes[Math.min(32, bytes.length - 1)] ^= 0xff;
    await writeFile(imagePath, bytes);

    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.equal(report.scopes[0].pinMatches, false);
    assert.match(report.reason, /memory/);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.equal(cli.report.ok, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build repairs a damaged image even when its sources are unchanged', async (t) => {
  const { home, config } = await setup();
  t.after(() => rm(home, { recursive: true, force: true }));
  const first = await buildBox(config, new Date('2026-12-03T00:00:00Z'));
  const imagePath = path.join(config.output, 'memory.v5');
  const original = await readFile(imagePath);
  const damaged = Buffer.from(original);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(imagePath, damaged);
  assert.equal((await verifyBox(config)).ok, false);

  const repaired = await buildBox(config, new Date('2026-12-04T00:00:00Z'));
  assert.equal((await verifyBox(config, { strict: true })).ok, true);
  assert.deepEqual(await readFile(imagePath), original);
  assert.equal(repaired.scopes.memory.sha256, first.scopes.memory.sha256);

  const reused = await buildBox(config, new Date('2026-12-05T00:00:00Z'));
  assert.deepEqual(reused.scopes.memory, repaired.scopes.memory);
});

test('verify fails when nothing has been built', async () => {
  const { home, config, configPath } = await setup();
  try {
    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.deepEqual(report.scopes, []);
    assert.match(report.reason, /knolo-box build/);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('stale sources pass by default and fail with --strict', async () => {
  const { home, config, configPath, notePath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    await writeFile(notePath, 'BOX_VERIFY_PHRASE changed after build.\n');

    const relaxed = await verifyBox(config);
    assert.equal(relaxed.ok, true);
    assert.equal(relaxed.scopes[0].pinMatches, true);
    assert.equal(relaxed.scopes[0].stale, true);

    const strict = await verifyBox(config, { strict: true });
    assert.equal(strict.ok, false);
    assert.equal(strict.strict, true);
    assert.match(strict.reason, /memory/);

    assert.equal((await quietMain(['verify', '--config', configPath])).code, 0);
    assert.equal(
      (await quietMain(['verify', '--strict', '--config', configPath])).code,
      1
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify never triggers an auto-rebuild', async () => {
  const { home, config, notePath } = await setup({ autoRebuild: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const pinsBefore = await readFile(pinsPath, 'utf8');
    await writeFile(notePath, 'BOX_VERIFY_PHRASE changed after build.\n');

    const report = await verifyBox(config);
    assert.equal(report.scopes[0].stale, true);
    assert.equal(await readFile(pinsPath, 'utf8'), pinsBefore);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

for (const timing of ['before', 'after']) {
  test(`an empty files root created ${timing} build stays fresh until its first text`, async (t) => {
    const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-empty-'));
    t.after(() => rm(home, { recursive: true, force: true }));
    const skills = path.join(home, 'skills');
    const files = path.join(home, 'notes');
    await mkdir(skills);
    await writeFile(path.join(skills, 'SKILL.md'), 'Public guide.\n');
    if (timing === 'before') await mkdir(files);
    const config = {
      output: path.join(home, 'out'),
      grokHome: home,
      agents: ['box'],
      autoRebuild: true,
      scopes: {
        files: { roots: [files] },
        skills: { roots: [skills] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    const configPath = path.join(home, 'box.json');
    await writeFile(configPath, JSON.stringify(config));
    const source = { scope: 'files', roots: [files], grokHome: home };
    const before = await digestScopeSources(source);
    assert.notEqual(before.sourceDigest, null);
    const built = await buildBox(config, new Date('2026-12-03T00:00:00Z'));
    assert.deepEqual(Object.keys(built.scopes), ['skills']);
    assert.equal((await verifyBox(config, { strict: true })).ok, true);

    if (timing === 'after') await mkdir(files);
    await writeFile(path.join(files, 'catalog.json'), '{}\n');
    const after = await digestScopeSources(source);
    assert.equal(after.sourceDigest, before.sourceDigest);
    const strict = await quietMain([
      'verify',
      '--strict',
      '--config',
      configPath,
    ]);
    assert.equal(strict.code, 0);
    const idle = await boxStatus(config, new Date('2026-12-03T00:00:05Z'));
    assert.equal(idle[0].lastAutoRebuild, null);
    assert.deepEqual(built.emptyDigests, { files: before.sourceDigest });

    await writeFile(path.join(files, 'guide.txt'), 'First public note.\n');
    const changed = await verifyBox(config, { strict: true });
    assert.equal(changed.ok, false);
    assert.match(changed.reason, /files/);
    const next = await boxStatus(config, new Date('2026-12-03T00:00:06Z'));
    assert.deepEqual(
      next.map((scope) => scope.id),
      ['files', 'skills']
    );
    assert.equal(next[0].lastAutoRebuild.ok, true);
    const pins = JSON.parse(
      await readFile(path.join(config.output, 'pins.json'), 'utf8')
    );
    assert.deepEqual(pins.scopes.skills, built.scopes.skills);
    assert.equal(Object.hasOwn(pins, 'emptyDigests'), false);
    assert.equal((await verifyBox(config, { strict: true })).ok, true);

    await rm(files, { recursive: true });
    const removed = await verifyBox(config, { strict: true });
    assert.equal(removed.ok, false);
    const deleted = removed.scopes.find((scope) => scope.id === 'files');
    assert.equal(deleted.pinMatches, true);
    assert.equal(deleted.stale, true);
  });
}

test('--strict fails when a scope with no image gains text after the build', async () => {
  const { home, config, configPath } = await setup();
  try {
    const sessionDir = path.join(home, 'sessions', 'one');
    const filesRoot = path.join(home, 'notes');
    await mkdir(filesRoot, { recursive: true });
    const withEmptyScopes = {
      ...config,
      scopes: {
        ...config.scopes,
        files: { roots: [filesRoot] },
        transcripts: { roots: [path.join(home, 'sessions')] },
      },
    };
    await writeFile(configPath, JSON.stringify(withEmptyScopes));
    await buildBox(withEmptyScopes, new Date('2026-12-03T00:00:00.000Z'));

    const fresh = await verifyBox(withEmptyScopes, { strict: true });
    assert.equal(fresh.ok, true);
    assert.deepEqual(
      fresh.scopes.map((scope) => scope.id),
      ['memory']
    );

    // files had an empty root, transcripts had a missing root. Both now
    // have text that no image contains.
    await writeFile(path.join(filesRoot, 'plan.md'), 'BOX_VERIFY_NEW plan.\n');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({ session_summary: 'BOX_VERIFY_NEW session' })
    );

    const relaxed = await verifyBox(withEmptyScopes);
    assert.equal(relaxed.ok, true);

    const strict = await verifyBox(withEmptyScopes, { strict: true });
    assert.equal(strict.ok, false);
    assert.match(strict.reason, /files/);
    assert.match(strict.reason, /transcripts/);
    assert.doesNotMatch(strict.reason, /memory/);
    assert.equal(
      (await quietMain(['verify', '--strict', '--config', configPath])).code,
      1
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('deny path filters strip NTFS alternate data streams and avoid quadratic trimming', () => {
  for (const denied of [
    'auth.json::$DATA',
    'auth.json. ::$DATA',
    '.env:$DATA',
    'certs/server.key::$DATA',
    '.ssh::$DATA/config',
    'keys/id_rsa:Zone.Identifier',
    'C:auth.json',
    'C:.env::$DATA',
  ]) {
    assert.equal(isDeniedPath(denied), true, denied);
    assert.equal(isDeniedInitPath(denied), true, denied);
  }

  for (const deniedInit of [
    'secrets::$DATA/token.txt',
    'cookie-seed.txt::$DATA',
    'C:secrets/token.txt',
  ]) {
    assert.equal(isDeniedInitPath(deniedInit), true, deniedInit);
  }

  for (const allowed of [
    'C:\\Users\\alice\\notes.md',
    'docs/2026-01-01T12:00:00Z.md',
    'notes/summary.md',
  ]) {
    assert.equal(isDeniedPath(allowed), false, allowed);
    assert.equal(isDeniedInitPath(allowed), false, allowed);
  }

  const adversarial = `${'. '.repeat(25_000)}x`;
  const started = performance.now();
  assert.equal(isDeniedPath(adversarial), false);
  assert.equal(isDeniedInitPath(adversarial), false);
  assert.ok(performance.now() - started < 500);
});
