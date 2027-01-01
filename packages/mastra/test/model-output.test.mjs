import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Agent } from '@mastra/core/agent';
import { knoloMastraTools } from '../dist/index.js';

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

function scriptedModel(reply) {
  return {
    specificationVersion: 'v3',
    provider: 'test',
    modelId: 'scripted',
    supportedUrls: {},
    doStream: () => assert.fail('generate does not stream'),
    doGenerate: async ({ prompt }) => {
      const part = reply(prompt.at(-1).content[0].output?.value);
      const [unified, raw] = part.toolName
        ? ['tool-calls', 'tool_calls']
        : ['stop', 'stop'];
      return {
        content: [part],
        finishReason: { unified, raw },
        usage,
        warnings: [],
      };
    },
  };
}

function toolCall(toolCallId, toolName, input) {
  return {
    type: 'tool-call',
    toolCallId,
    toolName,
    input: JSON.stringify(input),
  };
}

test('the model reads each root once and the app keeps the full result', async (t) => {
  const tools = await knoloMastraTools(await fixture(t));
  const seen = [];
  const agent = new Agent({
    id: 'support',
    name: 'support',
    instructions: 'Answer from the tools.',
    tools,
    model: scriptedModel((read) => {
      if (!read) return toolCall('c1', 'knolo_search', { query: 'refunds' });
      seen.push(read);
      if (seen.length > 1) return { type: 'text', text: 'done' };
      // Everything knolo_get asks for comes from what the model was given.
      const { imageId, objectId } = read.hits[0];
      const { stateRoot } = read.receipts.find((r) => r.imageId === imageId);
      return toolCall('c2', 'knolo_get', { imageId, objectId, stateRoot });
    }),
  });
  const result = await agent.generate('When can I get a refund?');

  const full = result.toolResults[0].payload.result;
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
