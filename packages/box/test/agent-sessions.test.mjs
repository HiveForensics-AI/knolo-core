import assert from 'node:assert/strict';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  truncate,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { boxStatus, buildBox, loadBoxConfig } from '../dist/index.js';

const FILE_CAP = 64 * 1024 * 1024;
const SESSION = '80611d0b-c447-442e-8880-dde14a717eab';
const FORK = '32eab4c0-2c24-487c-b7f8-b7c062ab7d77';

async function withRoot(run) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-agents-'));
  try {
    const root = path.join(home, 'projects');
    const configPath = path.join(home, 'box.json');
    await writeFile(
      configPath,
      JSON.stringify({
        output: 'out',
        scopes: {
          skills: { roots: [] },
          memory: { roots: ['projects'] },
          transcripts: { roots: ['projects'] },
        },
      })
    );
    const config = await loadBoxConfig(configPath, {}, home);
    await run({ root, config });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

async function writeRows(file, rows) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
}

async function indexed(config, scope) {
  const image = mountKnowledgeImageV5(
    await readFile(path.join(config.output, `${scope}.v5`))
  );
  return image.objects
    .map((object) => ({
      ...object.meta,
      text: Buffer.from(object.bytes).toString('utf8'),
    }))
    .map((item) => ({ ...item, body: item.text.split(/\n\n([^]*)/u)[1] }));
}

/** Turns in file order, without the entry that describes the session. */
async function indexedTurns(config, file) {
  return (await indexed(config, 'transcripts'))
    .filter((item) => item.path.endsWith(path.basename(file)))
    .filter((item) => !item.body.startsWith('agent: '))
    .map((item) => ({ ...item, line: Number(item.locator.split('-')[1]) }))
    .sort((left, right) => left.line - right.line);
}

/** Rows as Claude Code writes them, with the fields that Box reads. */
function claudeRows() {
  let second = 0;
  const row = (type, content, extra = {}) => {
    second += 1;
    const id = `turn-${String(second).padStart(2, '0')}`;
    return {
      parentUuid: null,
      isSidechain: false,
      type,
      message: { role: type, content },
      uuid: id,
      timestamp: `2026-12-25T06:26:${String(second).padStart(2, '0')}.000Z`,
      cwd: '/work/site',
      sessionId: SESSION,
      ...extra,
    };
  };
  const said = (value) => [{ type: 'text', text: value }];
  return [
    { type: 'queue-operation', operation: 'enqueue', content: 'QUEUED' },
    row('user', 'Why did the nightly deploy fail?'),
    row('assistant', [{ type: 'thinking', thinking: 'THINKING' }]),
    row('assistant', said('The wrangler token has expired.')),
    row('assistant', [
      { type: 'tool_use', name: 'Bash', input: { command: 'TOOL_USE' } },
    ]),
    row('user', [{ type: 'tool_result', content: 'TOOL_RESULT' }]),
    { type: 'attachment', attachment: { content: 'ATTACHMENT' } },
    row('user', said('SKILL_BODY'), { isMeta: true }),
    row('user', 'COMPACT_SUMMARY', { isCompactSummary: true }),
    row('user', 'SUBAGENT_PROMPT', { isSidechain: true }),
    row('assistant', said('API_ERROR'), { isApiErrorMessage: true }),
    row('user', '<bash-stdout>SHELL</bash-stdout><bash-stderr></bash-stderr>'),
    row(
      'user',
      '<command-name>/clear</command-name>\n<command-args></command-args>'
    ),
    row(
      'user',
      '<command-message>deploy</command-message>\n<command-name>/deploy</command-name>\n<command-args>staging</command-args>'
    ),
    row('user', [
      ...said('<ide_opened_file>EDITOR_FILE</ide_opened_file>'),
      ...said('Who rotates it?'),
    ]),
    row('user', said('[Request interrupted by user]')),
    row('attachment', undefined, {
      attachment: {
        type: 'queued_command',
        commandMode: 'prompt',
        prompt: 'Use the staging token',
      },
    }),
    row('attachment', undefined, {
      attachment: {
        type: 'queued_command',
        commandMode: 'task-notification',
        prompt: 'BACKGROUND_TASK',
      },
    }),
    { type: 'ai-title', aiTitle: 'Expired deploy token' },
    // Claude Code names an earlier session here, not this one.
    { type: 'summary', summary: 'OTHER_SESSION', leafUuid: 'turn-99' },
    row('user', 'Does <my-widget> render now?'),
  ];
}

test('a Claude Code session is indexed as what the user and the agent wrote', async () => {
  await withRoot(async ({ root, config }) => {
    const file = `-work-site/${SESSION}.jsonl`;
    await writeRows(path.join(root, file), claudeRows());
    await writeRows(
      path.join(root, `-work-site/${SESSION}/subagents/agent-a4ca75.jsonl`),
      claudeRows().map((row) => ({ ...row, isSidechain: true }))
    );
    await writeFile(path.join(root, '-work-site/notes.jsonl'), '{"a":1}\n');
    await buildBox(config);

    const turns = await indexedTurns(config, file);
    assert.deepEqual(
      turns.map(({ line, body }) => [line, body]),
      [
        [2, 'Why did the nightly deploy fail?'],
        [4, 'The wrangler token has expired.'],
        [14, '/deploy staging'],
        [15, 'Who rotates it?'],
        [17, 'Use the staging token'],
        [21, 'Does <my-widget> render now?'],
      ]
    );
    assert.equal(
      turns[1].text,
      [
        `source: projects/${file}`,
        'locator: lines 4-4',
        'when: 2026-12-25T06:26:03.000Z',
        'agent: claude',
        '',
        'The wrangler token has expired.',
      ].join('\n')
    );
    const all = await indexed(config, 'transcripts');
    assert.equal(all.length, turns.length + 1);
    assert.equal(
      all.find((item) => item.locator === 'lines 1-21').body,
      [
        'agent: claude',
        'title: Expired deploy token',
        'created: 2026-12-25T06:26:01.000Z',
        'updated: 2026-12-25T06:26:17.000Z',
        'cwd: /work/site',
      ].join('\n')
    );
  });
});

test('a title that the user chose wins over a generated one', async () => {
  await withRoot(async ({ root, config }) => {
    await writeRows(path.join(root, `${SESSION}.jsonl`), [
      { type: 'custom-title', customTitle: 'deploy-token' },
      ...claudeRows(),
    ]);
    await buildBox(config);
    const [entry] = (await indexed(config, 'transcripts')).filter((item) =>
      item.body.startsWith('agent: ')
    );
    assert.match(entry.body, /^title: deploy-token$/mu);
  });
});

test('turns that a fork copied are indexed once', async () => {
  await withRoot(async ({ root, config }) => {
    const [, first, , second] = claudeRows();
    const added = {
      ...first,
      uuid: 'fork-turn',
      timestamp: '2026-12-26T08:00:00.000Z',
      message: { role: 'user', content: 'One more question about the token' },
    };
    await writeRows(path.join(root, `${SESSION}.jsonl`), [first, second]);
    await writeRows(path.join(root, `${FORK}.jsonl`), [first, second, added]);
    await buildBox(config);
    assert.equal((await indexedTurns(config, `${SESSION}.jsonl`)).length, 0);
    assert.deepEqual(
      (await indexedTurns(config, `${FORK}.jsonl`)).map((turn) => turn.body),
      [
        'Why did the nightly deploy fail?',
        'The wrangler token has expired.',
        'One more question about the token',
      ]
    );
  });
});

test('a session is read past its tool results, up to the file limit', async () => {
  await withRoot(async ({ root, config }) => {
    const file = path.join(root, `${SESSION}.jsonl`);
    const [, first, , second] = claudeRows();
    const output = 'é\u2028'.repeat(2_000_000);
    await writeRows(file, [
      first,
      {
        ...first,
        message: { content: [{ type: 'tool_result', content: output }] },
      },
      second,
    ]);
    await truncate(file, FILE_CAP);
    await appendFile(
      file,
      `\n${JSON.stringify({ ...second, uuid: 'past-the-limit' })}\n`
    );
    await buildBox(config);
    assert.deepEqual(
      (await indexedTurns(config, file)).map((turn) => [turn.line, turn.body]),
      [
        [1, 'Why did the nightly deploy fail?'],
        [3, 'The wrangler token has expired.'],
      ]
    );
  });
});

test('a new turn makes the image stale, other rows do not', async () => {
  await withRoot(async ({ root, config }) => {
    const file = path.join(root, `${SESSION}.jsonl`);
    const rows = claudeRows();
    await writeRows(file, rows);
    await buildBox(config);
    const stale = async () => (await boxStatus(config))[0].stale;
    assert.equal(await stale(), false);
    await appendFile(file, `${JSON.stringify(rows[5])}\n{"type":"user","mes`);
    assert.equal(await stale(), false);
    await appendFile(
      file,
      `sage":{"content":"Thanks"},"uuid":"last","timestamp":"2026-12-25T07:00:00.000Z"}\n`
    );
    assert.equal(await stale(), true);
  });
});

/** Rows as Codex writes them, with the fields that Box reads. */
function codexRows() {
  let second = 0;
  const row = (type, payload) => {
    second += 1;
    const seconds = String(second).padStart(2, '0');
    return { timestamp: `2026-12-25T06:55:${seconds}.000Z`, type, payload };
  };
  const event = (type, fields) => row('event_msg', { type, ...fields });
  const item = (type, fields) =>
    event('item_completed', {
      item: { type, id: `item-${second}`, ...fields },
    });
  const context = (role, value) =>
    row('response_item', {
      type: 'message',
      role,
      content: [{ type: 'input_text', text: value }],
    });
  return [
    row('session_meta', { id: SESSION, cwd: '/work/site', source: 'cli' }),
    context('developer', 'DEVELOPER_PROMPT'),
    context('user', '# AGENTS.md instructions for /work/site'),
    context('user', 'Why did the nightly deploy fail?'),
    // Up to 2026: one event for each message.
    event('user_message', { message: 'Why did the nightly deploy fail?' }),
    event('agent_reasoning', { text: 'REASONING' }),
    event('agent_message', { message: 'The wrangler token has expired.' }),
    row('response_item', { type: 'function_call', arguments: 'TOOL_CALL' }),
    row('response_item', { type: 'function_call_output', output: 'OUTPUT' }),
    event('user_message', {
      message:
        '# Context from my IDE setup:\n\n## Active file: EDITOR_FILE\n\n## My request for Codex:\nWho rotates it?\n',
    }),
    event('user_message', {
      message: '<environment_context>\n  ENV\n</environment_context>',
    }),
    // Later: one event for each item. The two spellings of "text" are real.
    item('UserMessage', {
      content: [
        { type: 'image', image_url: 'IMAGE' },
        { type: 'text', text: 'Plan the rotation' },
      ],
    }),
    item('Reasoning', { summary_text: ['REASONING'] }),
    item('CommandExecution', { aggregated_output: 'OUTPUT' }),
    item('Plan', { text: '1. Create a token\n2. Update the secret' }),
    item('AgentMessage', {
      content: [{ type: 'Text', text: 'The plan has two steps.' }],
    }),
    event('task_complete', { last_agent_message: 'The plan has two steps.' }),
  ];
}

const rollout = (id) => `2026/12/25/rollout-2026-12-25T06-55-01-${id}.jsonl`;

test('a Codex session is indexed as what the user and the agent wrote', async () => {
  await withRoot(async ({ root, config }) => {
    const file = rollout(SESSION);
    await writeRows(path.join(root, file), codexRows());
    await buildBox(config);

    const turns = await indexedTurns(config, file);
    assert.deepEqual(
      turns.map(({ line, body }) => [line, body]),
      [
        [5, 'Why did the nightly deploy fail?'],
        [7, 'The wrangler token has expired.'],
        [10, 'Who rotates it?'],
        [12, 'Plan the rotation'],
        [15, '1. Create a token\n2. Update the secret'],
        [16, 'The plan has two steps.'],
      ]
    );
    assert.equal(
      turns[1].text,
      [
        `source: projects/${file}`,
        'locator: lines 7-7',
        'when: 2026-12-25T06:55:07.000Z',
        'agent: codex',
        '',
        'The wrangler token has expired.',
      ].join('\n')
    );
    const all = await indexed(config, 'transcripts');
    assert.equal(all.length, turns.length + 1);
    assert.equal(
      all.find((entry) => entry.locator === 'lines 1-16').body,
      [
        'agent: codex',
        'created: 2026-12-25T06:55:05.000Z',
        'updated: 2026-12-25T06:55:16.000Z',
        'cwd: /work/site',
      ].join('\n')
    );
  });
});

test('Codex subagents are left out, sessions of other apps are kept', async () => {
  await withRoot(async ({ root, config }) => {
    const [meta, ...rows] = codexRows();
    const withSource = (id, source) =>
      writeRows(path.join(root, rollout(id)), [
        { ...meta, payload: { ...meta.payload, id, source } },
        ...rows,
      ]);
    await withSource('review', { subagent: 'review' });
    await withSource('memory', { internal: 'memory_consolidation' });
    await withSource('desktop', { custom: 'desktop' });
    await buildBox(config);
    const entries = await indexed(config, 'transcripts');
    assert.deepEqual(
      [...new Set(entries.map((entry) => entry.path))],
      [`projects/${rollout('desktop')}`]
    );
  });
});

test('turns that a Codex fork copied stay with the first session', async () => {
  await withRoot(async ({ root, config }) => {
    const [meta, , , , asked, , answered] = codexRows();
    const at = (row, time) => ({ ...row, timestamp: time });
    const next = (message, time) =>
      at({ ...asked, payload: { type: 'user_message', message } }, time);
    await writeRows(path.join(root, rollout(SESSION)), [
      meta,
      asked,
      answered,
      next('Thanks', '2026-12-25T07:00:00.000Z'),
    ]);
    // A copy has the time of the fork, and no id.
    const forked = '2026-12-26T08:00:00.000Z';
    await writeRows(path.join(root, rollout(FORK)), [
      at({ ...meta, payload: { ...meta.payload, id: FORK } }, forked),
      at(meta, forked),
      at(asked, forked),
      at(answered, forked),
      next('Rotate it now', '2026-12-26T08:01:00.000Z'),
    ]);
    await buildBox(config);
    const turnsOf = async (id) =>
      (await indexedTurns(config, rollout(id))).map((turn) => turn.body);
    assert.deepEqual(await turnsOf(SESSION), [
      'Why did the nightly deploy fail?',
      'The wrangler token has expired.',
      'Thanks',
    ]);
    assert.deepEqual(await turnsOf(FORK), ['Rotate it now']);
  });
});

test('a session that Codex imported has no tool calls', async () => {
  await withRoot(async ({ root, config }) => {
    const [meta, , , , asked, , answered] = codexRows();
    const say = (row, message) => ({
      ...row,
      payload: { ...row.payload, message },
    });
    await writeRows(path.join(root, rollout(SESSION)), [
      meta,
      say(
        asked,
        '<command-name>/clear</command-name>\n<command-args></command-args>'
      ),
      asked,
      say(answered, '[external_agent_tool_call: Bash]\ncommand: TOOL_CALL'),
      say(answered, '[external_agent_tool_result]\nOUTPUT'),
      say(answered, '[external_agent_tool_result: error]\nOUTPUT'),
      answered,
      say(answered, '<EXTERNAL SESSION IMPORTED>'),
    ]);
    await buildBox(config);
    assert.deepEqual(
      (await indexedTurns(config, rollout(SESSION))).map((turn) => turn.line),
      [3, 7]
    );
  });
});

test('Claude Code memory notes are indexed and their index file is not', async () => {
  await withRoot(async ({ root, config }) => {
    const memory = path.join(root, '-work-site', 'memory');
    await mkdir(memory, { recursive: true });
    await writeFile(path.join(memory, 'MEMORY.md'), 'MEMORY_INDEX\n');
    await writeFile(
      path.join(memory, 'deploy-target.md'),
      'Staging deploys from the main branch.\n'
    );
    await writeFile(path.join(root, '-work-site', 'other.md'), 'OTHER\n');
    await buildBox(config);
    assert.deepEqual(
      (await indexed(config, 'memory')).map((item) => [item.path, item.body]),
      [
        [
          'projects/-work-site/memory/deploy-target.md',
          'Staging deploys from the main branch.',
        ],
      ]
    );
  });
});
