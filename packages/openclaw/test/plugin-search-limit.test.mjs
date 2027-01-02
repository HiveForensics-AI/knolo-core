import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

// The OpenClaw host SDK is a peer dependency and is not installed here.
// defineToolPlugin returns the plugin definition, so a stub is enough to load
// the real tool factories from dist/plugin.js.
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, next) {
      if (specifier === 'openclaw/plugin-sdk/tool-plugin') {
        return {
          url: 'data:text/javascript,export function defineToolPlugin(definition) { return definition; }',
          shortCircuit: true,
        };
      }
      return next(specifier, context);
    }
  `)}`
);
const { default: plugin } = await import('../dist/plugin.js');

const encoder = new TextEncoder();

async function searchTool(t, extraConfig = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-openclaw-limit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'openclaw:support-agent',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: Array.from({ length: 12 }, (_, index) => ({
      kind: 'chunk',
      bytes: encoder.encode(`refund rule number ${index}`),
      meta: {},
    })),
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const pluginConfig = {
    mounts: [
      {
        id: 'support-policy',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['support-agent'],
        principal: 'openclaw:support-agent',
      },
    ],
    auditDir: path.join(root, 'audit'),
    ...extraConfig,
  };
  const definition = plugin
    .tools((tool) => tool)
    .find((tool) => tool.name === 'knolo_search');
  return definition.factory({
    api: { pluginConfig },
    toolContext: {
      memoryAudience: { agentId: 'support-agent', sessionId: 'session-1' },
      assertInvocationCurrent() {},
    },
  });
}

test('knolo_search lowers a limit above the default maxHits instead of failing', async (t) => {
  const search = await searchTool(t);
  for (const limit of [9, 20, 1000]) {
    const result = await search.execute('call-1', { query: 'refund', limit });
    assert.equal(result.details.hits.length, 8, `limit ${limit}`);
  }
  const smaller = await search.execute('call-2', { query: 'refund', limit: 3 });
  assert.equal(smaller.details.hits.length, 3);
  const omitted = await search.execute('call-3', { query: 'refund' });
  assert.equal(omitted.details.hits.length, 8);
});

test('knolo_search lowers a limit to a configured maxHits', async (t) => {
  const search = await searchTool(t, { maxHits: 5 });
  const result = await search.execute('call-1', { query: 'refund', limit: 6 });
  assert.equal(result.details.hits.length, 5);
});
