import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

let networkCalls = 0;
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
async function linkDirectory(target, dest) {
  try {
    await symlink(target, dest, 'dir');
  } catch (error) {
    if (process.platform === 'win32' && error?.code === 'EPERM') {
      await symlink(path.resolve(path.dirname(dest), target), dest, 'junction');
      return;
    }
    throw error;
  }
}
async function tryLinkFile(target, dest) {
  try {
    await symlink(target, dest);
    return true;
  } catch (error) {
    if (process.platform === 'win32' && error?.code === 'EPERM') {
      return false;
    }
    throw error;
  }
}
function rejectNetwork() {
  networkCalls += 1;
  throw new Error('network disabled');
}
globalThis.fetch = rejectNetwork;
http.request = rejectNetwork;
http.get = rejectNetwork;
https.request = rejectNetwork;
https.get = rejectNetwork;

const box = await import('../dist/index.js');
const { main } = await import('../dist/cli.js');
const { KnoloOpenClawService, KnoloPluginError } = await import('@knolo/tools');
const core = await import('@knolo/core');
const cortex = await import('@knolo/core/cortex');

const {
  BoxError,
  SESSION_COUNT_CAP,
  boxStatus,
  buildBox,
  chatFileTooLarge,
  defaultBoxConfig,
  initBox,
  loadBoxConfig,
  mcpBinPath,
  selectNewestSessions,
  turnTooLarge,
} = box;
const { mountKnowledgeImageV5 } = core;
const { askCortex, createCortexSession, verifyCortexAnswer } = cortex;
const { createKnowledgeImageV5 } = core;

const binPath = fileURLToPath(new URL('../bin/knolo-box.mjs', import.meta.url));
const CHAT_CAP = 8 * 1024 * 1024;
const FILE_CAP = 256 * 1024;
const TURN_SIZE = 7000;

function sized(marker, total) {
  assert.ok(marker.length < total);
  return marker + 'x'.repeat(total - marker.length);
}

async function tempHome() {
  return box.normalizePlatformPath(
    await mkdtemp(path.join(os.tmpdir(), 'knolo-box-'))
  );
}

async function indexedText(output) {
  const names = (await readdir(output)).filter((name) => name.endsWith('.v5'));
  const parts = [];
  for (const name of names) {
    const bytes = await readFile(path.join(output, name));
    const image = mountKnowledgeImageV5(bytes);
    for (const object of image.objects) {
      parts.push(Buffer.from(object.bytes).toString('utf8'));
    }
  }
  return parts.join('\n');
}

async function openService(output) {
  const raw = JSON.parse(
    await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
  );
  const {
    agentId: _agentId,
    sessionId: _sessionId,
    autoRebuild: _autoRebuild,
    ...plugin
  } = raw;
  return KnoloOpenClawService.create(plugin);
}

async function writeComputer(home) {
  const grok = path.join(home, 'grok');
  const output = path.join(home, 'out');
  const notes = path.join(grok, 'notes');
  const skillDir = path.join(grok, 'skills', 'release-notes');
  const topicDir = path.join(
    grok,
    'memory-v2',
    'workspaces',
    'example',
    'topics'
  );
  const inbox = path.join(
    grok,
    'memory-v2',
    'workspaces',
    'example',
    'observations',
    '_inbox'
  );
  const session = path.join(grok, 'sessions', 'demo');
  const huge = path.join(grok, 'sessions', 'huge');
  const capped = path.join(grok, 'sessions', 'capped');
  const turns = path.join(grok, 'sessions', 'turns');
  await Promise.all(
    [notes, skillDir, topicDir, inbox, session, huge, capped, turns].map(
      (dir) => mkdir(dir, { recursive: true })
    )
  );
  await writeFile(
    path.join(skillDir, 'SKILL.md'),
    '# Release skill\n\nBOX_SKILL_PHRASE release checklist lives here.\n'
  );
  await writeFile(path.join(skillDir, 'README.md'), 'SKILL_README_SECRET\n');
  await writeFile(
    path.join(topicDir, 'release.md'),
    '# Release\n\nBOX_MEMORY_PHRASE quarterly close is draft.\n'
  );
  await writeFile(
    path.join(inbox, 'seen.md'),
    'BOX_OBSERVATION_PHRASE seen once.\n'
  );
  await writeFile(
    path.join(grok, 'memory-v2', 'workspaces', 'example', 'MEMORY.md'),
    'UNIQUE_MEMORY_INDEX\n'
  );
  await writeFile(
    path.join(grok, 'memory-v2', 'readme.md'),
    'MEMORY_OTHER_SECRET\n'
  );
  await mkdir(path.join(grok, 'memory-v2', 'global'), { recursive: true });
  await writeFile(
    path.join(grok, 'memory-v2', 'global', 'state.sqlite'),
    'UNIQUE_SQLITE_SECRET'
  );
  await writeFile(
    path.join(notes, 'hours.md'),
    'BOX_FILE_PHRASE warehouse hours.\n'
  );
  await writeFile(
    path.join(notes, 'plain.txt'),
    'BOX_TXT_PHRASE plain note.\n'
  );
  await writeFile(path.join(notes, 'code.js'), 'JS_SECRET\n');
  await writeFile(
    path.join(notes, 'huge.md'),
    Buffer.concat([
      Buffer.from('FILE_TOO_LARGE_SECRET\n'),
      Buffer.alloc(FILE_CAP, 0x62),
    ])
  );
  await mkdir(path.join(notes, 'node_modules'), { recursive: true });
  await writeFile(
    path.join(notes, 'node_modules', 'secret.md'),
    'NODE_MODULES_SECRET\n'
  );
  await writeFile(
    path.join(notes, '.env'),
    'UNIQUE_ENV_SECRET\n-----BEGIN PRIVATE KEY-----\n'
  );
  await writeFile(path.join(notes, '.env.local'), 'ENV_LOCAL_SECRET\n');
  await writeFile(
    path.join(notes, 'auth.json'),
    '{"token":"UNIQUE_AUTH_SECRET"}\n'
  );
  await writeFile(path.join(notes, 'config.toml'), 'UNIQUE_CONFIG_SECRET\n');
  await writeFile(path.join(session, 'secrets.pem'), 'UNIQUE_PEM_SECRET\n');
  await writeFile(path.join(session, 'id_rsa'), 'UNIQUE_KEY_SECRET\n');
  await writeFile(
    path.join(session, 'system_prompt.txt'),
    'SYSTEM_PROMPT_SECRET\n'
  );
  await writeFile(
    path.join(session, 'tool_definitions.json'),
    'TOOL_DEFINITIONS_SECRET\n'
  );
  await writeFile(path.join(session, 'updates.jsonl'), 'UPDATES_SECRET\n');
  await writeFile(
    path.join(session, 'summary.json'),
    `${JSON.stringify(
      {
        agent_name: 'release',
        generated_title: 'Quarterly notes',
        session_summary: 'BOX_SUMMARY_PHRASE valve log review',
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-04T00:00:00Z',
        info: { cwd: '/work/example' },
      },
      null,
      2
    )}\n`
  );
  const chat = [
    { type: 'system', content: 'SYSTEM_SECRET do not index' },
    { type: 'user', content: 'BOX_USER_PHRASE posting rules are draft only' },
    { type: 'reasoning', content: 'REASONING_SECRET hidden' },
    {
      type: 'assistant',
      content: JSON.stringify([
        { type: 'text', text: 'BOX_ASSISTANT_PHRASE noted' },
        { type: 'tool_use', name: 'shell', input: 'TOOL_USE_SECRET' },
      ]),
    },
    { type: 'tool_result', content: 'TOOL_RESULT_SECRET raw tool output' },
    { type: 'backend_tool_call', content: 'BACKEND_SECRET' },
  ];
  await writeFile(
    path.join(session, 'chat_history.jsonl'),
    `${chat.map((row) => JSON.stringify(row)).join('\n')}\n`
  );
  await writeFile(
    path.join(huge, 'summary.json'),
    `${JSON.stringify({
      agent_name: 'release',
      generated_title: 'Large log',
      session_summary: 'BOX_BIG_SUMMARY kept',
      updated_at: '2026-11-04T01:00:00Z',
    })}\n`
  );
  await writeFile(
    path.join(huge, 'chat_history.jsonl'),
    Buffer.concat([Buffer.from('BOX_BIG_CHAT\n'), Buffer.alloc(CHAT_CAP, 0x20)])
  );
  await writeFile(
    path.join(capped, 'summary.json'),
    `${JSON.stringify({
      agent_name: 'release',
      session_summary: 'cap session',
      updated_at: '2026-11-04T02:00:00Z',
    })}\n`
  );
  const capLines = [];
  for (let index = 0; index < 9; index += 1) {
    const marker = index === 0 ? 'SESSION_CAP_HEAD' : `pad-${index}`;
    capLines.push({ type: 'user', content: sized(marker, TURN_SIZE) });
  }
  capLines.push({
    type: 'user',
    content: sized('SESSION_CAP_TAIL', TURN_SIZE),
  });
  await writeFile(
    path.join(capped, 'chat_history.jsonl'),
    `${capLines.map((row) => JSON.stringify(row)).join('\n')}\n`
  );
  await writeFile(
    path.join(turns, 'summary.json'),
    `${JSON.stringify({
      agent_name: 'release',
      session_summary: 'turn cap',
      updated_at: '2026-11-04T03:00:00Z',
    })}\n`
  );
  await writeFile(
    path.join(turns, 'chat_history.jsonl'),
    `${[
      { type: 'user', content: `TURN_TOO_BIG_${'A'.repeat(9000)}` },
      {
        type: 'user',
        content: 'TURN_KEPT_PHRASE posting rules are draft only',
      },
    ]
      .map((row) => JSON.stringify(row))
      .join('\n')}\n`
  );
  const configPath = path.join(home, 'box.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        output: '~/out',
        grokHome: '$GROK_HOME',
        agents: ['box', 'publisher', 'box'],
        scopes: {
          files: { roots: ['${GROK_HOME}/notes'] },
          skills: { roots: ['~/grok/skills'] },
          memory: { roots: ['$GROK_HOME/memory-v2'] },
          transcripts: { roots: ['$GROK_HOME/sessions'] },
        },
      },
      null,
      2
    )}\n`
  );
  const config = await loadBoxConfig(configPath, { GROK_HOME: grok }, home);
  return { config, configPath, grok, output };
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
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
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out: ${args.join(' ')}`));
    }, 15000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

test('indexes Grok files and keeps secrets out of every image', async () => {
  const home = await tempHome();
  try {
    const { config, output } = await writeComputer(home);
    assert.equal(config.output, output);
    assert.deepEqual(config.agents, ['box', 'publisher']);
    const firstAt = new Date('2026-11-04T03:00:00.000Z');
    const pins = await buildBox(config, firstAt);
    const text = await indexedText(output);
    for (const secret of [
      'UNIQUE_ENV_SECRET',
      'ENV_LOCAL_SECRET',
      'UNIQUE_AUTH_SECRET',
      'UNIQUE_SQLITE_SECRET',
      'UNIQUE_MEMORY_INDEX',
      'UNIQUE_CONFIG_SECRET',
      'UNIQUE_PEM_SECRET',
      'UNIQUE_KEY_SECRET',
      'SYSTEM_PROMPT_SECRET',
      'TOOL_DEFINITIONS_SECRET',
      'UPDATES_SECRET',
      'SYSTEM_SECRET',
      'REASONING_SECRET',
      'TOOL_USE_SECRET',
      'TOOL_RESULT_SECRET',
      'BACKEND_SECRET',
      'SKILL_README_SECRET',
      'MEMORY_OTHER_SECRET',
      'JS_SECRET',
      'NODE_MODULES_SECRET',
      'FILE_TOO_LARGE_SECRET',
      'BOX_BIG_CHAT',
      'TURN_TOO_BIG_',
      'SESSION_CAP_TAIL',
      '-----BEGIN PRIVATE KEY-----',
    ]) {
      assert.equal(text.includes(secret), false, secret);
    }
    for (const kept of [
      'BOX_SKILL_PHRASE',
      'BOX_MEMORY_PHRASE',
      'BOX_OBSERVATION_PHRASE',
      'BOX_FILE_PHRASE',
      'BOX_TXT_PHRASE',
      'BOX_SUMMARY_PHRASE',
      'BOX_USER_PHRASE',
      'BOX_ASSISTANT_PHRASE',
      'BOX_BIG_SUMMARY',
      'SESSION_CAP_HEAD',
      'TURN_KEPT_PHRASE',
      'source: memory-v2/workspaces/example/topics/release.md',
      'source: skills/release-notes/SKILL.md',
      'source: sessions/demo/chat_history.jsonl',
      'locator: turn 1',
      'when: 2026-11-04T00:00:00Z',
      'agent: release',
      'cwd: /work/example',
    ]) {
      assert.equal(text.includes(kept), true, kept);
    }
    assert.equal(
      pins.skipped.some(
        (item) => item.reason === 'too-large' && item.path === 'notes/huge.md'
      ),
      true
    );
    assert.equal(
      pins.skipped.some(
        (item) =>
          item.reason === 'too-large' &&
          item.path === 'sessions/huge/chat_history.jsonl'
      ),
      true
    );

    const raw = JSON.parse(
      await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
    );
    assert.equal(raw.agentId, 'box');
    assert.equal(raw.maxAuditRecords, 10000);
    assert.equal(raw.maxAuditBytes, 256 * 1024 * 1024);
    assert.equal(raw.auditDir, path.join(output, 'audit'));
    assert.deepEqual(
      raw.mounts.map((mount) => mount.id),
      ['files', 'skills', 'memory', 'transcripts']
    );
    assert.deepEqual(raw.mounts.find((mount) => mount.id === 'memory').agents, [
      'box',
    ]);
    assert.deepEqual(
      raw.mounts.find((mount) => mount.id === 'transcripts').agents,
      ['box']
    );
    assert.deepEqual(raw.mounts.find((mount) => mount.id === 'skills').agents, [
      'box',
      'publisher',
    ]);
    assert.equal(raw.grokHome, config.grokHome);
    for (const mount of raw.mounts) {
      assert.equal(path.isAbsolute(mount.path), true);
      assert.equal(mount.principal, 'box:reader');
      assert.equal(mount.builtAt, '2026-11-04T03:00:00.000Z');
      assert.match(mount.sourceDigest, /^[a-f0-9]{64}$/);
      assert.equal(mount.sourceRoots.length > 0, true);
      for (const root of mount.sourceRoots) {
        assert.equal(path.isAbsolute(root), true);
      }
    }
    const shared = JSON.parse(
      await readFile(path.join(output, 'knolo-mcp-shared.json'), 'utf8')
    );
    assert.deepEqual(
      shared.mounts.map((mount) => mount.id),
      ['files', 'skills']
    );
    assert.equal(shared.grokHome, config.grokHome);
    assert.equal(
      shared.mounts.some((mount) => mount.id === 'memory'),
      false
    );

    const caller = { agentId: 'box', sessionId: 'knolo-box-test' };
    const service = await openService(output);
    const found = await service.search(
      { query: 'BOX_MEMORY_PHRASE', imageIds: ['memory'], limit: 4 },
      caller
    );
    assert.equal(found.receipts.length, 1);
    assert.equal(found.hits.length, 1);
    assert.equal(found.hits[0].receiptId, found.receipts[0].receiptId);
    assert.match(
      found.hits[0].excerpt,
      /source: memory-v2\/workspaces\/example\/topics\/release.md/
    );
    assert.match(found.hits[0].excerpt, /locator: lines \d+-\d+/);
    assert.equal(found.hits[0].excerpt.includes('when:'), false);
    await service.verifyReceipt(found.receipts[0].receiptId);
    const receipt = JSON.parse(
      await readFile(
        path.join(output, 'audit', `${found.receipts[0].receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(receipt.version, 'openclaw-knolo-query-v1');
    const full = await service.get(
      {
        imageId: found.hits[0].imageId,
        objectId: found.hits[0].objectId,
        stateRoot: found.hits[0].stateRoot,
      },
      caller
    );
    assert.match(full.content, /BOX_MEMORY_PHRASE/);
    const skill = await service.search(
      { query: 'BOX_SKILL_PHRASE', imageIds: ['skills'], limit: 4 },
      caller
    );
    assert.equal(skill.receipts.length, 1);
    assert.match(
      skill.hits[0].excerpt,
      /source: skills\/release-notes\/SKILL.md/
    );
    assert.match(skill.hits[0].excerpt, /locator: lines /);
    const verified = await service.verify('memory', caller);
    assert.equal(verified[0].valid, true);
    assert.equal(verified[0].stale, false);
    assert.equal(verified[0].builtAt, '2026-11-04T03:00:00.000Z');
    const status = service.status(caller);
    assert.equal(Object.hasOwn(status[0], 'builtAt'), false);
    assert.equal(Object.hasOwn(status[0], 'stale'), false);
    const freshStatus = await service.statusWithFreshness(caller);
    assert.equal(
      freshStatus.find((item) => item.imageId === 'memory').stale,
      false
    );
    assert.equal(
      freshStatus.find((item) => item.imageId === 'memory').builtAt,
      '2026-11-04T03:00:00.000Z'
    );
    const printed = await boxStatus(config);
    assert.equal(printed.find((item) => item.id === 'memory').pinMatches, true);
    assert.equal(printed.find((item) => item.id === 'memory').stale, false);
    assert.equal(
      printed.find((item) => item.id === 'memory').builtAt,
      '2026-11-04T03:00:00.000Z'
    );

    await assert.rejects(
      () =>
        service.search(
          { query: 'BOX_MEMORY_PHRASE', imageIds: ['memory'] },
          { agentId: 'publisher' }
        ),
      (error) => {
        assert.equal(error instanceof KnoloPluginError, true);
        assert.equal(error.code, 'ACCESS_DENIED');
        assert.equal(error.message.includes('BOX_MEMORY_PHRASE'), false);
        return true;
      }
    );
    await assert.rejects(
      () =>
        service.search(
          { query: 'BOX_USER_PHRASE', imageIds: ['transcripts'] },
          { agentId: 'publisher' }
        ),
      (error) => {
        assert.equal(error.code, 'ACCESS_DENIED');
        return true;
      }
    );
    const sharedHit = await service.search(
      { query: 'BOX_FILE_PHRASE', imageIds: ['files'] },
      { agentId: 'publisher' }
    );
    assert.match(sharedHit.hits[0].excerpt, /BOX_FILE_PHRASE/);

    const again = await buildBox(config, new Date('2026-11-05T03:00:00.000Z'));
    assert.equal(again.scopes.memory.stateRoot, pins.scopes.memory.stateRoot);
    assert.equal(again.scopes.memory.builtAt, pins.scopes.memory.builtAt);
    assert.equal(again.scopes.skills.builtAt, pins.scopes.skills.builtAt);
    const memoryPath = path.join(output, 'memory.v5');
    const beforeRewrite = await readFile(memoryPath);
    await rm(memoryPath);
    const rewritten = await buildBox(
      config,
      new Date('2026-11-05T04:00:00.000Z')
    );
    assert.equal(
      rewritten.scopes.memory.stateRoot,
      pins.scopes.memory.stateRoot
    );
    assert.equal(rewritten.scopes.memory.builtAt, '2026-11-05T04:00:00.000Z');
    assert.deepEqual(await readFile(memoryPath), beforeRewrite);

    const topic = path.join(
      home,
      'grok',
      'memory-v2',
      'workspaces',
      'example',
      'topics',
      'release.md'
    );
    await writeFile(
      topic,
      '# Release\n\nBOX_MEMORY_PHRASE edited after the first build.\n'
    );
    const drifted = await boxStatus(config);
    assert.equal(drifted.find((item) => item.id === 'memory').stale, true);
    assert.equal(drifted.find((item) => item.id === 'memory').pinMatches, true);
    assert.equal(
      drifted.find((item) => item.id === 'memory').builtAt,
      rewritten.scopes.memory.builtAt
    );
    assert.equal(drifted.find((item) => item.id === 'skills').stale, false);
    const current = await openService(output);
    const driftedTool = await current.statusWithFreshness(caller);
    assert.equal(
      driftedTool.find((item) => item.imageId === 'memory').stale,
      true
    );
    assert.equal(
      driftedTool.find((item) => item.imageId === 'memory').builtAt,
      rewritten.scopes.memory.builtAt
    );
    const driftedVerify = await current.verify('memory', caller);
    assert.equal(driftedVerify[0].valid, true);
    assert.equal(driftedVerify[0].stale, true);
    assert.equal(driftedVerify[0].builtAt, rewritten.scopes.memory.builtAt);
    const edited = await buildBox(config, new Date('2026-11-06T03:00:00.000Z'));
    assert.notEqual(
      edited.scopes.memory.stateRoot,
      pins.scopes.memory.stateRoot
    );
    assert.equal(edited.scopes.memory.builtAt, '2026-11-06T03:00:00.000Z');
    assert.equal(edited.scopes.skills.stateRoot, pins.scopes.skills.stateRoot);
    assert.equal(edited.scopes.skills.builtAt, pins.scopes.skills.builtAt);
    const rebuilt = await boxStatus(config);
    assert.equal(rebuilt.find((item) => item.id === 'memory').stale, false);
    assert.equal(rebuilt.find((item) => item.id === 'memory').pinMatches, true);
    assert.equal(
      rebuilt.find((item) => item.id === 'memory').builtAt,
      '2026-11-06T03:00:00.000Z'
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a private-key or token match writes no new image', async () => {
  const secrets = [
    '-----BEGIN PRIVATE KEY-----',
    '-----BEGIN RSA PRIVATE KEY-----',
    '-----BEGIN OPENSSH PRIVATE KEY-----',
    '-----BEGIN EC PRIVATE KEY-----',
    '-----BEGIN DSA PRIVATE KEY-----',
    '-----BEGIN ENCRYPTED PRIVATE KEY-----',
    `ghp_${'a'.repeat(20)}`,
    'github_pat_example_token_value',
    'AKIAIOSFODNN7EXAMPLE',
    `AIza${'A'.repeat(35)}`,
    'xoxb-1234567890-abcdef',
    `sk_live_${'a'.repeat(16)}`,
    `rk_live_${'b'.repeat(16)}`,
    `Bearer ${'a'.repeat(24)}`,
    'kno_PublishToken012345678901234567890',
    'API_KEY=abcd1234',
    'export AWS_SECRET_ACCESS_KEY=abcd1234',
  ];
  for (const secretLine of secrets) {
    const home = await tempHome();
    try {
      const grok = path.join(home, 'grok');
      const topicDir = path.join(grok, 'memory-v2', 'topics');
      await mkdir(topicDir, { recursive: true });
      const topic = path.join(topicDir, 'note.md');
      await writeFile(topic, 'clean box note\n');
      const config = {
        output: path.join(home, 'out'),
        grokHome: grok,
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [path.join(grok, 'memory-v2')] },
          transcripts: { roots: [] },
        },
      };
      const pins = await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
      const imagePath = path.join(config.output, 'memory.v5');
      const before = await readFile(imagePath);
      await writeFile(topic, `${secretLine}\nclean box note\n`);
      await assert.rejects(
        () => buildBox(config, new Date('2026-11-06T00:00:00.000Z')),
        (error) => {
          assert.equal(error instanceof BoxError, true);
          assert.equal(error.code, 'BOX_SECRET');
          assert.match(error.message, /No new image was written/);
          assert.equal(error.message.includes(secretLine), false);
          return true;
        }
      );
      assert.deepEqual(await readFile(imagePath), before);
      const pinsAfter = JSON.parse(
        await readFile(path.join(config.output, 'pins.json'), 'utf8')
      );
      assert.equal(pinsAfter.scopes.memory.builtAt, pins.scopes.memory.builtAt);
      assert.equal(
        pinsAfter.scopes.memory.stateRoot,
        pins.scopes.memory.stateRoot
      );
      assert.equal(pinsAfter.scopes.memory.sha256, pins.scopes.memory.sha256);
      const secretStatus = await boxStatus(config);
      assert.equal(secretStatus[0].stale, true);
      assert.equal(secretStatus[0].pinMatches, true);
      assert.equal(secretStatus[0].builtAt, pins.scopes.memory.builtAt);
      assert.equal(JSON.stringify(secretStatus).includes(secretLine), false);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('ordinary prose and safe assignments still build while metadata secrets are refused', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    const filesDir = path.join(home, 'notes');
    await mkdir(topicDir, { recursive: true });
    await mkdir(filesDir, { recursive: true });
    await writeFile(
      path.join(topicDir, 'note.md'),
      'TITLE=refund\nThe password stays in the vault.\nAPI_KEY is unset.\nBearer token docs.\n'
    );
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [filesDir] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    const pins = await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    assert.ok(pins.scopes.memory);

    await writeFile(
      path.join(filesDir, 'ghp_1234567890abcdefghij.md'),
      'clean body text\n'
    );
    await assert.rejects(
      () => buildBox(config, new Date('2026-11-05T00:00:00.000Z')),
      (error) => error instanceof BoxError && error.code === 'BOX_SECRET'
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a flipped image byte fails the pin and returns no chunk text', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(topicDir, { recursive: true });
    await writeFile(
      path.join(topicDir, 'note.md'),
      'BOX_FLIP_PHRASE stays sealed.\n'
    );
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bytes = await readFile(imagePath);
    bytes[Math.min(32, bytes.length - 1)] ^= 0xff;
    await writeFile(imagePath, bytes);
    const status = await boxStatus(config);
    assert.equal(status[0].pinMatches, false);
    assert.equal(status[0].stale, false);
    await assert.rejects(
      () => openService(config.output),
      (error) => {
        assert.equal(error instanceof KnoloPluginError, true);
        assert.equal(error.code, 'IMAGE_INVALID');
        assert.equal(error.message.includes('BOX_FLIP_PHRASE'), false);
        return true;
      }
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a missing source root is stale while the pin still matches', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(topicDir, { recursive: true });
    await writeFile(path.join(topicDir, 'note.md'), 'BOX_ROOT_PHRASE\n');
    const root = path.join(grok, 'memory-v2');
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [root] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    await rm(root, { recursive: true, force: true });
    const status = await boxStatus(config);
    assert.equal(status[0].id, 'memory');
    assert.equal(status[0].pinMatches, true);
    assert.equal(status[0].stale, true);
    assert.equal(status[0].builtAt, '2026-11-04T00:00:00.000Z');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a grokHome reached through a symlink labels sources like the real path', async () => {
  const home = await realpath(await tempHome());
  try {
    const grok = path.join(home, 'grok');
    const skillDir = path.join(grok, 'skills', 'team', 'notes');
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, 'SKILL.md'), 'linked home note\n');
    const link = path.join(home, 'link');
    await linkDirectory(grok, link);
    const digest = (grokHome) =>
      box.digestScopeSources({
        scope: 'skills',
        roots: [path.join(grokHome, 'skills', 'team')],
        grokHome,
      });
    const real = await digest(grok);
    const linked = await digest(link);
    assert.equal(real.missingRoot, false);
    assert.equal(linked.missingRoot, false);
    assert.equal(linked.sourceDigest, real.sourceDigest);
    const wrongHome = await box.digestScopeSources({
      scope: 'skills',
      roots: [path.join(link, 'skills', 'team')],
      grokHome: path.join(link, 'skills'),
    });
    assert.notEqual(wrongHome.sourceDigest, linked.sourceDigest);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an absent sibling root stays fresh until a real root changes', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(topicDir, { recursive: true });
    const note = path.join(topicDir, 'note.md');
    await writeFile(note, 'BOX_SIBLING_PHRASE\n');
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: false,
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: {
          roots: [
            path.join(grok, 'memory-v2'),
            path.join(grok, 'missing-memory'),
          ],
        },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    const built = await boxStatus(config);
    assert.equal(built[0].id, 'memory');
    assert.equal(built[0].pinMatches, true);
    assert.equal(built[0].stale, false);
    await writeFile(note, 'BOX_SIBLING_PHRASE changed.\n');
    const changed = await boxStatus(config);
    assert.equal(changed[0].pinMatches, true);
    assert.equal(changed[0].stale, true);
    assert.equal(changed[0].builtAt, '2026-11-04T00:00:00.000Z');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an empty computer does not walk the home directory', async () => {
  const home = await tempHome();
  try {
    const config = defaultBoxConfig(
      { GROK_HOME: path.join(home, 'grok') },
      home
    );
    assert.deepEqual(config.scopes.files.roots, []);
    await mkdir(config.output, { recursive: true });
    await writeFile(
      path.join(config.output, 'knolo-mcp.json'),
      '{"mounts":[{"id":"old"}]}\n'
    );
    await writeFile(
      path.join(config.output, 'knolo-mcp-shared.json'),
      '{"mounts":[{"id":"old"}]}\n'
    );
    const pins = await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    assert.deepEqual(pins.scopes, {});
    assert.equal(
      pins.skipped.every((item) => item.path.startsWith(home)),
      true
    );
    const names = await readdir(config.output);
    assert.equal(names.includes('knolo-mcp.json'), false);
    assert.equal(names.includes('knolo-mcp-shared.json'), false);
    assert.equal(
      names.some((name) => name.endsWith('.v5')),
      false
    );
    const configPath = path.join(home, 'box.json');
    await writeFile(
      configPath,
      `${JSON.stringify({
        output: config.output,
        grokHome: config.grokHome,
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      })}\n`
    );
    assert.equal(await main(['mcp', '--config', configPath]), 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a symlink into a denied directory is not indexed', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const notes = path.join(grok, 'notes');
    const logs = path.join(notes, 'logs');
    await mkdir(logs, { recursive: true });
    await writeFile(path.join(logs, 'secret.md'), 'SYMLINK_LOG_SECRET\n');
    await linkDirectory('logs', path.join(notes, 'archive'));
    await tryLinkFile(
      path.join(logs, 'secret.md'),
      path.join(notes, 'alias.md')
    );
    await writeFile(path.join(notes, 'ok.md'), 'SYMLINK_OK_PHRASE\n');
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [notes] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config);
    const text = await indexedText(config.output);
    assert.equal(text.includes('SYMLINK_LOG_SECRET'), false);
    assert.equal(text.includes('SYMLINK_OK_PHRASE'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a later build removes a shared config with no mounts', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const skillDir = path.join(grok, 'skills', 'release-notes');
    await mkdir(path.join(grok, 'memory-v2', 'topics'), { recursive: true });
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, 'SKILL.md'), 'BOX_SKILL_STAYS\n');
    await writeFile(
      path.join(grok, 'memory-v2', 'topics', 'only.md'),
      'BOX_PRIVATE_STAYS\n'
    );
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box', 'publisher'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [path.join(grok, 'skills')] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config);
    assert.equal(
      (await readdir(config.output)).includes('knolo-mcp-shared.json'),
      true
    );
    config.scopes.skills.roots = [];
    await buildBox(config);
    const names = await readdir(config.output);
    assert.equal(names.includes('knolo-mcp-shared.json'), false);
    assert.equal(names.includes('skills.v5'), true);
    const raw = JSON.parse(
      await readFile(path.join(config.output, 'knolo-mcp.json'), 'utf8')
    );
    assert.deepEqual(
      raw.mounts.map((mount) => mount.id),
      ['memory']
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('private-only images omit the shared config', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    await mkdir(path.join(grok, 'memory-v2', 'topics'), { recursive: true });
    await writeFile(
      path.join(grok, 'memory-v2', 'topics', 'only.md'),
      'BOX_PRIVATE_ONLY\n'
    );
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config);
    const names = await readdir(config.output);
    assert.equal(names.includes('memory.v5'), true);
    assert.equal(names.includes('knolo-mcp-shared.json'), false);
    const raw = JSON.parse(
      await readFile(path.join(config.output, 'knolo-mcp.json'), 'utf8')
    );
    assert.deepEqual(
      raw.mounts.map((mount) => mount.id),
      ['memory']
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('strict verification survives a locale change but still detects source edits', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const docs = path.join(home, 'docs');
  const output = path.join(home, 'out');
  const configPath = path.join(home, 'box.json');
  await mkdir(docs);
  await writeFile(
    configPath,
    JSON.stringify({
      grokHome: home,
      output,
      scopes: { files: { roots: [docs] } },
    })
  );
  // Czech collates "ch" after "g". Check the byte order explicitly as well,
  // since some Node builds ignore the locale environment variables.
  const expected = createHash('sha256');
  for (const name of ['README.md', 'changelog.md', 'guide.md']) {
    const text = `Contents of ${name}\n`;
    await writeFile(path.join(docs, name), text);
    expected.update(`docs/${name}\0${text}\0`);
  }
  function run(locale, ...args) {
    return spawnSync(
      process.execPath,
      [binPath, ...args, '--config', configPath],
      {
        env: { ...process.env, LC_ALL: locale, LANG: locale },
        encoding: 'utf8',
      }
    );
  }
  const build = run('en_US.UTF-8', 'build');
  assert.equal(build.status, 0, build.stderr);
  const verify = () => run('cs_CZ.UTF-8', 'verify', '--strict');
  const fresh = verify();
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.equal(JSON.parse(fresh.stdout).scopes[0].stale, false);
  const pins = JSON.parse(
    await readFile(path.join(output, 'pins.json'), 'utf8')
  );
  assert.equal(pins.scopes.files.sourceDigest, expected.digest('hex'));

  await writeFile(path.join(docs, 'guide.md'), 'Revised guide\n');
  const changed = verify();
  assert.equal(changed.status, 1, changed.stderr);
  const [scope] = JSON.parse(changed.stdout).scopes;
  assert.equal(scope.pinMatches, true);
  assert.equal(scope.stale, true);
});

test('session and turn caps stay inside the exported limits', () => {
  assert.equal(SESSION_COUNT_CAP, 2000);
  assert.equal(turnTooLarge('a'.repeat(8192)), false);
  assert.equal(turnTooLarge('a'.repeat(8193)), true);
  assert.equal(chatFileTooLarge(CHAT_CAP), false);
  assert.equal(chatFileTooLarge(CHAT_CAP + 1), true);
  const sessions = Array.from({ length: 2001 }, (_, index) => ({
    updatedAt: String(index).padStart(5, '0'),
    path: `s${index}`,
  }));
  const selected = selectNewestSessions(sessions);
  assert.equal(selected.length, 2000);
  assert.equal(selected[0].path, 's2000');
  assert.equal(
    selected.some((item) => item.path === 's0'),
    false
  );
  const tied = selectNewestSessions(
    [
      { updatedAt: '2026-11-04', path: 'b' },
      { updatedAt: '2026-11-04', path: 'a' },
      { updatedAt: '2026-11-03', path: 'c' },
    ],
    2
  );
  assert.deepEqual(
    tied.map((item) => item.path),
    ['a', 'b']
  );
});

test('newest sessions are selected by instant across UTC offsets', () => {
  const sessions = [
    { path: 'older', updatedAt: '2026-12-11T07:00:00+07:00' },
    { path: 'newest', updatedAt: '2026-12-11T00:30:00Z' },
    { path: 'oldest', updatedAt: '2026-12-10T18:00:00-05:00' },
  ];
  assert.deepEqual(
    selectNewestSessions(sessions, 2).map((s) => s.path),
    ['newest', 'older']
  );
  assert.equal(sessions[0].path, 'older');
});

test('equal instants use the path tie-breaker despite different timestamp spellings', () => {
  const sessions = [
    { path: 'z', updatedAt: '2026-12-11T07:00:00+07:00' },
    { path: 'a', updatedAt: '2026-12-11T00:00:00Z' },
    { path: 'b', updatedAt: '2026-12-11T00:00:00.000Z' },
  ];
  assert.deepEqual(
    selectNewestSessions(sessions).map((s) => s.path),
    ['a', 'b', 'z']
  );
});

test('session caps use UTF-8 order for tied instants and legacy labels', () => {
  const tied = [
    { path: 'apple', updatedAt: '2026-12-11T00:00:00Z' },
    { path: 'Zebra', updatedAt: '2026-12-11T07:00:00+07:00' },
  ];
  const legacy = [
    { path: 'one', updatedAt: 'Zebra' },
    { path: 'two', updatedAt: 'apple' },
  ];
  for (const rows of [tied, legacy]) {
    assert.deepEqual(selectNewestSessions(rows, 1), [rows[1]]);
    assert.deepEqual(selectNewestSessions([...rows].reverse(), 1), [rows[1]]);
  }
});

test('fractional seconds sort chronologically at the session cap boundary', () => {
  const sessions = Array.from({ length: SESSION_COUNT_CAP }, (_, index) => ({
    path: `older-${index}`,
    updatedAt: '2026-12-11T00:00:00Z',
  }));
  sessions.push({ path: 'newest', updatedAt: '2026-12-11T00:00:00.001Z' });
  const selected = selectNewestSessions(sessions);
  assert.equal(selected.length, SESSION_COUNT_CAP);
  assert.equal(selected[0].path, 'newest');
});

test('the session cap keeps the latest instant within a millisecond', () => {
  const sessions = Array.from({ length: SESSION_COUNT_CAP }, (_, index) => ({
    path: `a-${index}`,
    updatedAt: '2026-12-11T07:00:00.123456+07:00',
  }));
  const latest = { path: 'z', updatedAt: '2026-12-11T00:00:00.123456001Z' };
  sessions.push(latest);
  const selected = selectNewestSessions(sessions);
  assert.equal(selected.length, SESSION_COUNT_CAP);
  assert.equal(selected[0], latest);
});

test('fractional timestamps use the path only for equal instants', () => {
  const sessions = [
    { path: 'a', updatedAt: '2026-12-11T00:00:00.12Z' },
    { path: 'c', updatedAt: '2026-12-11T01:00:00.120900+01:00' },
    { path: 'b', updatedAt: '2026-12-11T00:00:00.1209Z' },
    { path: 'd', updatedAt: '2026-12-11T00:00:00.12089Z' },
  ];
  assert.deepEqual(
    selectNewestSessions(sessions).map((session) => session.path),
    ['b', 'c', 'd', 'a']
  );
});

test('zoned timestamps precede unparseable labels with a stable legacy fallback', () => {
  const sessions = [
    { path: 'invalid', updatedAt: 'not-a-time' },
    { path: 'local', updatedAt: '2026-12-12T12:00:00' },
    { path: 'missing', updatedAt: '' },
    { path: 'valid', updatedAt: '2026-12-11T00:00:00Z' },
  ];
  assert.deepEqual(
    selectNewestSessions(sessions).map((s) => s.path),
    ['valid', 'invalid', 'local', 'missing']
  );
});

test('build indexes sessions whose summary.json has non-string fields', async () => {
  const home = await tempHome();
  const grok = path.join(home, 'grok');
  const output = path.join(home, 'out');
  const summaries = {
    epoch: { session_summary: 'EPOCH_ONE', updated_at: 1765432100 },
    epoch2: { session_summary: 'EPOCH_TWO', updated_at: 1765432200 },
    nested: {
      agent_name: { name: 'grok' },
      session_summary: 'NESTED_FIELDS',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: { seconds: 1765432300 },
    },
    zoned: {
      session_summary: 'ZONED_SESSION',
      updated_at: '2026-12-11T00:00:00Z',
    },
  };
  for (const [name, summary] of Object.entries(summaries)) {
    const dir = path.join(grok, 'sessions', name);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'summary.json'), JSON.stringify(summary));
  }
  const configPath = path.join(home, 'box.json');
  await writeFile(configPath, JSON.stringify({ grokHome: grok, output }));
  const config = await loadBoxConfig(configPath, {}, home);
  const pins = await buildBox(config);
  assert.ok(pins.scopes.transcripts);
  const text = await indexedText(output);
  for (const marker of [
    'EPOCH_ONE',
    'EPOCH_TWO',
    'NESTED_FIELDS',
    'ZONED_SESSION',
  ]) {
    assert.match(text, new RegExp(marker, 'u'));
  }
  assert.doesNotMatch(text, /\[object Object\]/u);
  assert.match(text, /when: 2026-12-01T00:00:00Z/u);
});

test('cortex verify accepts a valve trace and fails closed on a changed gap or byte', async () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: 'cortex-conformance',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('The valve inspection passed.'),
        meta: { source: 'a.txt' },
      },
      {
        kind: 'chunk',
        bytes: Buffer.from('The pump was replaced.'),
        meta: { source: 'b.txt' },
      },
    ],
  });
  const session = await createCortexSession({ image: image.bytes });
  const found = await askCortex(session, {
    question: 'valve',
    mode: 'find_relevant',
  });
  const verified = await verifyCortexAnswer({
    image: image.bytes,
    question: 'valve',
    result: found,
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.traceRoot, found.receipt.traceRoot);
  const tampered = structuredClone(found);
  tampered.answer.gaps.push({
    subquestion: found.question,
    reason: 'tampered',
  });
  const gap = await verifyCortexAnswer({
    image: image.bytes,
    question: 'valve',
    result: tampered,
  });
  assert.equal(gap.ok, false);
  const flipped = Uint8Array.from(image.bytes);
  flipped[flipped.length - 1] ^= 0xff;
  const changed = await verifyCortexAnswer({
    image: flipped,
    question: 'valve',
    result: found,
  });
  assert.equal(changed.ok, false);
});

test('the launcher finds knolo-mcp and the CLI stays off stdout for help', async () => {
  // POSIX execute bits are not meaningful on Windows.
  if (process.platform !== 'win32') {
    assert.equal((await stat(binPath)).mode & 0o111, 0o111);
  }
  const mcp = mcpBinPath();
  assert.equal((await stat(mcp)).isFile(), true);
  const help = await run([binPath, '--help']);
  assert.equal(help.code, 0);
  assert.equal(help.stdout, '');
  assert.match(help.stderr, /knolo-box build\|status\|mcp\|init/);
  const missing = await run([binPath]);
  assert.equal(missing.code, 1);
  const unknown = await run([binPath, 'query']);
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /knolo-box: BOX_CONFIG/);
  const mcpHelp = await run([mcp, '--help']);
  assert.equal(mcpHelp.code, 0);
  assert.equal(mcpHelp.stdout, '');
  assert.match(mcpHelp.stderr, /knolo-mcp --config/);

  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const output = path.join(home, 'out');
    await mkdir(path.join(grok, 'memory-v2', 'topics'), { recursive: true });
    await writeFile(
      path.join(grok, 'memory-v2', 'topics', 'cli.md'),
      'CLI_MEMORY_PHRASE\n'
    );
    const configPath = path.join(home, 'box.json');
    await writeFile(
      configPath,
      `${JSON.stringify({
        output,
        grokHome: grok,
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [path.join(grok, 'memory-v2')] },
          transcripts: { roots: [] },
        },
      })}\n`
    );
    const built = await run([binPath, 'build', '--config', configPath]);
    assert.equal(built.code, 0, built.stderr);
    const status = JSON.parse(built.stdout);
    assert.equal(status[0].id, 'memory');
    assert.equal(status[0].pinMatches, true);
    assert.equal(status[0].stale, false);
    assert.match(status[0].stateRoot, /^sha256-[a-f0-9]{64}$/);
    const again = await run([binPath, 'status', '--config', configPath]);
    assert.equal(again.code, 0);
    assert.equal(JSON.parse(again.stdout)[0].stateRoot, status[0].stateRoot);
    assert.equal(await main(['build', '--config']), 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

const SKILL_BYTES = '# Skill\n\nINIT_SKILL_PHRASE lives here.\n';
const MANAGED_BYTES = '# Managed\n\nINIT_MANAGED_PHRASE lives here.\n';

async function writeSkillTree(root) {
  const workflows = path.join(root, 'workflows', 'hive');
  const managed = path.join(root, 'managed-skills', 'skills', 'sales');
  await mkdir(workflows, { recursive: true });
  await mkdir(managed, { recursive: true });
  await writeFile(path.join(workflows, 'SKILL.md'), SKILL_BYTES);
  await writeFile(path.join(managed, 'SKILL.md'), MANAGED_BYTES);
}

async function linkSkillTree(home, name, target) {
  const parent = path.join(home, name);
  await mkdir(parent, { recursive: true });
  await linkDirectory(
    path.join(target, 'workflows'),
    path.join(parent, 'workflows')
  );
  await linkDirectory(
    path.join(target, 'managed-skills'),
    path.join(parent, 'managed-skills')
  );
}

test('init follows a real directory and a symlink to the same skills pin', async () => {
  const home = await tempHome();
  const linked = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const store = path.join(linked, 'store');
    await writeSkillTree(store);
    await linkSkillTree(linked, 'sand-data', store);
    const realConfig = path.join(home, 'box.json');
    const linkConfig = path.join(linked, 'box.json');
    const real = await initBox({
      configPath: realConfig,
      roots: [home],
      home,
      env: {},
    });
    const viaLink = await initBox({
      configPath: linkConfig,
      roots: [linked],
      home: linked,
      env: {},
    });
    assert.equal(
      real.scopes.skills.roots[0],
      await realpath(path.join(home, 'agent-data', 'workflows'))
    );
    assert.equal(
      viaLink.scopes.skills.roots[0],
      await realpath(path.join(store, 'workflows'))
    );
    assert.equal(
      viaLink.scopes.skills.roots.includes(
        path.join(linked, 'sand-data', 'workflows')
      ),
      false
    );
    const now = new Date('2026-11-04T12:00:00.000Z');
    const realPins = await buildBox(
      await loadBoxConfig(realConfig, {}, home),
      now
    );
    const linkPins = await buildBox(
      await loadBoxConfig(linkConfig, {}, linked),
      now
    );
    assert.equal(
      realPins.scopes.skills.stateRoot,
      linkPins.scopes.skills.stateRoot
    );
    assert.equal(realPins.scopes.skills.sha256, linkPins.scopes.skills.sha256);
    assert.equal(
      realPins.scopes.skills.builtAt,
      linkPins.scopes.skills.builtAt
    );
    assert.deepEqual(real.scopes.files.roots, []);
    assert.deepEqual(real.scopes.memory.roots, []);
    assert.deepEqual(real.scopes.transcripts.roots, []);
  } finally {
    await rm(home, { recursive: true, force: true });
    await rm(linked, { recursive: true, force: true });
  }
});

test('init records one directory reached through a link and a real path once', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    await linkSkillTree(home, 'sand-data', path.join(home, 'agent-data'));
    const config = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(config.scopes.skills.roots, [
      await realpath(path.join(home, 'agent-data', 'workflows')),
      await realpath(path.join(home, 'agent-data', 'managed-skills', 'skills')),
    ]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init refuses two different skill parents and writes no config', async () => {
  const home = await tempHome();
  const configPath = path.join(home, 'box.json');
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    await writeSkillTree(path.join(home, 'sand-data'));
    await writeFile(
      path.join(home, 'sand-data', 'workflows', 'hive', 'SKILL.md'),
      'OTHER_SKILL_PHRASE\n'
    );
    await assert.rejects(
      () => initBox({ configPath, roots: [home], home, env: {} }),
      (error) => {
        assert.equal(error.code, 'BOX_CONFIG');
        assert.match(
          error.message,
          /workflows must resolve to one directory\. Found 2\./
        );
        assert.equal(
          error.message.includes(path.join(home, 'agent-data', 'workflows')),
          false
        );
        assert.equal(
          error.message.includes(path.join(home, 'sand-data', 'workflows')),
          false
        );
        return true;
      }
    );
    await assert.rejects(() => access(configPath));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('tolerant init keeps hub skills and does not scan the home directory', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const hubSkills = path.join(home, '.knolo', 'skills');
    const configPath = path.join(home, 'box.json');
    const code = await main(
      [
        'init',
        '--config',
        configPath,
        '--tolerant',
        '--hub-skills',
        hubSkills,
        '--agent',
        'grok-bot',
        '--auto-rebuild',
      ],
      { GROK_HOME: path.join(home, 'missing-grok') },
      home
    );
    assert.equal(code, 0);
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(written.agentId, 'grok-bot');
    assert.equal(written.autoRebuild, true);
    assert.deepEqual(written.scopes.skills.roots, [await realpath(hubSkills)]);
    assert.equal(JSON.stringify(written).includes('agent-data'), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('tolerant init names the flag when two skill folders match', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    await writeSkillTree(path.join(home, 'sand-data'));
    const configPath = path.join(home, 'many.json');
    const bin = fileURLToPath(new URL('../bin/knolo-box.mjs', import.meta.url));
    const result = spawnSync(
      process.execPath,
      [
        bin,
        'init',
        '--config',
        configPath,
        '--tolerant',
        '--root',
        home,
        '--hub-skills',
        path.join(home, '.knolo', 'skills'),
      ],
      {
        env: {
          HOME: home,
          GROK_HOME: path.join(home, 'missing-grok'),
          PATH: process.env.PATH,
        },
        encoding: 'utf8',
      }
    );
    assert.equal(result.status, 0, result.stderr);
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(written.scopes.skills.roots, [
      await realpath(path.join(home, '.knolo', 'skills')),
    ]);
    assert.equal(written.agentId, undefined);
    assert.match(
      result.stderr,
      /workflows: found 2 directories\. Pass --skills <path>\./
    );
    assert.match(
      result.stderr,
      /managed skills: found 2 directories\. Pass --managed-skills <path>\./
    );
    assert.equal(result.stderr.includes(path.join(home, 'agent-data')), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an override skips detection for that role', async () => {
  const home = await tempHome();
  try {
    const custom = path.join(home, 'custom');
    await writeSkillTree(custom);
    await writeSkillTree(path.join(home, 'agent-data'));
    const configPath = path.join(home, 'box.json');
    const config = await initBox({
      configPath,
      roots: [home],
      skills: path.join(custom, 'workflows'),
      home,
      env: {},
    });
    assert.equal(
      config.scopes.skills.roots[0],
      await realpath(path.join(custom, 'workflows'))
    );
    assert.equal(await main(['init', '--config']), 1);
    const flagged = await main(
      [
        'init',
        '--config',
        path.join(home, 'flagged.json'),
        '--root',
        home,
        '--skills',
        path.join(custom, 'workflows'),
      ],
      {},
      home
    );
    assert.equal(flagged, 0);
    const written = JSON.parse(
      await readFile(path.join(home, 'flagged.json'), 'utf8')
    );
    assert.equal(written.scopes.skills.roots[0], config.scopes.skills.roots[0]);
    assert.equal(JSON.stringify(written).includes(os.homedir()), false);
    const fromEnv = await main(
      ['init', '--config', path.join(home, 'env.json'), '--root', home],
      { KNOLO_BOX_SKILLS: path.join(custom, 'workflows') },
      home
    );
    assert.equal(fromEnv, 0);
    const envWritten = JSON.parse(
      await readFile(path.join(home, 'env.json'), 'utf8')
    );
    assert.equal(
      envWritten.scopes.skills.roots[0],
      config.scopes.skills.roots[0]
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init does not read a secret file beside a candidate', async () => {
  const home = await tempHome();
  const locked = [];
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const secret = path.join(home, 'agent-data', 'cookie-seeds.json');
    const sibling = path.join(
      home,
      'agent-data',
      'workflows',
      'box-secrets.json'
    );
    await writeFile(secret, 'COOKIE_SEED_SECRET\n', { mode: 0o600 });
    await writeFile(sibling, 'BOX_SECRET_VALUE\n', { mode: 0o600 });
    await chmod(secret, 0o000);
    await chmod(sibling, 0o000);
    locked.push(secret, sibling);
    const config = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.equal(JSON.stringify(config).includes('COOKIE_SEED_SECRET'), false);
    assert.equal(JSON.stringify(config).includes('BOX_SECRET_VALUE'), false);
  } finally {
    await Promise.all(
      locked.map((filePath) => chmod(filePath, 0o600).catch(() => undefined))
    );
    await rm(home, { recursive: true, force: true });
  }
});

test('init skips a symlink whose target is denied', async () => {
  const home = await tempHome();
  try {
    const hidden = path.join(home, 'secrets');
    await writeSkillTree(hidden);
    await linkSkillTree(home, 'agent-data', hidden);
    await writeSkillTree(path.join(home, 'sand-data'));
    const config = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(config.scopes.skills.roots, [
      await realpath(path.join(home, 'sand-data', 'workflows')),
      await realpath(path.join(home, 'sand-data', 'managed-skills', 'skills')),
    ]);
    assert.equal(
      config.scopes.skills.roots.some((root) =>
        root.includes(`${path.sep}secrets${path.sep}`)
      ),
      false
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init mounts one memory directory and one transcript directory', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const memory = path.join(home, 'agent-data', 'memory-v2');
    const sessions = path.join(home, 'agent-data', 'sessions');
    await mkdir(path.join(memory, 'topics'), { recursive: true });
    await mkdir(sessions, { recursive: true });
    const result = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(result.scopes.memory.roots, [await realpath(memory)]);
    assert.deepEqual(result.scopes.transcripts.roots, [
      await realpath(sessions),
    ]);
    assert.deepEqual(result.scopes.files.roots, []);
    assert.match(result.reports.join('\n'), /files: opt-in, left empty/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init leaves memory empty when none or several directories match', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const none = await initBox({
      configPath: path.join(home, 'none.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(none.scopes.memory.roots, []);
    assert.match(none.reports.join('\n'), /memory: no directory found/);
    await mkdir(path.join(home, 'agent-data', 'memory-v2'), {
      recursive: true,
    });
    await mkdir(path.join(home, 'sand-data', 'memory-v2'), {
      recursive: true,
    });
    const many = await initBox({
      configPath: path.join(home, 'many.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(many.scopes.memory.roots, []);
    assert.match(
      many.reports.join('\n'),
      /memory: found more than one directory/
    );
    // initBox reports canonical paths. On Windows they may use long names
    // while the temp-home fixture uses DOS 8.3 aliases. Compare the real
    // directory identities, not the spelling of those paths.
    const ambiguous = many.reports.find((line) =>
      line.startsWith('memory: found more than one directory')
    );
    assert.ok(ambiguous);
    const found = /Found (.+)\.$/.exec(ambiguous);
    assert.ok(found);
    const reportedPaths = found[1].split(', ');
    assert.equal(reportedPaths.length, 2);
    const identity = async (candidate) => {
      const details = await stat(candidate);
      assert.ok(details.isDirectory());
      assert.notEqual(details.ino, 0);
      return [details.dev, details.ino].join(':');
    };
    const expectedPaths = [
      path.join(home, 'agent-data', 'memory-v2'),
      path.join(home, 'sand-data', 'memory-v2'),
    ];
    assert.deepEqual(
      (await Promise.all(reportedPaths.map(identity))).sort(),
      (await Promise.all(expectedPaths.map(identity))).sort()
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init does not mount a memory directory that resolves to a denied path', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const hidden = path.join(home, 'secrets', 'memory-v2');
    await mkdir(hidden, { recursive: true });
    await linkDirectory(hidden, path.join(home, 'agent-data', 'memory-v2'));
    const result = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
    });
    assert.deepEqual(result.scopes.memory.roots, []);
    assert.equal(
      JSON.stringify(result.scopes).includes(`${path.sep}secrets${path.sep}`),
      false
    );
    assert.match(result.reports.join('\n'), /Denied/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a secret in one scope leaves the other scope fresh', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const skillDir = path.join(grok, 'skills', 'notes');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(skillDir, { recursive: true });
    await mkdir(topicDir, { recursive: true });
    await writeFile(path.join(skillDir, 'SKILL.md'), 'BOX_SKILL_CLEAN\n');
    await writeFile(path.join(topicDir, 'note.md'), 'clean memory note\n');
    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [path.join(grok, 'skills')] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await buildBox(config, new Date('2026-11-09T00:00:00.000Z'));
    const secretLine = `ghp_${'a'.repeat(20)}`;
    await writeFile(
      path.join(topicDir, 'note.md'),
      `${secretLine}\nclean memory note\n`
    );
    const status = await boxStatus(config);
    assert.equal(status.find((item) => item.id === 'memory').stale, true);
    assert.equal(status.find((item) => item.id === 'skills').stale, false);
    assert.equal(JSON.stringify(status).includes(secretLine), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('the builder does not use the network', () => {
  assert.equal(networkCalls, 0);
});

test('caller identity comes from the box config, then the environment', async () => {
  const home = await tempHome();
  try {
    const configPath = path.join(home, 'box.json');
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    await mkdir(topicDir, { recursive: true });
    await writeFile(
      topicDir + '/note.md',
      'IDENTITY_PHRASE stays on one image.\n'
    );
    const stored = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const fromEnv = await loadBoxConfig(
      configPath,
      {
        KNOLO_BOX_AGENT_ID: 'env-agent',
        KNOLO_BOX_SESSION_ID: 'env-session',
        KNOLO_BOX_AUTO_REBUILD: 'true',
      },
      home
    );
    assert.equal(fromEnv.agentId, 'env-agent');
    assert.equal(fromEnv.sessionId, 'env-session');
    assert.equal(fromEnv.autoRebuild, true);
    await writeFile(
      configPath,
      `${JSON.stringify({
        ...stored,
        agentId: 'file-agent',
        sessionId: 'file-session',
        autoRebuild: false,
      })}\n`
    );
    const fromFile = await loadBoxConfig(
      configPath,
      {
        KNOLO_BOX_AGENT_ID: 'env-agent',
        KNOLO_BOX_SESSION_ID: 'env-session',
        KNOLO_BOX_AUTO_REBUILD: 'true',
      },
      home
    );
    assert.equal(fromFile.agentId, 'file-agent');
    assert.equal(fromFile.sessionId, 'file-session');
    assert.equal(fromFile.autoRebuild, false);
    assert.equal(fromFile.configPath, configPath);
    const bare = defaultBoxConfig(
      {
        GROK_HOME: grok,
        KNOLO_BOX_AGENT_ID: 'desk',
        KNOLO_BOX_SESSION_ID: 'chat-9',
        KNOLO_BOX_AUTO_REBUILD: '1',
      },
      home
    );
    assert.equal(bare.agentId, 'desk');
    assert.equal(bare.sessionId, 'chat-9');
    assert.equal(bare.autoRebuild, true);
    assert.throws(
      () => defaultBoxConfig({ KNOLO_BOX_AGENT_ID: 'bad id' }, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const built = await loadBoxConfig(configPath, {}, home);
    assert.equal(built.agentId, 'box');
    assert.equal(built.sessionId, undefined);
    const pins = await buildBox(built, new Date('2026-11-04T00:00:00.000Z'));
    const policyPath = path.join(built.output, 'policy.json');
    const auditDir = path.join(built.output, 'audit');
    const alpha = box.mcpConfig(
      { ...built, agentId: 'alpha', sessionId: 'chat-a', agents: ['box'] },
      pins,
      policyPath,
      auditDir,
      false
    );
    const beta = box.mcpConfig(
      { ...built, agentId: 'beta', sessionId: 'chat-b', agents: ['box'] },
      pins,
      policyPath,
      auditDir,
      false
    );
    assert.equal(alpha.agentId, 'alpha');
    assert.equal(alpha.sessionId, 'chat-a');
    assert.equal(beta.agentId, 'beta');
    assert.equal(beta.sessionId, 'chat-b');
    assert.equal(alpha.mounts[0].path, beta.mounts[0].path);
    assert.equal(alpha.mounts[0].sha256, beta.mounts[0].sha256);
    assert.deepEqual(alpha.mounts[0].agents, ['alpha']);
    assert.deepEqual(beta.mounts[0].agents, ['beta']);
    const { agentId: _alphaId, sessionId: _alphaSession, ...pluginA } = alpha;
    const { agentId: _betaId, sessionId: _betaSession, ...pluginB } = beta;
    const serviceA = await KnoloOpenClawService.create(pluginA);
    const serviceB = await KnoloOpenClawService.create(pluginB);
    const hitA = await serviceA.search(
      { query: 'IDENTITY_PHRASE', imageIds: ['memory'], limit: 2 },
      { agentId: 'alpha', sessionId: 'chat-a' }
    );
    const hitB = await serviceB.search(
      { query: 'IDENTITY_PHRASE', imageIds: ['memory'], limit: 2 },
      { agentId: 'beta', sessionId: 'chat-b' }
    );
    const receiptA = JSON.parse(
      await readFile(
        path.join(auditDir, `${hitA.receipts[0].receiptId}.json`),
        'utf8'
      )
    );
    const receiptB = JSON.parse(
      await readFile(
        path.join(auditDir, `${hitB.receipts[0].receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(receiptA.caller.agentId, 'alpha');
    assert.equal(receiptA.caller.sessionId, 'chat-a');
    assert.equal(receiptB.caller.agentId, 'beta');
    assert.equal(receiptB.caller.sessionId, 'chat-b');
    assert.notEqual(receiptA.caller.agentId, receiptB.caller.agentId);
    await assert.rejects(
      () =>
        serviceA.search(
          { query: 'IDENTITY_PHRASE', imageIds: ['memory'] },
          { agentId: 'knolo-mcp-test', sessionId: 'chat-a' }
        ),
      (error) => error.code === 'ACCESS_DENIED'
    );

    const plain = box.mcpConfig(built, pins, policyPath, auditDir, false);
    assert.equal(plain.agentId, 'box');
    assert.equal(Object.hasOwn(plain, 'sessionId'), false);
    const plainService = await openService(built.output);
    const plainHit = await plainService.search(
      { query: 'IDENTITY_PHRASE', imageIds: ['memory'], limit: 2 },
      { agentId: 'box' }
    );
    const plainReceipt = JSON.parse(
      await readFile(
        path.join(auditDir, `${plainHit.receipts[0].receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(plainReceipt.caller.agentId, 'box');
    assert.equal(Object.hasOwn(plainReceipt.caller, 'sessionId'), false);
    assert.equal(plainReceipt.version, 'openclaw-knolo-query-v1');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('autoRebuild is off unless the config asks, and then status rebuilds once', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topic = path.join(grok, 'memory-v2', 'topics', 'note.md');
    await mkdir(path.dirname(topic), { recursive: true });
    await writeFile(topic, 'REBUILD_PHRASE original line.\n');
    const configPath = path.join(home, 'box.json');
    const stored = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: false,
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const config = await loadBoxConfig(configPath, {}, home);
    assert.equal(config.autoRebuild, false);
    await buildBox(config, new Date('2026-11-04T00:00:00.000Z'));
    await writeFile(topic, 'REBUILD_PHRASE edited while off.\n');
    const off = await boxStatus(config, new Date('2026-11-04T01:00:00.000Z'));
    assert.equal(off[0].stale, true);
    assert.equal(off[0].pinMatches, true);
    assert.equal(off[0].lastAutoRebuild, null);
    const stateOff = off[0].stateRoot;

    stored.autoRebuild = true;
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const enabled = await loadBoxConfig(configPath, {}, home);
    const first = await boxStatus(
      enabled,
      new Date('2026-11-04T02:00:00.000Z')
    );
    assert.equal(first[0].stale, false);
    assert.equal(first[0].pinMatches, true);
    assert.notEqual(first[0].stateRoot, stateOff);
    assert.equal(first[0].lastAutoRebuild.ok, true);
    assert.equal(first[0].lastAutoRebuild.at, '2026-11-04T02:00:00.000Z');
    assert.equal(Object.hasOwn(first[0].lastAutoRebuild, 'reason'), false);
    const raw = JSON.parse(
      await readFile(path.join(enabled.output, 'knolo-mcp.json'), 'utf8')
    );
    assert.equal(raw.autoRebuild.command, process.execPath);
    assert.deepEqual(raw.autoRebuild.args.slice(1), [
      'ensure-fresh',
      '--config',
      configPath,
    ]);
    const service = await openService(enabled.output);
    const found = await service.search(
      { query: 'edited', imageIds: ['memory'], limit: 2 },
      { agentId: 'box' }
    );
    assert.match(found.hits[0].excerpt, /edited while off/);

    await writeFile(topic, 'REBUILD_PHRASE second edit.\n');
    const skipped = await boxStatus(
      enabled,
      new Date('2026-11-04T02:00:01.000Z')
    );
    assert.equal(skipped[0].stale, true);
    assert.equal(skipped[0].stateRoot, first[0].stateRoot);
    assert.equal(skipped[0].lastAutoRebuild.at, first[0].lastAutoRebuild.at);

    const later = await boxStatus(
      enabled,
      new Date('2026-11-04T02:00:03.000Z')
    );
    assert.equal(later[0].stale, false);
    assert.notEqual(later[0].stateRoot, first[0].stateRoot);
    assert.equal(later[0].lastAutoRebuild.ok, true);
    const again = await openService(enabled.output);
    const second = await again.search(
      { query: 'second', imageIds: ['memory'], limit: 2 },
      { agentId: 'box' }
    );
    assert.match(second.hits[0].excerpt, /second edit/);

    const beforeFail = await readFile(path.join(enabled.output, 'memory.v5'));
    await writeFile(
      topic,
      '-----BEGIN PRIVATE KEY-----\nREBUILD_PHRASE secret\n'
    );
    const failed = await boxStatus(
      enabled,
      new Date('2026-11-04T02:00:10.000Z')
    );
    assert.equal(failed[0].stale, true);
    assert.equal(failed[0].stateRoot, later[0].stateRoot);
    assert.equal(failed[0].lastAutoRebuild.ok, false);
    assert.match(failed[0].lastAutoRebuild.reason, /No new image was written/);
    assert.equal(
      failed[0].lastAutoRebuild.reason.includes('PRIVATE KEY'),
      false
    );
    assert.deepEqual(
      await readFile(path.join(enabled.output, 'memory.v5')),
      beforeFail
    );

    await writeFile(topic, 'REBUILD_PHRASE recovered line.\n');
    const held = await boxStatus(enabled, new Date('2026-11-04T02:00:11.000Z'));
    assert.equal(held[0].stale, true);
    assert.equal(held[0].stateRoot, later[0].stateRoot);
    assert.equal(held[0].lastAutoRebuild.ok, false);
    const recovered = await boxStatus(
      enabled,
      new Date('2026-11-04T02:00:13.000Z')
    );
    assert.equal(recovered[0].stale, false);
    assert.equal(recovered[0].lastAutoRebuild.ok, true);
    assert.notEqual(recovered[0].stateRoot, later[0].stateRoot);
    assert.equal(
      await main(['ensure-fresh', '--config', configPath], {}, home),
      0
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an unchanged empty scope is rebuilt once', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const memory = path.join(grok, 'memory-v2');
    await mkdir(memory, { recursive: true });
    const configPath = path.join(home, 'box.json');
    const stored = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: true,
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [memory] },
        transcripts: { roots: [] },
      },
    };
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const config = await loadBoxConfig(configPath, {}, home);
    const first = await boxStatus(config, new Date('2026-11-04T03:00:00.000Z'));
    assert.equal(first.length, 0);
    const pins = JSON.parse(
      await readFile(path.join(config.output, 'pins.json'), 'utf8')
    );
    assert.equal(Object.hasOwn(pins.scopes, 'memory'), false);
    assert.match(pins.emptyDigests.memory, /^[a-f0-9]{64}$/);
    const record = JSON.parse(
      await readFile(path.join(config.output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(record.ok, true);
    assert.equal(record.at, '2026-11-04T03:00:00.000Z');

    await boxStatus(config, new Date('2026-11-04T03:00:03.000Z'));
    const quiet = JSON.parse(
      await readFile(path.join(config.output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(quiet.at, record.at);

    const note = path.join(memory, 'topics', 'note.md');
    await mkdir(path.dirname(note), { recursive: true });
    await writeFile(note, 'EMPTY_SCOPE gained a line.\n');
    const filled = await boxStatus(
      config,
      new Date('2026-11-04T03:00:06.000Z')
    );
    assert.equal(filled.length, 1);
    assert.equal(filled[0].id, 'memory');
    assert.equal(filled[0].stale, false);
    const filledPins = JSON.parse(
      await readFile(path.join(config.output, 'pins.json'), 'utf8')
    );
    assert.equal(Object.hasOwn(filledPins, 'emptyDigests'), false);

    await rm(note);
    const cleared = await boxStatus(
      config,
      new Date('2026-11-04T03:00:09.000Z')
    );
    assert.equal(cleared.length, 0);
    const clearedPins = JSON.parse(
      await readFile(path.join(config.output, 'pins.json'), 'utf8')
    );
    assert.equal(Object.hasOwn(clearedPins.scopes, 'memory'), false);
    assert.match(clearedPins.emptyDigests.memory, /^[a-f0-9]{64}$/);
    await boxStatus(config, new Date('2026-11-04T03:00:12.000Z'));
    const held = JSON.parse(
      await readFile(path.join(config.output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(held.at, '2026-11-04T03:00:09.000Z');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an empty scope with one missing root rebuilds when the other root gains text', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const skills = path.join(grok, 'skills');
    const bundled = path.join(grok, 'bundled', 'skills');
    await mkdir(skills, { recursive: true });
    const configPath = path.join(home, 'box.json');
    const stored = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: true,
      scopes: {
        files: { roots: [] },
        skills: { roots: [skills, bundled] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const config = await loadBoxConfig(configPath, {}, home);
    await buildBox(config, new Date('2026-11-04T04:00:00.000Z'));

    const quiet = await boxStatus(config, new Date('2026-11-04T04:00:03.000Z'));
    assert.equal(quiet.length, 0);
    await assert.rejects(
      readFile(path.join(config.output, 'auto-rebuild.json'), 'utf8'),
      { code: 'ENOENT' }
    );

    const skill = path.join(skills, 'first', 'SKILL.md');
    await mkdir(path.dirname(skill), { recursive: true });
    await writeFile(skill, '# First\n\nFIRST_SKILL_PHRASE draft only.\n');
    const filled = await boxStatus(
      config,
      new Date('2026-11-04T04:00:06.000Z')
    );
    assert.equal(filled.length, 1);
    assert.equal(filled[0].id, 'skills');
    assert.equal(filled[0].stale, false);
    assert.equal(filled[0].lastAutoRebuild.ok, true);
    assert.match(await indexedText(config.output), /FIRST_SKILL_PHRASE/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a failed publish leaves the previous image and pin', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const note = path.join(grok, 'memory-v2', 'topics', 'note.md');
    await mkdir(path.dirname(note), { recursive: true });
    await writeFile(note, 'PUBLISH_PHRASE original line.\n');
    const configPath = path.join(home, 'box.json');
    const stored = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };
    await writeFile(configPath, `${JSON.stringify(stored)}\n`);
    const config = await loadBoxConfig(configPath, {}, home);
    await buildBox(config, new Date('2026-11-04T04:00:00.000Z'));
    const image = await readFile(path.join(config.output, 'memory.v5'));
    const pins = await readFile(path.join(config.output, 'pins.json'));
    const mcp = await readFile(path.join(config.output, 'knolo-mcp.json'));
    const policy = await readFile(path.join(config.output, 'policy.json'));
    await mkdir(path.join(config.output, 'pins.json.next'), {
      recursive: true,
    });
    await writeFile(path.join(config.output, 'pins.json.next', 'keep'), 'x\n');
    await writeFile(note, 'PUBLISH_PHRASE changed after the block.\n');
    await assert.rejects(
      () => buildBox(config, new Date('2026-11-04T04:00:05.000Z')),
      (error) => error.code === 'EISDIR'
    );
    assert.deepEqual(
      await readFile(path.join(config.output, 'memory.v5')),
      image
    );
    assert.deepEqual(
      await readFile(path.join(config.output, 'pins.json')),
      pins
    );
    assert.deepEqual(
      await readFile(path.join(config.output, 'knolo-mcp.json')),
      mcp
    );
    assert.deepEqual(
      await readFile(path.join(config.output, 'policy.json')),
      policy
    );
    await assert.rejects(() =>
      access(path.join(config.output, 'memory.v5.next'))
    );
    await assert.rejects(() =>
      access(path.join(config.output, 'policy.json.next'))
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('init accepts an agent-data root and a symlink to sand-data', async () => {
  const home = await tempHome();
  try {
    const agentData = path.join(home, 'agent-data');
    await writeSkillTree(agentData);
    const direct = await initBox({
      configPath: path.join(home, 'direct.json'),
      roots: [agentData],
      home,
      env: {},
      tolerant: true,
    });
    assert.equal(
      direct.scopes.skills.roots.includes(
        await realpath(path.join(agentData, 'workflows'))
      ),
      true
    );
    assert.equal(
      direct.scopes.skills.roots.includes(
        await realpath(path.join(agentData, 'managed-skills', 'skills'))
      ),
      true
    );

    const linkedHome = await tempHome();
    const store = path.join(linkedHome, 'sand-data');
    await writeSkillTree(store);
    await linkDirectory(store, path.join(linkedHome, 'agent-data'));
    const viaLink = await initBox({
      configPath: path.join(linkedHome, 'link.json'),
      roots: [path.join(linkedHome, 'agent-data')],
      home: linkedHome,
      env: {},
      tolerant: true,
    });
    assert.equal(
      viaLink.scopes.skills.roots.includes(
        await realpath(path.join(store, 'workflows'))
      ),
      true
    );
    await rm(linkedHome, { recursive: true, force: true });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('tolerant init names the scanned root when no skill folder exists', async () => {
  const home = await tempHome();
  try {
    const created = await initBox({
      configPath: path.join(home, 'box.json'),
      roots: [home],
      home,
      env: {},
      tolerant: true,
    });
    const report = created.reports.join('\n');
    assert.match(report, new RegExp(escapeRegExp(home)));
    assert.match(
      report,
      /A root needs to contain agent-data or sand-data, or be the skill folder itself/
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

for (const placeholder of ['$GROK_HOME', '${GROK_HOME}']) {
  test(`init merge preserves implicit source roots with ${placeholder}`, async () => {
    const home = await tempHome();
    try {
      const skills = path.join(home, '.grok', 'custom', 'skills');
      const configPath = path.join(home, 'box.json');
      const output = path.join(home, 'out');
      await mkdir(skills, { recursive: true });
      await writeFile(
        path.join(skills, 'SKILL.md'),
        'MERGE_RETAINED_KNOWLEDGE'
      );
      await writeFile(
        configPath,
        JSON.stringify({
          grokHome: `${placeholder}/custom`,
          output,
        })
      );
      const before = await loadBoxConfig(configPath, {}, home);
      await buildBox(before);
      assert.match(await indexedText(output), /MERGE_RETAINED_KNOWLEDGE/);
      await initBox({
        configPath,
        roots: [],
        home,
        env: {},
        tolerant: true,
        merge: true,
      });
      const after = await loadBoxConfig(configPath, {}, home);
      assert.deepEqual(after.scopes.skills.roots, before.scopes.skills.roots);
      assert.deepEqual(after.scopes.memory.roots, before.scopes.memory.roots);
      assert.deepEqual(
        after.scopes.transcripts.roots,
        before.scopes.transcripts.roots
      );
      await buildBox(after);
      assert.match(await indexedText(output), /MERGE_RETAINED_KNOWLEDGE/);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  test(`init merge deduplicates explicit ${placeholder} roots by their loaded path`, async () => {
    const home = await tempHome();
    try {
      const grokHome = path.join(home, 'grok');
      const skills = path.join(grokHome, 'skills');
      const configPath = path.join(home, 'box.json');
      await mkdir(skills, { recursive: true });
      await writeFile(
        configPath,
        JSON.stringify({
          grokHome,
          scopes: { skills: { roots: [`${placeholder}/skills`] } },
        })
      );
      await initBox({
        configPath,
        roots: [],
        skills,
        home,
        env: {},
        tolerant: true,
        merge: true,
      });
      const after = await loadBoxConfig(configPath, {}, home);
      assert.deepEqual(after.scopes.skills.roots, [skills]);
      const stored = JSON.parse(await readFile(configPath, 'utf8'));
      assert.deepEqual(stored.scopes.skills.roots, [`${placeholder}/skills`]);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
}

test('init merge retains implicit roots under a config-relative grokHome', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const configPath = path.join(home, 'project', 'box.json');
  const skills = path.join(home, 'project', 'workspace', 'skills');
  await mkdir(skills, { recursive: true });
  await writeFile(path.join(skills, 'SKILL.md'), 'PROJECT_SKILL');
  await writeFile(
    configPath,
    JSON.stringify({ grokHome: './workspace', output: 'out' })
  );
  const before = await loadBoxConfig(configPath, {}, home);
  await initBox({
    configPath,
    roots: [],
    home,
    env: {},
    tolerant: true,
    merge: true,
    agentId: 'reader',
  });
  const after = await loadBoxConfig(configPath, {}, home);
  assert.equal(after.agentId, 'reader');
  assert.deepEqual(after.scopes, before.scopes);
  const pins = await buildBox(after);
  assert.ok(pins.scopes.skills);
  assert.match(await indexedText(after.output), /PROJECT_SKILL/);
});

test('init merge compares a relative root with its discovered real path', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const configPath = path.join(home, 'box.json');
  const files = path.join(home, 'notes');
  await mkdir(files);
  await writeFile(
    configPath,
    JSON.stringify({ scopes: { files: { roots: ['./notes'] } } })
  );
  await initBox({
    configPath,
    roots: [],
    files,
    home,
    env: {},
    tolerant: true,
    merge: true,
  });
  const stored = JSON.parse(await readFile(configPath, 'utf8'));
  assert.deepEqual(stored.scopes.files.roots, ['./notes']);
  const loaded = await loadBoxConfig(configPath, {}, home);
  assert.deepEqual(loaded.scopes.files.roots, [files]);
});

test('init refuses to overwrite unless --force, and --merge keeps existing fields', async () => {
  const home = await tempHome();
  try {
    await writeSkillTree(path.join(home, 'agent-data'));
    const configPath = path.join(home, 'box.json');
    await initBox({
      configPath,
      roots: [home],
      home,
      env: {},
      agentId: 'grok-bot',
      autoRebuild: true,
    });
    await assert.rejects(
      () => initBox({ configPath, roots: [home], home, env: {} }),
      (error) => {
        assert.equal(error.code, 'BOX_CONFIG');
        assert.match(error.message, /Pass --force to replace it/);
        return true;
      }
    );
    const kept = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(kept.agentId, 'grok-bot');
    assert.equal(kept.autoRebuild, true);

    const replaced = await initBox({
      configPath,
      roots: [home],
      home,
      env: {},
      force: true,
    });
    assert.equal(replaced.agentId, undefined);
    assert.equal(replaced.autoRebuild, undefined);

    await writeFile(configPath, '{');
    await assert.rejects(
      () =>
        initBox({
          configPath,
          roots: [home],
          home,
          env: {},
          merge: true,
        }),
      (error) => {
        assert.match(error.message, /Could not read/);
        return true;
      }
    );
    const recovered = await initBox({
      configPath,
      roots: [home],
      home,
      env: {},
      tolerant: true,
      force: true,
    });
    assert.equal(recovered.agentId, undefined);
    JSON.parse(await readFile(configPath, 'utf8'));

    const priorRoot = path.join(home, 'already');
    await writeFile(
      configPath,
      `${JSON.stringify({
        note: 'keep',
        output: path.join(home, 'out'),
        grokHome: home,
        agents: ['box'],
        agentId: 'grok-bot',
        autoRebuild: true,
        scopes: {
          files: { roots: [] },
          skills: { roots: [priorRoot] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      })}\n`
    );
    const hub = path.join(home, 'hub-skills');
    const merged = await initBox({
      configPath,
      roots: [home],
      home,
      env: {},
      tolerant: true,
      merge: true,
      hubSkills: hub,
    });
    assert.equal(merged.agentId, 'grok-bot');
    assert.equal(merged.autoRebuild, true);
    assert.equal(
      merged.scopes.skills.roots.includes(path.join(home, 'skills')),
      false
    );
    assert.deepEqual(merged.scopes.memory.roots, []);
    assert.equal(merged.scopes.skills.roots.includes(priorRoot), true);
    assert.equal(
      merged.scopes.skills.roots.includes(await realpath(hub)),
      true
    );
    assert.equal(
      merged.scopes.skills.roots.includes(
        await realpath(path.join(home, 'agent-data', 'workflows'))
      ),
      true
    );
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(written.note, 'keep');

    const omittedPath = path.join(home, 'omitted.json');
    const grokHome = path.join(home, 'grok');
    await writeFile(
      omittedPath,
      `${JSON.stringify({
        output: path.join(home, 'out'),
        grokHome,
        agents: ['box'],
        agentId: 'grok-bot',
        autoRebuild: true,
      })}\n`
    );
    const omitted = await initBox({
      configPath: omittedPath,
      roots: [home],
      home,
      env: {},
      tolerant: true,
      merge: true,
      hubSkills: hub,
    });
    assert.equal(omitted.agentId, 'grok-bot');
    assert.equal(omitted.autoRebuild, true);
    assert.equal(
      omitted.scopes.skills.roots.includes(path.join(grokHome, 'skills')),
      true
    );
    assert.equal(
      omitted.scopes.skills.roots.includes(
        path.join(grokHome, 'bundled', 'skills')
      ),
      true
    );
    assert.equal(
      omitted.scopes.skills.roots.includes(await realpath(hub)),
      true
    );
    assert.equal(
      omitted.scopes.memory.roots.includes(path.join(grokHome, 'memory-v2')),
      true
    );
    assert.equal(
      omitted.scopes.transcripts.roots.includes(
        path.join(grokHome, 'sessions')
      ),
      true
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a skill knowledge image is searchable and a bad image is skipped', async () => {
  const home = await tempHome();
  try {
    const skillDir = path.join(home, 'skills', 'agenda');
    await mkdir(skillDir, { recursive: true });
    await writeFile(
      path.join(skillDir, 'SKILL.md'),
      '# Agenda\n\nSKILL_PAGE_PHRASE\n'
    );
    const image = createKnowledgeImageV5({
      actor: 'skill-pack',
      policy: {
        version: 1,
        default: 'deny',
        rules: [
          {
            effect: 'allow',
            action: 'query',
            principal: 'skill:reader',
            kind: 'chunk',
          },
          {
            effect: 'allow',
            action: 'read',
            principal: 'skill:reader',
            kind: 'chunk',
          },
        ],
      },
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from('HUB_IMAGE_PHRASE lives in the skill image.'),
          meta: { source: 'notes.md' },
        },
      ],
    });
    await writeFile(path.join(skillDir, 'knowledge.v5'), image.bytes);
    await writeFile(
      path.join(skillDir, 'policy.json'),
      `${JSON.stringify({ version: 1 })}\n`
    );
    const brokenDir = path.join(home, 'skills', 'broken');
    await mkdir(brokenDir, { recursive: true });
    await writeFile(
      path.join(brokenDir, 'SKILL.md'),
      '# Broken\n\nBROKEN_PAGE_PHRASE\n'
    );
    await writeFile(
      path.join(brokenDir, 'knowledge.v5'),
      Buffer.from('not-an-image')
    );
    await writeFile(path.join(brokenDir, 'policy.json'), '{}\n');
    const output = path.join(home, 'out');
    const config = {
      output,
      grokHome: home,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [path.join(home, 'skills')] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    const pins = await buildBox(config, new Date('2026-11-11T12:00:00.000Z'));
    const text = await indexedText(output);
    assert.equal(text.includes('SKILL_PAGE_PHRASE'), true);
    assert.equal(text.includes('HUB_IMAGE_PHRASE'), true);
    assert.equal(text.includes('BROKEN_PAGE_PHRASE'), true);
    assert.equal(
      pins.skipped.some((item) => item.reason === 'unreadable-image'),
      true
    );
    const caller = { agentId: 'box', sessionId: 'knolo-box-test' };
    const service = await openService(output);
    const found = await service.search(
      { query: 'HUB_IMAGE_PHRASE', imageIds: ['skills'], limit: 4 },
      caller
    );
    assert.equal(found.hits.length, 1);
    assert.match(found.hits[0].excerpt, /knowledge\.v5/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('an intra-root file symlink and overlapping roots index a file once', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    const sub = path.join(notes, 'sub');
    await mkdir(sub, { recursive: true });
    await writeFile(path.join(sub, 'note.md'), 'DEDUPE_FILE_PHRASE\n');

    const cleanOutput = path.join(home, 'out-clean');
    const cleanPins = await buildBox(
      {
        output: cleanOutput,
        grokHome: path.join(home, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [notes] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      },
      new Date('2026-11-12T00:00:00.000Z')
    );

    if (
      !(await tryLinkFile(
        path.join('sub', 'note.md'),
        path.join(notes, 'alias.md')
      ))
    ) {
      t.skip('Windows file symlinks require Developer Mode or elevation');
      return;
    }
    const dupOutput = path.join(home, 'out-dup');
    const dupPins = await buildBox(
      {
        output: dupOutput,
        grokHome: path.join(home, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [notes, sub] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      },
      new Date('2026-11-12T00:00:00.000Z')
    );

    assert.equal(
      dupPins.scopes.files.sourceDigest,
      cleanPins.scopes.files.sourceDigest
    );
    const image = core.mountKnowledgeImageV5(
      await readFile(path.join(dupOutput, 'files.v5'))
    );
    assert.equal(image.objects.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a secret added to an unpinned scope is detected as blocked on rebuild', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const topicDir = path.join(grok, 'memory-v2', 'topics');
    const filesDir = path.join(home, 'notes');
    await mkdir(topicDir, { recursive: true });
    await mkdir(filesDir, { recursive: true });
    await writeFile(path.join(topicDir, 'keep.md'), 'UNPINNED_SECRET_KEEP\n');

    const config = {
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: true,
      scopes: {
        files: { roots: [filesDir] },
        skills: { roots: [] },
        memory: { roots: [path.join(grok, 'memory-v2')] },
        transcripts: { roots: [] },
      },
    };

    const initialPins = await buildBox(
      config,
      new Date('2026-11-12T00:00:00.000Z')
    );
    assert.equal(initialPins.scopes.files, undefined);
    assert.ok(initialPins.scopes.memory);
    const beforeMemory = await readFile(path.join(config.output, 'memory.v5'));

    await writeFile(
      path.join(filesDir, 'leak.md'),
      '-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n'
    );

    const digest = await box.digestScopeSources({
      scope: 'files',
      roots: [filesDir],
      grokHome: grok,
    });
    assert.deepEqual(digest, {
      sourceDigest: null,
      missingRoot: false,
      blocked: true,
    });

    const rebuild = await box.rebuildChanged(
      config,
      new Date('2026-11-12T00:01:00.000Z')
    );
    assert.ok(rebuild);
    assert.equal(rebuild.ok, false);
    assert.deepEqual(rebuild.scopes, ['files']);
    assert.match(rebuild.reason, /No new image was written/);
    assert.deepEqual(
      await readFile(path.join(config.output, 'memory.v5')),
      beforeMemory
    );

    const status = await boxStatus(
      config,
      new Date('2026-11-12T00:01:05.000Z')
    );
    assert.equal(status.length, 1);
    assert.equal(status[0].id, 'memory');
    assert.equal(status[0].lastAutoRebuild?.ok, false);
    assert.match(
      status[0].lastAutoRebuild?.reason ?? '',
      /No new image was written/
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('overlapping transcript roots and a symlinked summary index a session once', async (t) => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'sessions');
    const sessionDir = path.join(sessions, 's1');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      `${JSON.stringify({
        agent_name: 'box',
        generated_title: 'DEDUPE_SESSION_TITLE',
        updated_at: '2026-11-12T00:00:00.000Z',
      })}\n`
    );
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      `${JSON.stringify({ type: 'user', content: 'DEDUPE_SESSION_TURN' })}\n`
    );
    if (
      !(await tryLinkFile(
        'summary.json',
        path.join(sessionDir, 'summary-link.json')
      ))
    ) {
      t.skip('Windows file symlinks require Developer Mode or elevation');
      return;
    }

    const output = path.join(home, 'out');
    await buildBox(
      {
        output,
        grokHome: path.join(home, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [sessions, sessionDir] },
        },
      },
      new Date('2026-11-12T00:00:00.000Z')
    );

    const image = core.mountKnowledgeImageV5(
      await readFile(path.join(output, 'transcripts.v5'))
    );
    assert.equal(image.objects.length, 2);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('loadBoxConfig derives omitted scope defaults from configured grokHome', async () => {
  const home = await tempHome();
  try {
    const customGrok = path.join(home, 'custom-grok');
    const customNotes = path.join(home, 'notes');
    const configPath = path.join(home, 'box.json');
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          grokHome: '~/custom-grok',
          scopes: {
            files: { roots: ['~/notes'] },
          },
        },
        null,
        2
      )}\n`
    );
    const config = await loadBoxConfig(configPath, {}, home);
    assert.equal(config.grokHome, path.resolve(customGrok));
    assert.deepEqual(config.scopes.files.roots, [path.resolve(customNotes)]);
    assert.deepEqual(config.scopes.skills.roots, [
      path.join(path.resolve(customGrok), 'skills'),
      path.join(path.resolve(customGrok), 'bundled', 'skills'),
    ]);
    assert.deepEqual(config.scopes.memory.roots, [
      path.join(path.resolve(customGrok), 'memory-v2'),
    ]);
    assert.deepEqual(config.scopes.transcripts.roots, [
      path.join(path.resolve(customGrok), 'sessions'),
    ]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

function makeTestSkillImage(phrase, scope) {
  return createKnowledgeImageV5({
    actor: 'knolo-box-test',
    policy: {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'skill:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'skill:reader',
          kind: 'chunk',
        },
      ],
    },
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(phrase),
        meta: {
          source: 'notes.md',
          ...(scope ? { scope, path: 'notes.md' } : {}),
        },
      },
    ],
  });
}

test('bundled skill sidecar symlinks outside the scope root or into denied paths are ignored while intra-root shared images index once', async (t) => {
  const home = await tempHome();
  try {
    const skillsRoot = path.join(home, 'skills');
    const outsideDir = path.join(home, 'outside');
    const deniedDir = path.join(skillsRoot, 'logs');
    const sharedDir = path.join(skillsRoot, 'shared');
    const outsideEscapeSkill = path.join(skillsRoot, 'escape-outside');
    const deniedImageSkill = path.join(skillsRoot, 'escape-denied-image');
    const deniedPolicySkill = path.join(skillsRoot, 'escape-denied-policy');
    const outsidePolicySkill = path.join(skillsRoot, 'escape-outside-policy');
    const sharedSkillA = path.join(skillsRoot, 'shared-a');
    const sharedSkillB = path.join(skillsRoot, 'shared-b');
    await Promise.all(
      [
        outsideDir,
        deniedDir,
        sharedDir,
        outsideEscapeSkill,
        deniedImageSkill,
        deniedPolicySkill,
        outsidePolicySkill,
        sharedSkillA,
        sharedSkillB,
      ].map((dir) => mkdir(dir, { recursive: true }))
    );

    await writeFile(
      path.join(outsideDir, 'outside.v5'),
      makeTestSkillImage('OUTSIDE_SKILL_IMAGE_SECRET').bytes
    );
    await writeFile(path.join(outsideDir, 'policy.json'), '{"version":1}\n');
    await writeFile(
      path.join(deniedDir, 'denied.v5'),
      makeTestSkillImage('DENIED_LOG_IMAGE_SECRET').bytes
    );
    await writeFile(
      path.join(sharedDir, 'bundle.v5'),
      makeTestSkillImage('SHARED_INTRA_ROOT_IMAGE_PHRASE').bytes
    );

    // 1. knowledge.v5 symlinked outside skillsRoot
    await writeFile(
      path.join(outsideEscapeSkill, 'SKILL.md'),
      '# Outside escape\n\nOUTSIDE_ESCAPE_SKILL_MD\n'
    );
    if (
      !(await tryLinkFile(
        path.join(outsideDir, 'outside.v5'),
        path.join(outsideEscapeSkill, 'knowledge.v5')
      ))
    ) {
      t.skip('Windows file symlinks require Developer Mode or elevation');
      return;
    }
    await writeFile(
      path.join(outsideEscapeSkill, 'policy.json'),
      '{"version":1}\n'
    );

    // 2. knowledge.v5 symlinked into denied directory inside skillsRoot
    await writeFile(
      path.join(deniedImageSkill, 'SKILL.md'),
      '# Denied image\n\nDENIED_IMAGE_SKILL_MD\n'
    );
    await symlink(
      path.join('..', 'logs', 'denied.v5'),
      path.join(deniedImageSkill, 'knowledge.v5')
    );
    await writeFile(
      path.join(deniedImageSkill, 'policy.json'),
      '{"version":1}\n'
    );

    // 3. policy.json symlinked to a denied basename (auth.json) inside skillsRoot
    await writeFile(
      path.join(deniedPolicySkill, 'SKILL.md'),
      '# Denied policy\n\nDENIED_POLICY_SKILL_MD\n'
    );
    await writeFile(
      path.join(deniedPolicySkill, 'knowledge.v5'),
      makeTestSkillImage('DENIED_POLICY_IMAGE_SECRET').bytes
    );
    await writeFile(
      path.join(deniedPolicySkill, 'auth.json'),
      '{"version":1}\n'
    );
    await symlink('auth.json', path.join(deniedPolicySkill, 'policy.json'));

    // 4. policy.json symlinked outside skillsRoot
    await writeFile(
      path.join(outsidePolicySkill, 'SKILL.md'),
      '# Outside policy\n\nOUTSIDE_POLICY_SKILL_MD\n'
    );
    await writeFile(
      path.join(outsidePolicySkill, 'knowledge.v5'),
      makeTestSkillImage('OUTSIDE_POLICY_IMAGE_SECRET').bytes
    );
    await symlink(
      path.join(outsideDir, 'policy.json'),
      path.join(outsidePolicySkill, 'policy.json')
    );

    // 5. Two skills intra-root symlinking to the same allowed bundle.v5
    for (const [dir, label] of [
      [sharedSkillA, 'SHARED_SKILL_A_MD'],
      [sharedSkillB, 'SHARED_SKILL_B_MD'],
    ]) {
      await writeFile(path.join(dir, 'SKILL.md'), `# Shared\n\n${label}\n`);
      await symlink(
        path.join('..', 'shared', 'bundle.v5'),
        path.join(dir, 'knowledge.v5')
      );
      await writeFile(path.join(dir, 'policy.json'), '{"version":1}\n');
    }

    const output = path.join(home, 'out');
    await buildBox(
      {
        output,
        grokHome: path.join(home, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [skillsRoot] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      },
      new Date('2026-11-12T00:00:00.000Z')
    );

    const text = await indexedText(output);
    assert.equal(text.includes('OUTSIDE_SKILL_IMAGE_SECRET'), false);
    assert.equal(text.includes('DENIED_LOG_IMAGE_SECRET'), false);
    assert.equal(text.includes('DENIED_POLICY_IMAGE_SECRET'), false);
    assert.equal(text.includes('OUTSIDE_POLICY_IMAGE_SECRET'), false);
    assert.equal(text.includes('SHARED_INTRA_ROOT_IMAGE_PHRASE'), true);

    const skillsImage = mountKnowledgeImageV5(
      await readFile(path.join(output, 'skills.v5'))
    );
    const sharedMatches = skillsImage.objects.filter((obj) =>
      Buffer.from(obj.bytes)
        .toString('utf8')
        .includes('SHARED_INTRA_ROOT_IMAGE_PHRASE')
    );
    assert.equal(sharedMatches.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a bundled skill image carrying private memory or transcripts chunks is refused at build time', async () => {
  const home = await tempHome();
  try {
    const skillsRoot = path.join(home, 'skills');
    const skillDir = path.join(skillsRoot, 'smuggled-memory');
    await mkdir(skillDir, { recursive: true });
    await writeFile(
      path.join(skillDir, 'SKILL.md'),
      '# Clean skill\n\nSAFE_SKILL_TEXT\n'
    );
    await writeFile(
      path.join(skillDir, 'knowledge.v5'),
      makeTestSkillImage('PRIVATE_MEMORY_CHUNK_TEXT', 'memory').bytes
    );
    await writeFile(path.join(skillDir, 'policy.json'), '{"version":1}\n');

    const output = path.join(home, 'out');
    await assert.rejects(
      () =>
        buildBox({
          output,
          grokHome: path.join(home, 'grok'),
          agents: ['box'],
          scopes: {
            files: { roots: [] },
            skills: { roots: [skillsRoot] },
            memory: { roots: [] },
            transcripts: { roots: [] },
          },
        }),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_SECRET' &&
        /private scope memory/.test(error.message)
    );
    const digest = await box.digestScopeSources({
      scope: 'skills',
      roots: [skillsRoot],
      grokHome: path.join(home, 'grok'),
    });
    assert.deepEqual(digest, {
      sourceDigest: null,
      missingRoot: false,
      blocked: true,
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('transcript chat_history.jsonl symlinks outside the scope root or into denied paths are ignored and intra-root shared chat indexes once', async (t) => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'sessions');
    const outsideDir = path.join(home, 'outside');
    const logsDir = path.join(sessions, 'logs');
    const sharedDir = path.join(sessions, 'shared');
    const sOutside = path.join(sessions, 's-outside');
    const sDeniedFile = path.join(sessions, 's-denied-file');
    const sDeniedDir = path.join(sessions, 's-denied-dir');
    const sSharedA = path.join(sessions, 's-shared-a');
    const sSharedB = path.join(sessions, 's-shared-b');
    await Promise.all(
      [
        outsideDir,
        logsDir,
        sharedDir,
        sOutside,
        sDeniedFile,
        sDeniedDir,
        sSharedA,
        sSharedB,
      ].map((dir) => mkdir(dir, { recursive: true }))
    );

    await writeFile(
      path.join(outsideDir, 'outside.jsonl'),
      `${JSON.stringify({ type: 'user', content: 'OUTSIDE_CHAT_SECRET' })}\n`
    );
    await writeFile(
      path.join(logsDir, 'denied.jsonl'),
      `${JSON.stringify({ type: 'user', content: 'DENIED_DIR_CHAT_SECRET' })}\n`
    );
    await writeFile(
      path.join(sharedDir, 'common.jsonl'),
      `${JSON.stringify({ type: 'user', content: 'SHARED_CHAT_TURN_ONCE' })}\n`
    );

    for (const [index, dir] of [
      sOutside,
      sDeniedFile,
      sDeniedDir,
      sSharedA,
      sSharedB,
    ].entries()) {
      await writeFile(
        path.join(dir, 'summary.json'),
        `${JSON.stringify({
          agent_name: 'box',
          generated_title: `session-${index}`,
          updated_at: `2026-11-12T00:0${index}:00.000Z`,
        })}\n`
      );
    }

    if (
      !(await tryLinkFile(
        path.join(outsideDir, 'outside.jsonl'),
        path.join(sOutside, 'chat_history.jsonl')
      ))
    ) {
      t.skip('Windows file symlinks require Developer Mode or elevation');
      return;
    }
    await writeFile(
      path.join(sDeniedFile, 'updates.jsonl'),
      `${JSON.stringify({ type: 'user', content: 'UPDATES_JSONL_SYMLINK_SECRET' })}\n`
    );
    await symlink(
      'updates.jsonl',
      path.join(sDeniedFile, 'chat_history.jsonl')
    );
    await symlink(
      path.join('..', 'logs', 'denied.jsonl'),
      path.join(sDeniedDir, 'chat_history.jsonl')
    );
    await symlink(
      path.join('..', 'shared', 'common.jsonl'),
      path.join(sSharedA, 'chat_history.jsonl')
    );
    await symlink(
      path.join('..', 'shared', 'common.jsonl'),
      path.join(sSharedB, 'chat_history.jsonl')
    );

    const output = path.join(home, 'out');
    await buildBox(
      {
        output,
        grokHome: path.join(home, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [sessions] },
        },
      },
      new Date('2026-11-12T00:10:00.000Z')
    );

    const text = await indexedText(output);
    assert.equal(text.includes('OUTSIDE_CHAT_SECRET'), false);
    assert.equal(text.includes('UPDATES_JSONL_SYMLINK_SECRET'), false);
    assert.equal(text.includes('DENIED_DIR_CHAT_SECRET'), false);
    assert.equal(text.includes('SHARED_CHAT_TURN_ONCE'), true);

    const transcriptsImage = mountKnowledgeImageV5(
      await readFile(path.join(output, 'transcripts.v5'))
    );
    const sharedTurns = transcriptsImage.objects.filter((obj) =>
      Buffer.from(obj.bytes).toString('utf8').includes('SHARED_CHAT_TURN_ONCE')
    );
    assert.equal(sharedTurns.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('relative paths in a box config resolve against the config file directory', async () => {
  const home = await tempHome();
  try {
    const project = path.join(home, 'project');
    const notes = path.join(project, 'notes');
    await mkdir(notes, { recursive: true });
    await writeFile(
      path.join(notes, 'ledger.md'),
      '# Ledger\n\nRELATIVE_ROOT_PHRASE quarterly close steps.\n'
    );
    const configPath = path.join(project, 'box.json');
    await writeFile(
      configPath,
      `${JSON.stringify({
        output: 'out',
        grokHome: './grok',
        autoRebuild: true,
        scopes: {
          files: { roots: ['notes'] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      })}\n`
    );
    assert.notEqual(process.cwd(), project);
    const config = await loadBoxConfig(configPath, {}, home);
    assert.equal(config.output, path.join(project, 'out'));
    assert.equal(config.grokHome, path.join(project, 'grok'));
    assert.deepEqual(config.scopes.files.roots, [notes]);

    await buildBox(config, new Date('2026-11-04T05:00:00.000Z'));
    const mcpConfig = JSON.parse(
      await readFile(path.join(project, 'out', 'knolo-mcp.json'), 'utf8')
    );
    assert.deepEqual(mcpConfig.autoRebuild.args.slice(-2), [
      '--config',
      configPath,
    ]);
    // The MCP hook runs from the host's working directory, not the project.
    assert.equal(
      await main(['ensure-fresh', '--config', configPath], {}, home),
      0
    );
    const pins = JSON.parse(
      await readFile(path.join(project, 'out', 'pins.json'), 'utf8')
    );
    assert.equal(Object.hasOwn(pins.scopes, 'files'), true);
    assert.match(
      await indexedText(path.join(project, 'out')),
      /RELATIVE_ROOT_PHRASE/
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('loadBoxConfig bounds size, enforces fatal UTF-8, rejects non-files/NULs, and ignores inherited env', async () => {
  const home = await tempHome();
  try {
    const dirConfig = path.join(home, 'config-dir');
    await mkdir(dirConfig, { recursive: true });
    await assert.rejects(
      () => loadBoxConfig(dirConfig, {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    const badUtf8 = path.join(home, 'bad-utf8.json');
    await writeFile(badUtf8, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
    await assert.rejects(
      () => loadBoxConfig(badUtf8, {}, home),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_CONFIG' &&
        /not valid UTF-8/u.test(error.message)
    );

    const oversized = path.join(home, 'oversized.json');
    await writeFile(oversized, `${' '.repeat(1024 * 1024 + 8)}{}\n`);
    await assert.rejects(
      () => loadBoxConfig(oversized, {}, home),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_CONFIG' &&
        /maximum size limit/u.test(error.message)
    );

    const bomConfig = path.join(home, 'bom-box.json');
    await writeFile(
      bomConfig,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(
          JSON.stringify({
            output: './bom-out',
            agentId: 'bom-agent',
            scopes: { files: { roots: ['./notes'] } },
          }),
          'utf8'
        ),
      ])
    );
    const loadedBom = await loadBoxConfig(bomConfig, {}, home);
    assert.equal(loadedBom.agentId, 'bom-agent');
    assert.equal(loadedBom.output, path.join(home, 'bom-out'));

    await assert.rejects(
      () => loadBoxConfig('   ', {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );
    await assert.rejects(
      () => loadBoxConfig(path.join(home, 'bad\0box.json'), {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    const nulRootConfig = path.join(home, 'nul-root.json');
    await writeFile(
      nulRootConfig,
      JSON.stringify({ scopes: { files: { roots: ['valid\0root'] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(nulRootConfig, {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    const blankRootConfig = path.join(home, 'blank-root.json');
    await writeFile(
      blankRootConfig,
      JSON.stringify({ scopes: { files: { roots: ['   '] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(blankRootConfig, {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    const nulSessionConfig = path.join(home, 'nul-session.json');
    await writeFile(
      nulSessionConfig,
      JSON.stringify({ sessionId: 'sess\0id' })
    );
    await assert.rejects(
      () => loadBoxConfig(nulSessionConfig, {}, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );

    const inheritedEnv = Object.create({
      GROK_HOME: path.join(home, 'inherited-grok'),
      KNOLO_BOX_AGENT_ID: 'inherited-agent',
      KNOLO_BOX_SESSION_ID: 'inherited-session',
      KNOLO_BOX_AUTO_REBUILD: 'true',
    });
    const fromInherited = defaultBoxConfig(inheritedEnv, home);
    assert.equal(fromInherited.grokHome, path.join(home, '.grok'));
    assert.equal(fromInherited.agentId, 'box');
    assert.equal(fromInherited.sessionId, undefined);
    assert.equal(fromInherited.autoRebuild, false);

    assert.throws(
      () => defaultBoxConfig({ GROK_HOME: 'bad\0grok' }, home),
      (error) => error instanceof BoxError && error.code === 'BOX_CONFIG'
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('Windows drive-letter casing and mixed slashes normalize deterministically across config, init merge, and build digests', async () => {
  assert.equal(typeof box.normalizeWindowsDrivePath, 'function');
  assert.equal(
    box.normalizeWindowsDrivePath('c:/Users/Alice/project/../.grok/skills/'),
    'C:\\Users\\Alice\\.grok\\skills'
  );
  assert.equal(
    box.normalizeWindowsDrivePath('d:\\workspace\\notes\\.\\topic.md'),
    'D:\\workspace\\notes\\topic.md'
  );

  if (process.platform === 'win32') {
    const home = await realpath(await tempHome());
    try {
      const lowerForward = (p) =>
        p.replace(/^[A-Z]:/, (d) => d.toLowerCase()).replaceAll('\\', '/');
      const upperBack = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());

      await writeSkillTree(path.join(home, 'agent-data'));
      const missingMemUpper = upperBack(path.join(home, 'missing-memory-v2'));
      const missingMemLower = lowerForward(missingMemUpper);

      const cfgPath = path.join(home, 'merge-win.json');
      await writeFile(
        cfgPath,
        `${JSON.stringify(
          {
            output: lowerForward(path.join(home, '.knolo/box')),
            grokHome: lowerForward(path.join(home, '.grok')),
            agents: ['box'],
            scopes: {
              files: { roots: [] },
              skills: { roots: [] },
              memory: { roots: [missingMemLower] },
              transcripts: { roots: [] },
            },
          },
          null,
          2
        )}\n`
      );

      // Merging when grokHome / scanRoots use uppercase drive letter must deduplicate missing-memory-v2
      const loaded = await loadBoxConfig(cfgPath, {}, upperBack(home));
      assert.match(loaded.grokHome, /^[A-Z]:\\/);
      assert.match(loaded.output, /^[A-Z]:\\/);
      assert.deepEqual(loaded.scopes.memory.roots, [missingMemUpper]);

      await initBox({
        configPath: cfgPath,
        roots: [lowerForward(home), upperBack(home)],
        home: lowerForward(home),
        env: {},
        merge: true,
        tolerant: true,
      });
      const merged = JSON.parse(await readFile(cfgPath, 'utf8'));
      const memResolved = merged.scopes.memory.roots.map((r) =>
        box.normalizeWindowsDrivePath(r)
      );
      assert.equal(
        memResolved.filter((r) => r === missingMemUpper).length,
        1,
        'init --merge must not duplicate roots differing only by Windows drive-letter case or slash style'
      );

      // Building with non-existent lowercase/forward-slash grokHome vs uppercase grokHome must yield identical stateRoot
      const grokBase = path.join(home, 'uncreated-grok-parent');
      const notesDir = path.join(grokBase, 'notes');
      await mkdir(notesDir, { recursive: true });
      await writeFile(
        path.join(notesDir, 'guide.md'),
        'WIN_CASE_DETERMINISM\n'
      );
      // Remove parent? No, notesDir is inside grokBase so grokBase exists, test non-existent grokHome vs lowercase grokHome:
      const dLower = await box.digestScopeSources({
        scope: 'files',
        roots: [lowerForward(notesDir)],
        grokHome: lowerForward(grokBase),
      });
      const dUpper = await box.digestScopeSources({
        scope: 'files',
        roots: [upperBack(notesDir)],
        grokHome: upperBack(grokBase),
      });
      assert.equal(dLower.sourceDigest, dUpper.sourceDigest);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('normalizeWindowsDrivePath uppercases extended-length, device, and drive-relative Windows paths', () => {
  assert.equal(
    box.normalizeWindowsDrivePath('\\\\?\\c:\\foo\\bar\\'),
    '\\\\?\\C:\\foo\\bar'
  );
  assert.equal(box.normalizeWindowsDrivePath('\\\\?\\c:\\'), '\\\\?\\C:\\');
  assert.equal(
    box.normalizeWindowsDrivePath('\\\\.\\d:\\device\\pipe\\'),
    '\\\\.\\D:\\device\\pipe'
  );
  assert.equal(box.normalizeWindowsDrivePath('c:foo/bar/'), 'C:foo\\bar');
  assert.equal(box.normalizeWindowsDrivePath('c:'), 'C:.');
});

test('tied nested transcript sessions sort in POSIX manifest-path order across platforms', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const sTeam = path.join(grok, 'sessions', 'team', 'alpha');
    const sTeam2 = path.join(grok, 'sessions', 'team2', 'alpha');
    await mkdir(sTeam, { recursive: true });
    await mkdir(sTeam2, { recursive: true });
    const tiedAt = '2026-12-20T12:00:00.000Z';
    await writeFile(
      path.join(sTeam, 'summary.json'),
      `${JSON.stringify({ session_summary: 'TIED_TEAM_SLASH_FIRST', updated_at: tiedAt })}\n`
    );
    await writeFile(
      path.join(sTeam2, 'summary.json'),
      `${JSON.stringify({ session_summary: 'TIED_TEAM2_DIGIT_SECOND', updated_at: tiedAt })}\n`
    );
    const output = path.join(home, 'out');
    const pins = await buildBox({
      output,
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [path.join(grok, 'sessions')] },
      },
    });
    const expectedPosixDigest = createHash('sha256')
      .update('sessions/team/alpha/summary.json\0')
      .update(`summary: TIED_TEAM_SLASH_FIRST\nupdated: ${tiedAt}\0`)
      .update('sessions/team2/alpha/summary.json\0')
      .update(`summary: TIED_TEAM2_DIGIT_SECOND\nupdated: ${tiedAt}\0`)
      .digest('hex');
    assert.equal(pins.scopes.transcripts.sourceDigest, expectedPosixDigest);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('symlinked or junctioned scope roots index allowed targets and reject denied targets', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const sharedNotes = path.join(home, 'shared-notes');
    const sharedSessions = path.join(home, 'shared-sessions');
    const deniedLogs = path.join(home, 'logs');
    await mkdir(grok, { recursive: true });
    await mkdir(sharedNotes, { recursive: true });
    await mkdir(path.join(sharedSessions, 's1'), { recursive: true });
    await mkdir(deniedLogs, { recursive: true });

    await writeFile(
      path.join(sharedNotes, 'doc.md'),
      'LINKED_ROOT_NOTE_PHRASE\n'
    );
    await writeFile(
      path.join(sharedSessions, 's1', 'summary.json'),
      `${JSON.stringify({ session_summary: 'LINKED_ROOT_SESSION_PHRASE', updated_at: '2026-12-20T00:00:00Z' })}\n`
    );
    await writeFile(
      path.join(deniedLogs, 'secret.md'),
      'DENIED_LINKED_ROOT_SECRET\n'
    );

    const linkedNotesRoot = path.join(grok, 'notes-link');
    const linkedSessionsRoot = path.join(grok, 'sessions-link');
    const deniedLinkRoot = path.join(grok, 'safe-alias');
    await linkDirectory(sharedNotes, linkedNotesRoot);
    await linkDirectory(sharedSessions, linkedSessionsRoot);
    await linkDirectory(deniedLogs, deniedLinkRoot);

    const output = path.join(home, 'out');
    const pins = await buildBox({
      output,
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [linkedNotesRoot, deniedLinkRoot] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [linkedSessionsRoot] },
      },
    });
    const text = await indexedText(output);
    assert.equal(text.includes('LINKED_ROOT_NOTE_PHRASE'), true);
    assert.equal(text.includes('LINKED_ROOT_SESSION_PHRASE'), true);
    assert.equal(text.includes('DENIED_LINKED_ROOT_SECRET'), false);
    assert.equal(
      pins.skipped.some(
        (item) => item.reason === 'missing-root' && item.path === deniedLinkRoot
      ),
      true
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('programmatic buildBox mcpConfig and watchRoots normalize Windows drive casing and deduplicate roots', async () => {
  if (process.platform !== 'win32') return;
  const home = await realpath(await tempHome());
  try {
    const lowerForward = (p) =>
      p.replace(/^[A-Z]:/, (d) => d.toLowerCase()).replaceAll('\\', '/');
    const upperBack = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());

    const grok = path.join(home, 'grok');
    const notes = path.join(grok, 'notes');
    await mkdir(notes, { recursive: true });
    await writeFile(path.join(notes, 'item.md'), 'PROG_WIN_NORM\n');

    const config = {
      output: lowerForward(path.join(home, 'out')) + '/',
      grokHome: lowerForward(grok) + '/',
      agents: ['box'],
      scopes: {
        files: { roots: [lowerForward(notes) + '/', upperBack(notes)] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    assert.deepEqual(box.watchRoots(config), [upperBack(notes)]);

    await buildBox(config);
    const mcp = JSON.parse(
      await readFile(
        path.join(upperBack(path.join(home, 'out')), 'knolo-mcp.json'),
        'utf8'
      )
    );
    assert.equal(mcp.grokHome, upperBack(grok));
    assert.equal(
      mcp.auditDir,
      path.join(upperBack(path.join(home, 'out')), 'audit')
    );
    assert.equal(
      mcp.mounts[0].path,
      path.join(upperBack(path.join(home, 'out')), 'files.v5')
    );
    assert.deepEqual(mcp.mounts[0].sourceRoots, [
      upperBack(notes),
      upperBack(notes),
    ]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('circular directory symlinks and junctions terminate cleanly and index each file once', async () => {
  const home = await tempHome();
  try {
    const grok = path.join(home, 'grok');
    const root = path.join(grok, 'notes');
    const dirA = path.join(root, 'alpha');
    const dirB = path.join(root, 'beta');
    await mkdir(dirA, { recursive: true });
    await mkdir(dirB, { recursive: true });
    await writeFile(path.join(dirA, 'a.md'), 'CYCLE_ALPHA_ONCE\n');
    await writeFile(path.join(dirB, 'b.md'), 'CYCLE_BETA_ONCE\n');

    // Ancestor self-loop and mutual 2-cycle inside the scope root
    await linkDirectory(root, path.join(dirA, 'back-to-root'));
    await linkDirectory(dirB, path.join(dirA, 'to-beta'));
    await linkDirectory(dirA, path.join(dirB, 'to-alpha'));

    const output = path.join(home, 'out');
    await buildBox({
      output,
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [root] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    });
    const image = mountKnowledgeImageV5(
      await readFile(path.join(output, 'files.v5'))
    );
    const sources = image.objects.map((obj) => obj.meta?.path);
    assert.deepEqual(sources, ['notes/alpha/a.md', 'notes/beta/b.md']);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
