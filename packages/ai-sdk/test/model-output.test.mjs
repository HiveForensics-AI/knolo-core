import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { generateText, isStepCount } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { knoloTools } from '../dist/index.js';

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

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-model-output-'));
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
      await mount('support', [
        'Annual refunds are available within 30 days.',
        'Monthly refunds are available within 14 days.',
      ]),
      await mount('legal', ['Refunds need a written request.']),
    ],
  };
}

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

function toolCall(toolCallId, toolName, input) {
  return {
    content: [
      {
        type: 'tool-call',
        toolCallId,
        toolName,
        input: JSON.stringify(input),
      },
    ],
    finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
    usage,
    warnings: [],
  };
}

test('the model reads each root once and the app keeps the full result', async (t) => {
  const tools = await knoloTools(await fixture(t));
  const seen = [];
  const model = new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      const read = prompt.at(-1).content[0].output?.value;
      if (!read) return toolCall('c1', 'knolo_search', { query: 'refunds' });
      seen.push(read);
      if (seen.length === 1) {
        // Everything knolo_get asks for comes from what the model was given.
        const { imageId, objectId } = read.hits[0];
        const { stateRoot } = read.receipts.find(
          (receipt) => receipt.imageId === imageId
        );
        return toolCall('c2', 'knolo_get', { imageId, objectId, stateRoot });
      }
      return {
        content: [{ type: 'text', text: 'done' }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        warnings: [],
      };
    },
  });
  const result = await generateText({
    model,
    tools,
    prompt: 'When can I get a refund?',
    stopWhen: isStepCount(5),
  });

  const full = result.steps[0].toolResults[0].output;
  assert.equal(full.hits.length, 3);
  for (const hit of full.hits) {
    const receipt = full.receipts.find((r) => r.imageId === hit.imageId);
    assert.equal(hit.planRoot, receipt.planRoot);
    assert.equal(hit.resultRoot, receipt.resultRoot);
    assert.equal(hit.receiptId, receipt.receiptId);
  }

  assert.deepEqual(seen[0], {
    version: 1,
    hits: full.hits.map(({ imageId, objectId, kind, excerpt, start, end }) => ({
      imageId,
      objectId,
      kind,
      excerpt,
      start,
      end,
    })),
    receipts: full.receipts.map(({ imageId, receiptId, stateRoot, match }) => ({
      imageId,
      receiptId,
      stateRoot,
      match,
    })),
  });
  assert.equal(seen[1].content, full.hits[0].excerpt);
  assert.equal(result.text, 'done');
});

test('a search without hits still names its receipt', async (t) => {
  const tools = await knoloTools(await fixture(t));
  const output = await tools.knolo_search.execute(
    { query: 'shipping', imageIds: ['legal'] },
    { toolCallId: 'c1', messages: [] }
  );
  const { type, value } = tools.knolo_search.toModelOutput({ output });
  assert.equal(type, 'json');
  assert.deepEqual(value.hits, []);
  assert.deepEqual(value.receipts, [
    {
      imageId: 'legal',
      receiptId: output.receipts[0].receiptId,
      stateRoot: output.receipts[0].stateRoot,
      match: 'none',
    },
  ]);
});
