import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  generateText,
  isStepCount,
  readUIMessageStream,
  streamText,
  toUIMessageStream,
  tool,
  wrapLanguageModel,
} from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import * as z from 'zod/v4';
import { knoloMiddleware } from '../dist/index.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal: 'mcp:reader',
    kind: 'chunk',
  })),
};
const annual =
  'source: policy.md\nlocator: lines 1-3\n\nAnnual refunds are available within 30 days.';
const monthly =
  '# Monthly plans\n\nMonthly refunds are available within 14 days.';

const legal = `Refunds need a written request. ${'It is kept. '.repeat(20)}`;

async function fixture(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-middleware-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const mount = async (id, texts) => {
    const image = createKnowledgeImageV5({
      policy,
      objects: texts.map((text) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: {},
      })),
    });
    const imagePath = path.join(root, `${id}.v5`);
    await writeFile(imagePath, image.bytes);
    return {
      id,
      path: imagePath,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['mcp'],
      principal: 'mcp:reader',
    };
  };
  return {
    auditDir: path.join(root, 'audit'),
    mounts: [
      await mount('support', [annual, monthly]),
      await mount('legal', [legal]),
    ],
    ...overrides,
  };
}

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const stop = { unified: 'stop', raw: 'stop' };

function generateModel(...replies) {
  const answers = replies.length ? replies : [{ type: 'text', text: 'ok' }];
  return new MockLanguageModelV4({
    doGenerate: answers.map((part) => ({
      content: [part],
      finishReason:
        part.type === 'tool-call'
          ? { unified: 'tool-calls', raw: 'tool_calls' }
          : stop,
      usage,
      warnings: [],
    })),
  });
}

const userText = (prompt) =>
  prompt
    .findLast((message) => message.role === 'user')
    .content.map((part) => part.text);

test('a question reaches the model with numbered passages, and the result names them', async (t) => {
  const config = await fixture(t);
  const inner = generateModel({ type: 'text', text: 'Within 30 days [1].' });
  const model = wrapLanguageModel({
    model: inner,
    middleware: await knoloMiddleware(config, { imageIds: ['support'] }),
  });
  const result = await generateText({
    model,
    instructions: 'Be brief.',
    prompt: 'When are annual refunds available?',
  });

  const { prompt } = inner.doGenerateCalls[0];
  assert.deepEqual(prompt[0], { role: 'system', content: 'Be brief.' });
  const [passages, question] = userText(prompt);
  assert.equal(question, 'When are annual refunds available?');
  assert.ok(passages.includes(`<passage id="1">\n${annual}\n</passage>`));
  assert.ok(passages.includes(`<passage id="2">\n${monthly}\n</passage>`));

  assert.equal(result.text, 'Within 30 days [1].');
  assert.deepEqual(
    result.sources.map(({ title }) => title),
    ['policy.md', 'Monthly plans']
  );
  const [source] = result.sources;
  const { receiptId } = source.providerMetadata.knolo;
  assert.equal(source.sourceType, 'document');
  assert.equal(source.id, `${receiptId}-1`);
  const receipt = JSON.parse(
    await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
  );
  assert.equal(receipt.query, 'When are annual refunds available? OR');
  assert.deepEqual(source.providerMetadata.knolo, {
    passage: 1,
    imageId: 'support',
    objectId: receipt.returned[0].objectId,
    stateRoot: config.mounts[0].stateRoot,
    receiptId,
    start: 0,
    end: annual.length,
    match: 'any',
  });
});

test('a stream reports the sources before the answer, up to the chat message', async (t) => {
  const inner = new MockLanguageModelV4({
    doStream: {
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: '1' },
          { type: 'text-delta', id: '1', delta: 'Within 30 days [1].' },
          { type: 'text-end', id: '1' },
          { type: 'finish', finishReason: stop, usage },
        ],
      }),
    },
  });
  const result = streamText({
    model: wrapLanguageModel({
      model: inner,
      middleware: await knoloMiddleware(await fixture(t), { limit: 1 }),
    }),
    prompt: 'annual refunds',
  });
  let message;
  for await (message of readUIMessageStream({
    stream: toUIMessageStream({ stream: result.stream, sendSources: true }),
  }));
  assert.deepEqual(
    message.parts.map((part) => part.title ?? part.text ?? part.type),
    ['step-start', 'policy.md', legal.slice(0, 100), 'Within 30 days [1].']
  );
  assert.equal(message.parts[1].providerMetadata.knolo.imageId, 'support');
});

test('a tool loop keeps the passages in every call and reports them once', async (t) => {
  const inner = generateModel(
    { type: 'tool-call', toolCallId: 'c1', toolName: 'today', input: '{}' },
    { type: 'text', text: 'ok' }
  );
  const result = await generateText({
    model: wrapLanguageModel({
      model: inner,
      middleware: await knoloMiddleware(await fixture(t)),
    }),
    tools: {
      today: tool({ inputSchema: z.object({}), execute: () => '2026-01-01' }),
    },
    prompt: 'annual refunds',
    stopWhen: isStepCount(3),
  });
  const [first, second] = inner.doGenerateCalls.map((call) => call.prompt);
  assert.equal(second.at(-1).role, 'tool');
  assert.deepEqual(userText(second), userText(first));
  assert.equal(result.sources.length, 3);
});

async function ask(middleware, messages) {
  const inner = generateModel();
  const model = wrapLanguageModel({ model: inner, middleware });
  const { sources } = await generateText({ model, messages });
  return { sources, content: userText(inner.doGenerateCalls[0].prompt) };
}

const user = (content) => ({ role: 'user', content });

test('only the last user message is searched', async (t) => {
  const config = await fixture(t);
  const middleware = await knoloMiddleware(config, { imageIds: ['support'] });
  const { sources } = await ask(middleware, [
    user('annual refunds'),
    { role: 'assistant', content: 'Within 30 days.' },
    user('and monthly?'),
  ]);
  assert.deepEqual(
    sources.map(({ title }) => title),
    ['Monthly plans']
  );

  const receipts = async () => (await readdir(config.auditDir)).length;
  assert.equal(await receipts(), 1);
  const unmatched = await ask(middleware, [user('shipping')]);
  assert.deepEqual(unmatched, { sources: [], content: ['shipping'] });
  assert.equal(await receipts(), 2);
  const blank = await ask(middleware, [user(' " ')]);
  assert.deepEqual(blank, { sources: [], content: [' " '] });
  assert.equal(await receipts(), 2);
});

test('a message is searched as plain text, up to a limit', async (t) => {
  for (const [maxQueryBytes, limit] of [
    [4096, 512],
    [64, 64],
  ]) {
    const config = await fixture(t, { maxQueryBytes });
    const middleware = await knoloMiddleware(config, { imageIds: ['support'] });
    // A lone quote or a backslash in quotes is an error in a knolo_search query.
    for (const text of [
      'annual refunds for a 27" screen',
      'annual refunds from "C:\\invoices"',
      `annual refunds ${'log line '.repeat(500)}`,
      `annual refunds ${'\ufdfa'.repeat(500)}`,
    ]) {
      const { sources, content } = await ask(middleware, [user(text)]);
      const [{ title, providerMetadata }] = sources;
      assert.equal(title, 'policy.md');
      assert.equal(content.at(-1), text);
      const { query } = JSON.parse(
        await readFile(
          path.join(
            config.auditDir,
            `${providerMetadata.knolo.receiptId}.json`
          ),
          'utf8'
        )
      );
      assert.ok(Buffer.byteLength(query) <= limit);
    }
  }
});

test('a failed search stops the call before the model', async (t) => {
  const config = await fixture(t);
  await assert.rejects(
    knoloMiddleware({
      ...config,
      mounts: [{ ...config.mounts[0], sha256: '0'.repeat(64) }],
    }),
    /^Error: IMAGE_INVALID: /
  );
  await writeFile(config.auditDir, 'not a folder');
  const inner = generateModel();
  await assert.rejects(
    generateText({
      model: wrapLanguageModel({
        model: inner,
        middleware: await knoloMiddleware(config),
      }),
      prompt: 'annual refunds',
    }),
    /^Error: AUDIT_UNAVAILABLE: /
  );
  assert.equal(inner.doGenerateCalls.length, 0);
});
