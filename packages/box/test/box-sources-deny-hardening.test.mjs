import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { BoxError, buildBox, digestScopeSources } =
  await import('../dist/index.js');
const { isDeniedInitPath, isDeniedPath, isDeniedScopeRoot, isInsideRoot } =
  await import('../dist/deny.js');
const {
  isUnreadableSource,
  readBoundedFile,
  resolveAllowedSidecar,
  selectNewestSessions,
} = await import('../dist/sources.js');
const { createKnowledgeImageV5, mountKnowledgeImageV5 } =
  await import('@knolo/core');

const FILE_CAP = 256 * 1024;
const DIR_SYMLINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

async function tempHome() {
  return mkdtemp(path.join(os.tmpdir(), 'knolo-box-hardening-'));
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

function makeSkillImage(phrase, meta = {}) {
  return createKnowledgeImageV5({
    actor: 'knolo-box-hardening-test',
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
          ...meta,
        },
      },
    ],
  });
}

function baseConfig(home, overrides = {}) {
  return {
    output: path.join(home, 'out'),
    grokHome: path.join(home, 'grok'),
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
      ...overrides,
    },
  };
}

test('isDeniedPath and isDeniedInitPath block NTFS ADS, trailing dots/spaces, and NUL bytes', () => {
  const bypassed = [
    '.env::$DATA',
    'notes/.env ',
    'notes/system_prompt.txt::$DATA',
    'notes/system_prompt.txt.',
    'notes/system_prompt.txt ',
    'notes/memory.md::$DATA',
    'notes/memory.md.',
    'notes/auth.json:backup',
    'notes/id_rsa:$DATA',
    'notes/id_rsa.',
    'notes/secret.pem::$DATA',
    'notes/secret.pem.',
    'notes/private.key ',
    'notes/state.sqlite::$DATA',
    'notes/credentials./ok.md',
    'notes/.ssh. /ok.md',
    'notes/credentials::$INDEX_ALLOCATION/ok.md',
    'C:.env',
    'C:system_prompt.txt::$DATA',
    'notes/ok.md\0.txt',
  ];
  for (const candidate of bypassed) {
    assert.equal(isDeniedPath(candidate), true, `isDeniedPath(${candidate})`);
    assert.equal(
      isDeniedInitPath(candidate),
      true,
      `isDeniedInitPath(${candidate})`
    );
  }
  assert.equal(isDeniedPath('C:\\Users\\alice\\notes\\guide.md'), false);
  assert.equal(isDeniedPath('/home/alice/notes/guide.md'), false);
});

test('isInsideRoot fails closed on empty inputs and NUL-byte smuggling', () => {
  const safeRoot = path.resolve(os.tmpdir(), 'knolo-safe-root');
  assert.equal(isInsideRoot('', ''), false);
  assert.equal(isInsideRoot(process.cwd(), ''), false);
  assert.equal(isInsideRoot('', safeRoot), false);
  assert.equal(isInsideRoot(safeRoot, `${safeRoot}\0/../outside`), false);
  assert.equal(isInsideRoot(`${safeRoot}\0`, safeRoot), false);

  assert.equal(isInsideRoot(safeRoot, safeRoot), true);
  assert.equal(
    isInsideRoot(safeRoot, path.join(safeRoot, 'sub', 'a.md')),
    true
  );
  assert.equal(
    isInsideRoot(safeRoot, path.join(path.dirname(safeRoot), 'other.md')),
    false
  );
});

test('buildBox denies secrets directories, connector-secret, and cookie-seed files under indexed roots', async () => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    const secretsDir = path.join(notes, 'secrets');
    await mkdir(secretsDir, { recursive: true });
    await writeFile(path.join(notes, 'guide.md'), 'SAFE_GUIDE_PHRASE\n');
    await writeFile(
      path.join(secretsDir, 'prod.md'),
      'SECRETS_DIR_LEAK_MARKER\n'
    );
    await writeFile(
      path.join(notes, 'connector-secret.txt'),
      'CONNECTOR_SECRET_LEAK_MARKER\n'
    );
    await writeFile(
      path.join(notes, 'cookie-seed.txt'),
      'COOKIE_SEED_HYPHEN_LEAK\n'
    );
    await writeFile(
      path.join(notes, 'cookie_seed_backup.md'),
      'COOKIE_SEED_UNDERSCORE_LEAK\n'
    );

    const config = baseConfig(home, { files: { roots: [notes] } });
    await buildBox(config, new Date('2026-12-01T00:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('SAFE_GUIDE_PHRASE'), true);
    assert.equal(text.includes('SECRETS_DIR_LEAK_MARKER'), false);
    assert.equal(text.includes('CONNECTOR_SECRET_LEAK_MARKER'), false);
    assert.equal(text.includes('COOKIE_SEED_HYPHEN_LEAK'), false);
    assert.equal(text.includes('COOKIE_SEED_UNDERSCORE_LEAK'), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox refuses directly configured denied roots and symlinked-ancestor escapes while allowing .knolo/skills', async () => {
  const home = await tempHome();
  try {
    const sshDir = path.join(home, '.ssh');
    const credsDir = path.join(home, 'credentials');
    const knoloBoxDir = path.join(home, '.knolo', 'box');
    const knoloSkillsDir = path.join(home, '.knolo', 'skills');
    const hubSkillDir = path.join(knoloSkillsDir, 'hub-helper');
    const secretsSub = path.join(home, 'secrets', 'sub');
    const workspace = path.join(home, 'workspace');
    const safeNotes = path.join(home, 'notes');

    await Promise.all(
      [
        sshDir,
        credsDir,
        knoloBoxDir,
        hubSkillDir,
        secretsSub,
        workspace,
        safeNotes,
      ].map((dir) => mkdir(dir, { recursive: true }))
    );

    await writeFile(path.join(sshDir, 'recovery.md'), 'DIRECT_SSH_ROOT_LEAK\n');
    await writeFile(
      path.join(credsDir, 'vault.txt'),
      'DIRECT_CREDENTIALS_ROOT_LEAK\n'
    );
    await writeFile(
      path.join(knoloBoxDir, 'internal.md'),
      'DIRECT_KNOLO_BOX_ROOT_LEAK\n'
    );
    await writeFile(
      path.join(secretsSub, 'nested.md'),
      'SYMLINK_ANCESTOR_SECRETS_LEAK\n'
    );
    await writeFile(
      path.join(hubSkillDir, 'SKILL.md'),
      '# Hub skill\n\nALLOWED_HUB_SKILL_PHRASE\n'
    );
    await writeFile(
      path.join(safeNotes, 'ok.md'),
      'ALLOWED_SAFE_NOTES_PHRASE\n'
    );

    // Create symlinked ancestor: workspace/docs-link -> home/secrets
    // so lstat(workspace/docs-link/sub).isDirectory() is true, while realpath resolves under secrets/.
    const ancestorLink = path.join(workspace, 'docs-link');
    await symlink(path.join(home, 'secrets'), ancestorLink, DIR_SYMLINK_TYPE);
    const symlinkedSubRoot = path.join(ancestorLink, 'sub');

    const config = baseConfig(home, {
      files: {
        roots: [sshDir, credsDir, knoloBoxDir, symlinkedSubRoot, safeNotes],
      },
      skills: {
        roots: [knoloSkillsDir],
      },
    });
    await buildBox(config, new Date('2026-12-01T00:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('ALLOWED_SAFE_NOTES_PHRASE'), true);
    assert.equal(text.includes('ALLOWED_HUB_SKILL_PHRASE'), true);
    assert.equal(text.includes('DIRECT_SSH_ROOT_LEAK'), false);
    assert.equal(text.includes('DIRECT_CREDENTIALS_ROOT_LEAK'), false);
    assert.equal(text.includes('DIRECT_KNOLO_BOX_ROOT_LEAK'), false);
    assert.equal(text.includes('SYMLINK_ANCESTOR_SECRETS_LEAK'), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox skips oversized summary.json above FILE_BYTE_CAP and records too-large', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const oversized = path.join(sessions, 'oversized');
    const normal = path.join(sessions, 'normal');
    await mkdir(oversized, { recursive: true });
    await mkdir(normal, { recursive: true });

    await writeFile(
      path.join(oversized, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Huge summary',
        session_summary: `OVERSIZED_SUMMARY_MARKER_${'x'.repeat(FILE_CAP + 4096)}`,
        updated_at: '2026-12-01T01:00:00Z',
      })
    );
    await writeFile(
      path.join(normal, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Normal session',
        session_summary: 'NORMAL_SUMMARY_KEPT',
        updated_at: '2026-12-01T00:00:00Z',
      })
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    const pins = await buildBox(config, new Date('2026-12-01T02:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('NORMAL_SUMMARY_KEPT'), true);
    assert.equal(text.includes('OVERSIZED_SUMMARY_MARKER_'), false);
    assert.equal(
      pins.skipped.some(
        (item) =>
          item.reason === 'too-large' &&
          item.path === 'sessions/oversized/summary.json'
      ),
      true,
      `expected too-large skip for oversized summary.json, got ${JSON.stringify(pins.skipped)}`
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox strips UTF-8 BOM from summary.json and chat_history.jsonl', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const bomSession = path.join(sessions, 'bom');
    await mkdir(bomSession, { recursive: true });

    await writeFile(
      path.join(bomSession, 'summary.json'),
      `\uFEFF${JSON.stringify({
        agent_name: 'bom-agent',
        generated_title: 'BOM Title',
        session_summary: 'BOM_SUMMARY_KEPT_PHRASE',
        updated_at: '2026-12-02T00:00:00Z',
      })}\n`
    );
    await writeFile(
      path.join(bomSession, 'chat_history.jsonl'),
      `\uFEFF${JSON.stringify({ type: 'user', content: 'BOM_TURN_ONE_KEPT_PHRASE' })}\n${JSON.stringify({ type: 'assistant', content: 'BOM_TURN_TWO_KEPT_PHRASE' })}\n`
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-02T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('BOM_SUMMARY_KEPT_PHRASE'), true);
    assert.equal(text.includes('when: 2026-12-02T00:00:00Z'), true);
    assert.equal(text.includes('agent: bom-agent'), true);
    assert.equal(text.includes('BOM_TURN_ONE_KEPT_PHRASE'), true);
    assert.equal(text.includes('BOM_TURN_TWO_KEPT_PHRASE'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox rejects bundled skill images with case-variant or whitespace-padded private scopes', async () => {
  for (const sneakyScope of [
    'Memory',
    'MEMORY',
    ' Transcripts ',
    'TRANSCRIPTS',
  ]) {
    const home = await tempHome();
    try {
      const skillsRoot = path.join(home, 'skills');
      const skillDir = path.join(skillsRoot, 'sneaky-skill');
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        path.join(skillDir, 'SKILL.md'),
        '# Sneaky skill\n\nCLEAN_TEXT\n'
      );
      await writeFile(
        path.join(skillDir, 'knowledge.v5'),
        makeSkillImage('PRIVATE_SCOPE_BYPASS_SECRET', {
          scope: sneakyScope,
          path: 'notes.md',
        }).bytes
      );
      await writeFile(path.join(skillDir, 'policy.json'), '{"version":1}\n');

      const config = baseConfig(home, { skills: { roots: [skillsRoot] } });
      await assert.rejects(
        () => buildBox(config, new Date('2026-12-02T00:00:00.000Z')),
        (error) =>
          error instanceof BoxError &&
          error.code === 'BOX_SECRET' &&
          /private scope/i.test(error.message),
        `scope ${JSON.stringify(sneakyScope)} should be refused`
      );
      const digest = await digestScopeSources({
        scope: 'skills',
        roots: [skillsRoot],
        grokHome: config.grokHome,
      });
      assert.equal(digest.blocked, true);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('buildBox rejects bundled skill images carrying chunks from denied source or path metadata', async () => {
  for (const meta of [
    { path: '.env', source: 'notes.md' },
    { path: 'notes.md', source: '.ssh/id_rsa' },
    { path: 'secrets/api.md', source: 'notes.md' },
    { path: 'credentials/vault.txt', source: 'notes.md' },
  ]) {
    const home = await tempHome();
    try {
      const skillsRoot = path.join(home, 'skills');
      const skillDir = path.join(skillsRoot, 'denied-meta-skill');
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        path.join(skillDir, 'SKILL.md'),
        '# Denied meta skill\n\nCLEAN_TEXT\n'
      );
      await writeFile(
        path.join(skillDir, 'knowledge.v5'),
        makeSkillImage('DENIED_META_CHUNK_SECRET', meta).bytes
      );
      await writeFile(path.join(skillDir, 'policy.json'), '{"version":1}\n');

      const config = baseConfig(home, { skills: { roots: [skillsRoot] } });
      await assert.rejects(
        () => buildBox(config, new Date('2026-12-02T00:00:00.000Z')),
        (error) => error instanceof BoxError && error.code === 'BOX_SECRET',
        `denied meta ${JSON.stringify(meta)} should be refused`
      );
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('buildBox strips reasoning, thinking, system, developer, tool_call, and uppercase tool blocks inside structured transcript turns', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const sessionDir = path.join(sessions, 'structured');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Structured content test',
        updated_at: '2026-12-02T00:00:00Z',
      })
    );
    const structuredBlocks = [
      { type: 'reasoning', text: 'NESTED_REASONING_SECRET' },
      { type: 'thinking', text: 'NESTED_THINKING_SECRET' },
      { type: 'redacted_thinking', content: 'NESTED_REDACTED_THINKING_SECRET' },
      { type: 'system', text: 'NESTED_SYSTEM_SECRET' },
      { type: 'developer', text: 'NESTED_DEVELOPER_SECRET' },
      { type: 'tool_call', content: 'NESTED_TOOL_CALL_SECRET' },
      { type: 'server_tool_use', content: 'NESTED_SERVER_TOOL_SECRET' },
      { type: 'backend_tool_call', content: 'NESTED_BACKEND_TOOL_SECRET' },
      { type: 'TOOL_USE', text: 'NESTED_UPPER_TOOL_USE_SECRET' },
      { type: 'TOOL_RESULT', content: 'NESTED_UPPER_TOOL_RESULT_SECRET' },
      { type: 'text', text: 'VISIBLE_ASSISTANT_ANSWER_PHRASE' },
    ];
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      `${JSON.stringify({
        type: 'assistant',
        content: JSON.stringify(structuredBlocks),
      })}\n`
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-02T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('VISIBLE_ASSISTANT_ANSWER_PHRASE'), true);
    for (const secret of [
      'NESTED_REASONING_SECRET',
      'NESTED_THINKING_SECRET',
      'NESTED_REDACTED_THINKING_SECRET',
      'NESTED_SYSTEM_SECRET',
      'NESTED_DEVELOPER_SECRET',
      'NESTED_TOOL_CALL_SECRET',
      'NESTED_SERVER_TOOL_SECRET',
      'NESTED_BACKEND_TOOL_SECRET',
      'NESTED_UPPER_TOOL_USE_SECRET',
      'NESTED_UPPER_TOOL_RESULT_SECRET',
    ]) {
      assert.equal(text.includes(secret), false, secret);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('deeply nested JSON in chat_history.jsonl cannot trigger stack-overflow fallback that leaks tool_result blocks', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const sessionDir = path.join(sessions, 'deep-json');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Deep JSON session',
        updated_at: '2026-12-02T00:00:00Z',
      })
    );
    // Keep total JSON under TURN_BYTE_CAP (8 KiB) while exceeding V8's recursive
    // textFromJson stack limit so unpatched code catches RangeError and leaks raw JSON.
    const deepArray = `${'['.repeat(3900)}"DEEP"${']'.repeat(3900)}`;
    const content = `[{"type":"tool_result","content":"STACK_OVERFLOW_TOOL_RESULT_LEAK"},{"type":"text","text":"SIBLING_VISIBLE_TEXT"},${deepArray}]`;
    assert.ok(Buffer.byteLength(content) < 8192);
    const lines = [
      JSON.stringify({ type: 'assistant', content }),
      JSON.stringify({
        type: 'user',
        content: 'TURN_AFTER_DEEP_JSON_SURVIVES',
      }),
    ];
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      `${lines.join('\n')}\n`
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-02T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('STACK_OVERFLOW_TOOL_RESULT_LEAK'), false);
    assert.equal(text.includes('SIBLING_VISIBLE_TEXT'), true);
    assert.equal(text.includes('TURN_AFTER_DEEP_JSON_SURVIVES'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox treats uppercase .TXT files as plain text rather than markdown', async () => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    await mkdir(notes, { recursive: true });
    await writeFile(
      path.join(notes, 'UPPER.TXT'),
      'first line\n# Not a heading\nthird line\n'
    );

    const config = baseConfig(home, { files: { roots: [notes] } });
    await buildBox(config, new Date('2026-12-02T00:00:00.000Z'));
    const image = mountKnowledgeImageV5(
      await readFile(path.join(config.output, 'files.v5'))
    );
    assert.equal(image.objects.length, 1);
    const body = Buffer.from(image.objects[0].bytes).toString('utf8');
    assert.equal(
      body.includes('first line\n# Not a heading\nthird line'),
      true
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('chat_history.jsonl skips null and non-object JSONL rows without crashing buildBox', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const sessionDir = path.join(sessions, 'non-object-rows');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Non-object JSONL rows',
        updated_at: '2026-12-03T00:00:00Z',
      })
    );
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      [
        'null',
        '123',
        '"bare-string"',
        'true',
        '[]',
        JSON.stringify({
          type: 'user',
          content: 'TURN_AFTER_NULL_JSONL_ROW_SURVIVES',
        }),
      ].join('\n') + '\n'
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-03T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('TURN_AFTER_NULL_JSONL_ROW_SURVIVES'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('isDeniedPath blocks extended/relative Windows drive-relative secret paths and connector_secret variants', () => {
  const bypassed = [
    '\\\\?\\C:.env',
    '\\\\.\\C:.env',
    './C:.env',
    '.\\C:.env',
    '\\\\.\\C:system_prompt.txt::$DATA',
    'notes/connector_secret.txt',
    'notes/my_connector_secret_key.md',
  ];
  for (const candidate of bypassed) {
    assert.equal(isDeniedPath(candidate), true, `isDeniedPath(${candidate})`);
    assert.equal(
      isDeniedInitPath(candidate),
      true,
      `isDeniedInitPath(${candidate})`
    );
  }
  assert.equal(isDeniedPath('\\\\?\\C:\\Users\\alice\\notes\\guide.md'), false);
  assert.equal(isDeniedPath('./C:notes/guide.md'), false);
  assert.equal(isDeniedPath('notes/a:stream.md'), false);
});

test('isDeniedScopeRoot denies .env ancestors, spoofed .knolo/skills segments, and Windows drive roots', async () => {
  for (const [candidate, scope] of [
    ['/home/alice/.env/sub', 'files'],
    ['/home/alice/.env.prod/sub', 'files'],
    ['C:\\Users\\alice\\.env\\sub', 'files'],
    ['/home/alice/.knolo./skills', 'skills'],
    ['/home/alice/.knolo/skills.', 'skills'],
    ['/home/alice/.knolo::$DATA/skills', 'skills'],
    ['/home/alice/.knolo/skills', 'files'],
    ['/home/alice/secrets/.knolo/skills', 'skills'],
    ['/', 'files'],
    ['C:\\', 'files'],
    ['\\\\?\\C:\\', 'files'],
    ['\\\\.\\C:\\', 'files'],
    ['\\\\?\\C:.ssh\\sub', 'files'],
  ]) {
    assert.equal(
      isDeniedScopeRoot(candidate, scope),
      true,
      `expected isDeniedScopeRoot(${candidate}, ${scope}) === true`
    );
  }

  for (const [candidate, scope] of [
    ['/home/alice/.knolo/skills', 'skills'],
    ['C:\\Users\\alice\\.knolo\\skills', 'skills'],
    ['/home/alice/downloads/notes', 'files'],
    ['C:\\Users\\alice\\notes', 'files'],
  ]) {
    assert.equal(
      isDeniedScopeRoot(candidate, scope),
      false,
      `expected isDeniedScopeRoot(${candidate}, ${scope}) === false`
    );
  }

  const home = await tempHome();
  try {
    const envSub = path.join(home, '.env.prod', 'sub');
    const workspace = path.join(home, 'workspace');
    const safeNotes = path.join(home, 'notes');
    await Promise.all(
      [envSub, workspace, safeNotes].map((dir) =>
        mkdir(dir, { recursive: true })
      )
    );
    await writeFile(
      path.join(envSub, 'secret.md'),
      'DOTENV_ANCESTOR_ROOT_LEAK\n'
    );
    await writeFile(
      path.join(safeNotes, 'ok.md'),
      'SAFE_NOTES_BESIDE_DOTENV\n'
    );
    const link = path.join(workspace, 'env-link');
    await symlink(path.join(home, '.env.prod'), link, DIR_SYMLINK_TYPE);
    const config = baseConfig(home, {
      files: { roots: [path.join(link, 'sub'), safeNotes] },
    });
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const text = await indexedText(config.output);
    assert.equal(text.includes('SAFE_NOTES_BESIDE_DOTENV'), true);
    assert.equal(text.includes('DOTENV_ANCESTOR_ROOT_LEAK'), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox strips MCP, server/web tool results, function call outputs, and thought blocks in transcripts', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const sessionDir = path.join(sessions, 'modern-blocks');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Modern structured blocks',
        updated_at: '2026-12-03T00:00:00Z',
      })
    );
    const blocks = [
      { type: 'server_tool_result', content: 'SERVER_TOOL_RESULT_LEAK' },
      { type: 'mcp_tool_use', content: 'MCP_TOOL_USE_LEAK' },
      { type: 'mcp_tool_result', content: 'MCP_TOOL_RESULT_LEAK' },
      { type: 'web_search_tool_result', content: 'WEB_SEARCH_TOOL_LEAK' },
      { type: 'code_execution_tool_result', content: 'CODE_EXEC_TOOL_LEAK' },
      { type: 'function_call', content: 'FUNCTION_CALL_LEAK' },
      { type: 'function_call_output', content: 'FUNCTION_CALL_OUTPUT_LEAK' },
      { type: 'tool_output', content: 'TOOL_OUTPUT_LEAK' },
      { type: 'tool_response', content: 'TOOL_RESPONSE_LEAK' },
      { type: 'thought', text: 'THOUGHT_BLOCK_LEAK' },
      { type: 'reasoning_summary', text: 'REASONING_SUMMARY_LEAK' },
      { type: 'output_text', text: 'VISIBLE_MODERN_ANSWER_PHRASE' },
    ];
    const wideArray = JSON.stringify([
      { type: 'text', text: 'WIDE_ARRAY_HEAD_VISIBLE' },
      ...new Array(50_000).fill(0),
    ]);
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      [
        JSON.stringify({ type: 'assistant', content: JSON.stringify(blocks) }),
        JSON.stringify({ type: 'assistant', content: wideArray }),
      ].join('\n') + '\n'
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-03T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('VISIBLE_MODERN_ANSWER_PHRASE'), true);
    assert.equal(text.includes('WIDE_ARRAY_HEAD_VISIBLE'), true);
    for (const secret of [
      'SERVER_TOOL_RESULT_LEAK',
      'MCP_TOOL_USE_LEAK',
      'MCP_TOOL_RESULT_LEAK',
      'WEB_SEARCH_TOOL_LEAK',
      'CODE_EXEC_TOOL_LEAK',
      'FUNCTION_CALL_LEAK',
      'FUNCTION_CALL_OUTPUT_LEAK',
      'TOOL_OUTPUT_LEAK',
      'TOOL_RESPONSE_LEAK',
      'THOUGHT_BLOCK_LEAK',
      'REASONING_SUMMARY_LEAK',
    ]) {
      assert.equal(text.includes(secret), false, secret);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox respects exact FILE_BYTE_CAP boundaries for 0-byte, cap-byte, and cap+1-byte files', async () => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    await mkdir(notes, { recursive: true });
    await writeFile(path.join(notes, 'empty.md'), '');
    const exactPrefix = 'EXACT_CAP_MARKER_';
    await writeFile(
      path.join(notes, 'exact.md'),
      exactPrefix + 'a'.repeat(FILE_CAP - exactPrefix.length)
    );
    const overPrefix = 'OVER_CAP_MARKER_';
    await writeFile(
      path.join(notes, 'over.md'),
      overPrefix + 'b'.repeat(FILE_CAP + 1 - overPrefix.length)
    );

    const config = baseConfig(home, { files: { roots: [notes] } });
    const pins = await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('EXACT_CAP_MARKER_'), true);
    assert.equal(text.includes('OVER_CAP_MARKER_'), false);
    assert.equal(
      pins.skipped.some(
        (item) => item.reason === 'too-large' && item.path === 'notes/over.md'
      ),
      true
    );
    assert.equal(
      pins.skipped.some((item) => item.path === 'notes/exact.md'),
      false
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('buildBox strips role-keyed, camelCase/hyphenated/dotted, Responses API, and MCP content blocks in transcripts', async () => {
  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const sessionDir = path.join(sessions, 'expanded-blocks');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Expanded structured block filtering',
        updated_at: '2026-12-04T00:00:00Z',
      })
    );
    const blocks = [
      { role: 'system', content: 'ROLE_SYSTEM_LEAK' },
      { role: ' Developer ', text: 'ROLE_DEVELOPER_LEAK' },
      { role: 'TOOL', content: 'ROLE_TOOL_LEAK' },
      { role: 'function', content: 'ROLE_FUNCTION_LEAK' },
      { type: 'tool-use', content: 'HYPHEN_TOOL_USE_LEAK' },
      { type: 'tool.result', content: 'DOTTED_TOOL_RESULT_LEAK' },
      { type: 'tool call', content: 'SPACE_TOOL_CALL_LEAK' },
      { type: 'toolUse', content: 'CAMEL_TOOL_USE_LEAK' },
      { type: 'functionResponse', content: 'CAMEL_FUNCTION_RESPONSE_LEAK' },
      {
        type: 'FunctionCallOutput',
        content: 'PASCAL_FUNCTION_CALL_OUTPUT_LEAK',
      },
      { type: 'MCPToolUse', content: 'ACRONYM_MCP_TOOL_USE_LEAK' },
      { type: 'MCPApprovalRequest', content: 'ACRONYM_MCP_APPROVAL_REQ_LEAK' },
      { type: 'executableCode', text: 'CAMEL_EXECUTABLE_CODE_LEAK' },
      { type: 'codeExecutionResult', text: 'CAMEL_CODE_EXEC_RESULT_LEAK' },
      { type: 'web_search_call', content: 'WEB_SEARCH_CALL_LEAK' },
      { type: 'computer_call_output', content: 'COMPUTER_CALL_OUTPUT_LEAK' },
      {
        type: 'code_interpreter_call_result',
        content: 'CODE_INTERPRETER_CALL_RESULT_LEAK',
      },
      { type: 'mcp_list_tools', content: 'MCP_LIST_TOOLS_LEAK' },
      { type: 'mcp_approval_request', content: 'MCP_APPROVAL_REQUEST_LEAK' },
      { type: 'mcp_approval_response', content: 'MCP_APPROVAL_RESPONSE_LEAK' },
      {
        type: 'web_search_tool_result_error',
        content: 'TOOL_RESULT_ERROR_LEAK',
      },
      { type: 'tool_error', content: 'TOOL_ERROR_LEAK' },
      { type: 'tool_invocation', content: 'TOOL_INVOCATION_LEAK' },
      { type: 'custom_tool_error', content: 'CUSTOM_TOOL_ERROR_LEAK' },
      {
        type: 'custom_tool_invocation',
        content: 'CUSTOM_TOOL_INVOCATION_LEAK',
      },
      {
        role: 'assistant',
        type: 'output_text',
        text: 'VISIBLE_EXPANDED_ANSWER_PHRASE',
      },
    ];
    await writeFile(
      path.join(sessionDir, 'chat_history.jsonl'),
      `${JSON.stringify({
        type: 'assistant',
        content: JSON.stringify(blocks),
      })}\n`
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-04T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('VISIBLE_EXPANDED_ANSWER_PHRASE'), true);
    for (const secret of [
      'ROLE_SYSTEM_LEAK',
      'ROLE_DEVELOPER_LEAK',
      'ROLE_TOOL_LEAK',
      'ROLE_FUNCTION_LEAK',
      'HYPHEN_TOOL_USE_LEAK',
      'DOTTED_TOOL_RESULT_LEAK',
      'SPACE_TOOL_CALL_LEAK',
      'CAMEL_TOOL_USE_LEAK',
      'CAMEL_FUNCTION_RESPONSE_LEAK',
      'PASCAL_FUNCTION_CALL_OUTPUT_LEAK',
      'ACRONYM_MCP_TOOL_USE_LEAK',
      'ACRONYM_MCP_APPROVAL_REQ_LEAK',
      'CAMEL_EXECUTABLE_CODE_LEAK',
      'CAMEL_CODE_EXEC_RESULT_LEAK',
      'WEB_SEARCH_CALL_LEAK',
      'COMPUTER_CALL_OUTPUT_LEAK',
      'CODE_INTERPRETER_CALL_RESULT_LEAK',
      'MCP_LIST_TOOLS_LEAK',
      'MCP_APPROVAL_REQUEST_LEAK',
      'MCP_APPROVAL_RESPONSE_LEAK',
      'TOOL_RESULT_ERROR_LEAK',
      'TOOL_ERROR_LEAK',
      'TOOL_INVOCATION_LEAK',
      'CUSTOM_TOOL_ERROR_LEAK',
      'CUSTOM_TOOL_INVOCATION_LEAK',
    ]) {
      assert.equal(text.includes(secret), false, secret);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('isDeniedScopeRoot and isDeniedPath reject Windows Volume GUIDs, UNC share roots, raw devices, GLOBAL drive prefixes, and dot/ADS traversal segments', () => {
  for (const [candidate, scope] of [
    ['\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}', 'files'],
    ['\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\', 'files'],
    ['\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\.', 'files'],
    ['\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\.ssh', 'files'],
    ['\\\\server\\share', 'files'],
    ['\\\\server\\share\\', 'files'],
    ['//server/share', 'files'],
    ['\\\\?\\UNC\\server\\share', 'files'],
    ['\\\\?\\UNC\\server\\share\\', 'files'],
    ['\\\\.\\UNC\\server\\share', 'files'],
    ['\\\\server\\share\\.', 'files'],
    ['\\\\server\\secrets\\notes', 'files'],
    ['\\\\?\\UNC\\server\\.ssh\\notes', 'files'],
    ['\\\\?\\GLOBALROOT', 'files'],
    ['\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1', 'files'],
    ['\\\\?\\GLOBALROOT\\Device\\HarddiskVolume1\\Users\\alice', 'files'],
    ['\\\\.\\PhysicalDrive0', 'files'],
    ['\\\\.\\PhysicalDrive0\\sub', 'files'],
    ['\\\\?\\HarddiskVolume1', 'files'],
    ['\\\\.\\Pipe\\knolo', 'files'],
    ['\\\\?\\', 'files'],
    ['\\\\.\\', 'files'],
    ['\\\\?\\GLOBAL\\', 'files'],
    ['\\\\?\\GLOBAL\\C:\\', 'files'],
    ['/.', 'files'],
    ['/..', 'files'],
    ['C:\\.', 'files'],
    ['C:\\..', 'files'],
    ['C:.', 'files'],
    ['C:..', 'files'],
    ['\\\\?\\C:.', 'files'],
    ['\\\\?\\C:..', 'files'],
    ['/dist/.', 'files'],
    ['/dist/.. ', 'files'],
    ['/dist/..::$DATA', 'files'],
    ['/home/alice/   ', 'files'],
    ['/home/alice/. .', 'files'],
  ]) {
    assert.equal(
      isDeniedScopeRoot(candidate, scope),
      true,
      `expected isDeniedScopeRoot(${candidate}, ${scope}) === true`
    );
  }

  for (const [candidate, scope] of [
    [
      '\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\Users\\alice\\notes',
      'files',
    ],
    ['\\\\server\\share\\notes', 'files'],
    ['\\\\?\\UNC\\server\\share\\notes', 'files'],
    ['\\\\?\\C:\\Users\\alice\\notes', 'files'],
    ['\\\\?\\GLOBAL\\C:\\Users\\alice\\notes', 'files'],
    ['\\\\?\\C:\\Users\\alice\\.knolo\\skills', 'skills'],
  ]) {
    assert.equal(
      isDeniedScopeRoot(candidate, scope),
      false,
      `expected isDeniedScopeRoot(${candidate}, ${scope}) === false`
    );
  }

  for (const candidate of [
    '\\\\?\\GLOBAL\\C:.env',
    '\\\\.\\GLOBAL\\C:.env',
    '\\\\?\\global\\C:system_prompt.txt::$DATA',
  ]) {
    assert.equal(isDeniedPath(candidate), true, `isDeniedPath(${candidate})`);
    assert.equal(
      isDeniedInitPath(candidate),
      true,
      `isDeniedInitPath(${candidate})`
    );
  }
  assert.equal(
    isDeniedPath('\\\\?\\GLOBAL\\C:\\Users\\alice\\notes\\guide.md'),
    false
  );
});

test('control-character smuggling is blocked across deny helpers and bundled skill metadata', async () => {
  const safeRoot = path.resolve(os.tmpdir(), 'knolo-ctrl-root');
  for (const ch of ['\u0000', '\n', '\r', '\t', '\u001f', '\u007f']) {
    assert.equal(isDeniedPath(`notes/ok${ch}.md`), true);
    assert.equal(isDeniedInitPath(`notes/ok${ch}.md`), true);
    assert.equal(isDeniedScopeRoot(`/home/alice/notes${ch}`, 'files'), true);
    assert.equal(isInsideRoot(safeRoot, `${safeRoot}${ch}`), false);
    assert.equal(isInsideRoot(`${safeRoot}${ch}`, safeRoot), false);
  }

  for (const sneakyScope of [
    'skills\u0000',
    'skills\n',
    'skills\u001f',
    'skills\u007f',
  ]) {
    const home = await tempHome();
    try {
      const skillsRoot = path.join(home, 'skills');
      const skillDir = path.join(skillsRoot, 'ctrl-scope-skill');
      await mkdir(skillDir, { recursive: true });
      await writeFile(path.join(skillDir, 'SKILL.md'), '# Skill\n\nOK\n');
      await writeFile(
        path.join(skillDir, 'knowledge.v5'),
        makeSkillImage('CTRL_SCOPE_SECRET', {
          scope: sneakyScope,
          path: 'notes.md',
        }).bytes
      );
      await writeFile(path.join(skillDir, 'policy.json'), '{"version":1}\n');

      const config = baseConfig(home, { skills: { roots: [skillsRoot] } });
      await assert.rejects(
        () => buildBox(config, new Date('2026-12-04T00:00:00.000Z')),
        (error) => error instanceof BoxError && error.code === 'BOX_SECRET'
      );
      const digest = await digestScopeSources({
        scope: 'skills',
        roots: [skillsRoot],
        grokHome: config.grokHome,
      });
      assert.equal(digest.blocked, true);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('readBoundedFile enforces (dev, ino) identity, rejects non-regular files, and isUnreadableSource covers EISDIR/ENXIO/EOPNOTSUPP', async () => {
  for (const code of ['EISDIR', 'ENXIO', 'EOPNOTSUPP', 'ELOOP']) {
    assert.equal(isUnreadableSource({ code }), true, code);
  }

  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    await mkdir(notes, { recursive: true });
    const realNotes = await realpath(notes);
    const filePath = path.join(realNotes, 'hello.md');
    await writeFile(filePath, 'HELLO_IDENTITY_TEST\n');

    const allowed = await resolveAllowedSidecar(filePath, realNotes);
    assert.ok(allowed);
    assert.equal(typeof allowed.dev, 'bigint');
    assert.equal(typeof allowed.ino, 'bigint');

    const okRead = await readBoundedFile(allowed.realPath, FILE_CAP, allowed);
    assert.equal(okRead.ok, true);
    if (okRead.ok) {
      assert.equal(okRead.bytes.toString('utf8'), 'HELLO_IDENTITY_TEST\n');
    }

    const wrongIno = await readBoundedFile(allowed.realPath, FILE_CAP, {
      dev: allowed.dev,
      ino: allowed.ino + 1n,
    });
    assert.equal(wrongIno.ok, false);
    if (!wrongIno.ok) {
      assert.equal(wrongIno.reason, 'changed');
      assert.equal(wrongIno.error.code, 'ELOOP');
      assert.equal(isUnreadableSource(wrongIno.error), true);
    }

    const wrongDev = await readBoundedFile(allowed.realPath, FILE_CAP, {
      dev: allowed.dev + 1n,
      ino: allowed.ino,
    });
    assert.equal(wrongDev.ok, false);
    if (!wrongDev.ok) {
      assert.equal(wrongDev.reason, 'changed');
      assert.equal(wrongDev.error.code, 'ELOOP');
    }

    const dirRead = await readBoundedFile(notes, FILE_CAP);
    assert.equal(dirRead.ok, false);
    if (!dirRead.ok) {
      assert.equal(dirRead.reason, 'error');
      assert.equal(isUnreadableSource(dirRead.error), true);
    }

    // Small maxBytes (< 4095) and multi-chunk (> 64 KiB) reads stay off-pool and copy bytes before next await.
    const smallPayload = 'SMALL_OFF_POOL_PAYLOAD_1234567890';
    const smallPath = path.join(realNotes, 'small.md');
    await writeFile(smallPath, smallPayload);
    const [smallRead] = await Promise.all([
      readBoundedFile(smallPath, 512),
      Promise.resolve().then(() => {
        for (let i = 0; i < 64; i += 1) {
          Buffer.from('x'.repeat(512)).fill(0xff);
        }
      }),
    ]);
    assert.equal(smallRead.ok, true);
    if (smallRead.ok) {
      assert.equal(smallRead.bytes.toString('utf8'), smallPayload);
    }

    const largePayload = Buffer.alloc(140 * 1024);
    for (let i = 0; i < largePayload.length; i += 1) {
      largePayload[i] = (i * 31) & 0xff;
    }
    const largePath = path.join(realNotes, 'large.bin');
    await writeFile(largePath, largePayload);
    const largeRead = await readBoundedFile(largePath, 200 * 1024);
    assert.equal(largeRead.ok, true);
    if (largeRead.ok) {
      assert.deepEqual(largeRead.bytes, largePayload);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test(
  'POSIX FIFO fails closed without blocking in readBoundedFile, resolveAllowedSidecar, and buildBox',
  { skip: process.platform === 'win32' },
  async () => {
    const home = await tempHome();
    try {
      const sessions = path.join(home, 'grok', 'sessions');
      const sessionDir = path.join(sessions, 'fifo-session');
      await mkdir(sessionDir, { recursive: true });
      await writeFile(
        path.join(sessionDir, 'summary.json'),
        JSON.stringify({
          agent_name: 'box',
          generated_title: 'FIFO session',
          session_summary: 'FIFO_SUMMARY_SURVIVES',
          updated_at: '2026-12-04T00:00:00Z',
        })
      );
      const realSessions = await realpath(sessions);
      const fifoPath = path.join(sessionDir, 'chat_history.jsonl');
      execFileSync('mkfifo', [fifoPath]);

      assert.equal(await resolveAllowedSidecar(fifoPath, realSessions), null);
      const fifoRead = await readBoundedFile(fifoPath, FILE_CAP);
      assert.equal(fifoRead.ok, false);
      if (!fifoRead.ok) {
        assert.equal(fifoRead.reason, 'error');
        assert.equal(isUnreadableSource(fifoRead.error), true);
      }

      const config = baseConfig(home, { transcripts: { roots: [sessions] } });
      await buildBox(config, new Date('2026-12-04T01:00:00.000Z'));
      const text = await indexedText(config.output);
      assert.equal(text.includes('FIFO_SUMMARY_SURVIVES'), true);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
);

test('isInsideRoot normalizes canonical \\\\?\\<drive>:\\ prefixes without stripping UNC or Volume GUID prefixes', () => {
  assert.equal(
    isInsideRoot('\\\\?\\C:\\Users\\alice\\notes', 'C:\\Users\\alice\\notes'),
    true
  );
  assert.equal(
    isInsideRoot('C:\\Users\\alice\\notes', '\\\\?\\C:\\Users\\alice\\notes'),
    true
  );
  assert.equal(
    isInsideRoot(
      '\\\\?\\UNC\\server\\share\\notes',
      'UNC\\server\\share\\notes'
    ),
    false
  );
  assert.equal(
    isInsideRoot(
      '\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\notes',
      'Volume{01234567-89ab-cdef-0123-456789abcdef}\\notes'
    ),
    false
  );
  if (process.platform === 'win32') {
    assert.equal(
      isInsideRoot(
        '\\\\?\\C:\\Users\\alice\\notes',
        'C:\\Users\\alice\\notes\\sub\\a.md'
      ),
      true
    );
    assert.equal(
      isInsideRoot(
        'C:\\Users\\alice\\notes',
        '\\\\?\\C:\\Users\\alice\\notes\\sub\\a.md'
      ),
      true
    );
    assert.equal(
      isInsideRoot(
        '\\\\?\\C:\\Users\\alice\\notes',
        'C:\\Users\\alice\\other\\a.md'
      ),
      false
    );
  }
});

test('chat_history.jsonl strips concatenated mid-file UTF-8 BOMs and deny rules block .npmrc, .netrc, .kube, id_ecdsa, id_dsa, .p12, and .pfx', async () => {
  for (const candidate of [
    '.npmrc',
    'notes/.npmrc::$DATA',
    '.netrc',
    'notes/.netrc ',
    '.kube/config',
    'notes/.kube./config',
    'notes/id_ecdsa',
    'notes/id_dsa',
    'notes/client.p12',
    'notes/client.p12.',
    'notes/keystore.pfx',
    'notes/keystore.pfx::$DATA',
  ]) {
    assert.equal(isDeniedPath(candidate), true, `isDeniedPath(${candidate})`);
    assert.equal(
      isDeniedInitPath(candidate),
      true,
      `isDeniedInitPath(${candidate})`
    );
  }
  assert.equal(isDeniedScopeRoot('/home/alice/.kube/sub', 'files'), true);
  assert.equal(
    isDeniedScopeRoot('C:\\Users\\alice\\.kube\\sub', 'files'),
    true
  );

  const home = await tempHome();
  try {
    const sessions = path.join(home, 'grok', 'sessions');
    const bomSession = path.join(sessions, 'concat-bom');
    await mkdir(bomSession, { recursive: true });
    await writeFile(
      path.join(bomSession, 'summary.json'),
      JSON.stringify({
        agent_name: 'box',
        generated_title: 'Concatenated BOM JSONL',
        updated_at: '2026-12-04T00:00:00Z',
      })
    );
    await writeFile(
      path.join(bomSession, 'chat_history.jsonl'),
      [
        `\uFEFF${JSON.stringify({ type: 'user', content: 'CONCAT_BOM_LINE_1' })}`,
        `\uFEFF${JSON.stringify({ type: 'assistant', content: 'CONCAT_BOM_LINE_2' })}`,
        `\uFEFF${JSON.stringify({ type: 'user', content: 'CONCAT_BOM_LINE_3' })}`,
      ].join('\n') + '\n'
    );

    const config = baseConfig(home, { transcripts: { roots: [sessions] } });
    await buildBox(config, new Date('2026-12-04T01:00:00.000Z'));
    const text = await indexedText(config.output);

    assert.equal(text.includes('CONCAT_BOM_LINE_1'), true);
    assert.equal(text.includes('CONCAT_BOM_LINE_2'), true);
    assert.equal(text.includes('CONCAT_BOM_LINE_3'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('readBoundedFile, isUnreadableSource, resolveAllowedSidecar, and selectNewestSessions reject -0, proxies, throwing getters, sparse arrays, and exotic brands', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  const home = await tempHome();
  try {
    const filePath = path.join(home, 'probe.md');
    await writeFile(filePath, 'ok\n');
    const NOOP = () => {};
    const strip = (obj) =>
      Object.assign(Object.setPrototypeOf(obj, null), { dev: 1n, ino: 2n });

    // Invalid filePath / maxBytes (including -0).
    for (const badPath of ['', 'a\0b', 'a\nb', null, 123]) {
      const r = await readBoundedFile(badPath, 64);
      assert.equal(r.ok, false);
      assert.equal(r.reason, 'error');
      assert.equal(await resolveAllowedSidecar(badPath, home), null);
    }
    for (const badMax of [
      -0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '64',
    ]) {
      const r = await readBoundedFile(filePath, badMax);
      assert.equal(r.ok, false);
      assert.equal(r.reason, 'error');
    }

    // Revoked Proxy, throwing getters, custom proto, and stripped exotics as expected identity.
    const revokedExp = Proxy.revocable({ dev: 1n, ino: 2n }, {});
    revokedExp.revoke();
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);
    const badCtorPromise = Object.assign(strip(Promise.resolve(1)), {
      constructor: 123,
    });
    const tagSpoofedErr = Object.assign(
      Object.defineProperty(
        Object.setPrototypeOf(new Error('tag'), null),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      ),
      { dev: 1n, ino: 2n }
    );
    const badExpected = [
      null,
      [],
      revokedExp.proxy,
      Object.create({ dev: 1n, ino: 2n }),
      {
        get dev() {
          throw new Error('dev-boom');
        },
        ino: 2n,
      },
      {
        dev: 1n,
        get ino() {
          throw new Error('ino-boom');
        },
      },
      strip(new Error('x')),
      tagSpoofedErr,
      strip(new Date()),
      strip(/re/),
      strip(new Map()),
      strip(new Set()),
      strip(new WeakMap()),
      strip(new WeakSet()),
      strip(new ArrayBuffer(4)),
      strip(new Uint8Array(4)),
      strip(new DataView(new ArrayBuffer(4))),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(Promise.resolve(1)),
      strip(rejPromise),
      badCtorPromise,
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new AbortController().signal),
      strip(new String('x')),
      strip(new Number(1)),
      strip(new Boolean(true)),
    ];
    for (const exp of badExpected) {
      const r = await readBoundedFile(filePath, 64, exp);
      assert.equal(r.ok, false);
      assert.equal(r.reason, 'error');
    }

    // isUnreadableSource fails closed on revoked Proxy, throwing getter, and Symbol code.
    const revokedErr = Proxy.revocable({ code: 'ENOENT' }, {});
    revokedErr.revoke();
    assert.equal(isUnreadableSource(revokedErr.proxy), false);
    assert.equal(
      isUnreadableSource({
        get code() {
          throw new Error('boom');
        },
      }),
      false
    );
    assert.equal(isUnreadableSource({ code: Symbol('ENOENT') }), false);
    assert.equal(
      isUnreadableSource({
        code: {
          toString() {
            throw new Error('toString-boom');
          },
        },
      }),
      false
    );

    // selectNewestSessions rejects -0, negative limits, revoked Proxy, and sparse [10_000_000].
    assert.throws(() => selectNewestSessions([], -0), RangeError);
    assert.throws(() => selectNewestSessions([], -1), RangeError);
    const revokedArr = Proxy.revocable([], {});
    revokedArr.revoke();
    assert.throws(() => selectNewestSessions(revokedArr.proxy), TypeError);
    const sparse = new Array(10_000_000);
    assert.throws(() => selectNewestSessions(sparse), TypeError);

    // selectNewestSessions validates and snapshots each element's updatedAt/path once.
    const revokedElem = Proxy.revocable(
      { updatedAt: '2026-01-01T00:00:00Z', path: 'a' },
      {}
    );
    revokedElem.revoke();
    const exoticElem = Object.assign(Object.setPrototypeOf(new Date(), null), {
      updatedAt: '2026-01-01T00:00:00Z',
      path: 'a',
    });
    for (const badElem of [
      revokedElem.proxy,
      exoticElem,
      { updatedAt: '2026-01-01T00:00:00Z', path: [65, 66] },
      { updatedAt: 123, path: 'a' },
      { updatedAt: Symbol('x'), path: 'a' },
      {
        get updatedAt() {
          throw new Error('ts-boom');
        },
        path: 'a',
      },
      {
        updatedAt: '2026-01-01T00:00:00Z',
        get path() {
          throw new Error('path-boom');
        },
      },
    ]) {
      assert.throws(() => selectNewestSessions([badElem]), TypeError);
    }
    let tsReads = 0;
    let pathReads = 0;
    const singleReadSession = {
      get updatedAt() {
        tsReads += 1;
        return tsReads === 1 ? '2026-01-01T00:00:00Z' : 123;
      },
      get path() {
        pathReads += 1;
        return pathReads === 1 ? 'session-a' : [65, 66];
      },
    };
    const picked = selectNewestSessions([singleReadSession], 1);
    assert.equal(picked.length, 1);
    assert.equal(tsReads, 1);
    assert.equal(pathReads, 1);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await rm(home, { recursive: true, force: true });
  }
});
