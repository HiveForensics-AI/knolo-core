import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Agent, Runner, Usage } from '@openai/agents';
import { knoloTools } from '../dist/index.js';

const passage = 'Annual enterprise refunds are available within 30 days.';

test('an Agent run calls knolo_search and gets the passage back', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-agent-run-'));
  t.after(() => rm(root, { recursive: true, force: true }));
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
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(passage), meta: {} },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));

  // A scripted model: the first turn asks for a search, the second answers.
  const requests = [];
  const model = {
    async getResponse(request) {
      requests.push(request);
      const output =
        requests.length === 1
          ? {
              type: 'function_call',
              callId: 'call-1',
              name: 'knolo_search',
              status: 'completed',
              arguments: JSON.stringify({ query: 'enterprise refunds' }),
            }
          : {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: '30 days' }],
            };
      return { usage: new Usage(), output: [output] };
    },
  };
  const agent = new Agent({
    name: 'Support',
    model,
    tools: Object.values(
      await knoloTools({
        agentId: 'mcp',
        auditDir: path.join(root, 'audit'),
        mounts: [
          {
            id: 'support-policy',
            path: imagePath,
            sha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['mcp'],
            principal: 'mcp:reader',
          },
        ],
      })
    ),
  });

  const result = await new Runner({ tracingDisabled: true }).run(
    agent,
    'How long do refunds take?'
  );

  assert.equal(result.finalOutput, '30 days');
  assert.deepEqual(requests[0].tools.map((tool) => tool.name).sort(), [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  const toolResult = requests[1].input.find(
    (item) => item.type === 'function_call_result'
  );
  assert.equal(toolResult.callId, 'call-1');
  assert.ok(JSON.stringify(toolResult.output).includes(passage));
});
