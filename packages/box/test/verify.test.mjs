import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';

const { boxStatus, buildBox, ensureFresh, exportBox, verifyBox } =
  await import('../dist/index.js');
const { main } = await import('../dist/cli.js');

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function openService(output) {
  const mcp = JSON.parse(
    await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
  );
  return KnoloOpenClawService.create(mcp);
}

async function setup({ autoRebuild, withSkill } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-verify-'));
  const grok = path.join(home, 'grok');
  const topicDir = path.join(grok, 'memory-v2', 'topics');
  await mkdir(topicDir, { recursive: true });
  const notePath = path.join(topicDir, 'note.md');
  await writeFile(notePath, 'BOX_VERIFY_PHRASE stays pinned.\n');
  let skillRoots = [];
  if (withSkill) {
    const skillDir = path.join(grok, 'skills', 'refund-notes');
    await mkdir(skillDir, { recursive: true });
    await writeFile(
      path.join(skillDir, 'SKILL.md'),
      'BOX_SKILL_PHRASE stays shareable.\n'
    );
    skillRoots = [path.join(grok, 'skills')];
  }
  const config = {
    output: path.join(home, 'out'),
    grokHome: grok,
    agents: ['box'],
    ...(autoRebuild ? { autoRebuild: true } : {}),
    scopes: {
      files: { roots: [] },
      skills: { roots: skillRoots },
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

test('verify and status reject a tampered stateRoot even when sha256 matches', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.memory.stateRoot = `sha256-${'f'.repeat(64)}`;
    const tamperedPins = `${JSON.stringify(pins, null, 2)}\n`;
    await writeFile(pinsPath, tamperedPins);

    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.equal(report.scopes[0].pinMatches, false);
    assert.equal(report.scopes[0].stale, false);
    assert.match(report.reason, /memory/);
    assert.equal(await readFile(pinsPath, 'utf8'), tamperedPins);

    const status = await boxStatus(config);
    assert.equal(status[0].pinMatches, false);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.equal(cli.report.ok, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify and status reject non-V5 bytes even when pins.json matches their sha256', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bogus = Buffer.from('not a valid V5 knowledge image\n');
    await writeFile(imagePath, bogus);
    const pinsPath = path.join(config.output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.memory.sha256 = sha256Hex(bogus);
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.equal(report.scopes[0].pinMatches, false);
    assert.match(report.reason, /memory/);

    const status = await boxStatus(config);
    assert.equal(status[0].pinMatches, false);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.equal(cli.report.ok, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify fails closed on malformed scope pin entries in pins.json', async () => {
  const { home, config, configPath } = await setup({ withSkill: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.memory = 'corrupted';
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.equal(
      report.scopes.find((scope) => scope.id === 'skills')?.pinMatches,
      true
    );
    assert.equal(
      report.scopes.find((scope) => scope.id === 'memory')?.pinMatches,
      false
    );
    assert.match(report.reason, /memory/);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.equal(cli.report.ok, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build repairs a corrupted image even when sources are unchanged', async () => {
  const { home, config } = await setup();
  try {
    const first = await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bytes = await readFile(imagePath);
    bytes[Math.min(32, bytes.length - 1)] ^= 0xff;
    await writeFile(imagePath, bytes);

    assert.equal((await verifyBox(config)).ok, false);

    const repaired = await buildBox(
      config,
      new Date('2026-12-03T01:00:00.000Z')
    );
    assert.equal(repaired.scopes.memory.sha256, first.scopes.memory.sha256);
    assert.equal(
      repaired.scopes.memory.stateRoot,
      first.scopes.memory.stateRoot
    );
    assert.equal(repaired.scopes.memory.builtAt, '2026-12-03T01:00:00.000Z');

    const verified = await verifyBox(config);
    assert.equal(verified.ok, true);
    assert.equal(verified.scopes[0].pinMatches, true);
    assert.equal(verified.scopes[0].stale, false);

    const service = await openService(config.output);
    const search = await service.search(
      { query: 'BOX_VERIFY_PHRASE' },
      { agentId: 'box' }
    );
    assert.equal(search.hits.length, 1);

    // An intact, unchanged scope still reuses the cached image and builtAt.
    const cached = await buildBox(config, new Date('2026-12-03T02:00:00.000Z'));
    assert.equal(cached.scopes.memory.builtAt, '2026-12-03T01:00:00.000Z');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build repairs a tampered stateRoot pin and restores verify and export', async () => {
  const { home, config } = await setup({ withSkill: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.skills.stateRoot = `sha256-${'f'.repeat(64)}`;
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

    assert.equal((await verifyBox(config)).ok, false);

    await buildBox(config, new Date('2026-12-03T01:00:00.000Z'));
    assert.equal((await verifyBox(config)).ok, true);

    const exported = await exportBox({
      config,
      out: path.join(home, 'exported'),
      license: 'Apache-2.0',
      scopes: ['skills'],
    });
    assert.equal(exported.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build repairs a cached image whose policyRoot does not match boxPolicy', async () => {
  const { home, config } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const foreign = createKnowledgeImageV5({
      actor: 'knolo-box',
      policy: { version: 1, default: 'allow' },
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'source: memory-v2/topics/note.md\nlocator: lines 1-1\n\nforeign policy\n'
          ),
          meta: {
            scope: 'memory',
            path: 'memory-v2/topics/note.md',
            locator: 'lines 1-1',
          },
        },
      ],
    });
    await writeFile(path.join(config.output, 'memory.v5'), foreign.bytes);
    const pinsPath = path.join(config.output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.memory.sha256 = sha256Hex(foreign.bytes);
    pins.scopes.memory.stateRoot = foreign.stateRoot;
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

    await buildBox(config, new Date('2026-12-03T01:00:00.000Z'));
    assert.equal((await verifyBox(config)).ok, true);
    const service = await openService(config.output);
    const search = await service.search(
      { query: 'BOX_VERIFY_PHRASE' },
      { agentId: 'box' }
    );
    assert.equal(search.hits.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('ensureFresh still fails closed without hiding a tampered image when sources are unchanged', async () => {
  const { home, config } = await setup({ autoRebuild: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bytes = await readFile(imagePath);
    bytes[Math.min(32, bytes.length - 1)] ^= 0xff;
    await writeFile(imagePath, bytes);

    const rebuilt = await ensureFresh(
      config,
      new Date('2026-12-03T00:05:00.000Z')
    );
    assert.equal(rebuilt, null);
    assert.equal((await verifyBox(config)).ok, false);
    await assert.rejects(
      () => openService(config.output),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify, status, and export read pins.json saved with a UTF-8 BOM', async () => {
  const { home, config } = await setup({ withSkill: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const raw = await readFile(pinsPath, 'utf8');
    await writeFile(pinsPath, `\uFEFF${raw}`);

    assert.equal((await verifyBox(config)).ok, true);
    assert.equal(
      (await boxStatus(config)).every((scope) => scope.pinMatches),
      true
    );
    const exported = await exportBox({
      config,
      out: path.join(home, 'exported'),
      license: 'Apache-2.0',
      scopes: ['skills'],
    });
    assert.equal(exported.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
