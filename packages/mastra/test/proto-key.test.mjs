import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { knoloMastraTools } from '../dist/index.js';

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createToolsFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-proto-'));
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
    actor: 'test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Alpha policy clause'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'image.v5');
  await writeFile(imagePath, image.bytes);

  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));

  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { alpha: {} },
      evidence: { e1: { source: 'policy.md' } },
      relations: [],
      bindings: [{ concept: 'alpha', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    }),
    'json'
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphPath = path.join(root, 'graph.kar.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(graphPath, graphBytes);

  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'policy',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kite: {},
        kar: { graphPath, graphSha256: hash(graphBytes) },
      },
    ],
  };
  return { root, tools: await knoloMastraTools(config) };
}

test('Mastra KITE, KAR, and Cortex input schemas reject own __proto__ properties', async () => {
  const { root, tools } = await createToolsFixture();
  try {
    const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');

    assert.equal(
      tools.knolo_kite_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        contract: poisoned,
        rules: { ok: 1 },
      }).success,
      false
    );
    assert.equal(
      tools.knolo_kite_verify.inputSchema.safeParse({
        mountId: 'policy',
        contract: { ok: 1 },
        rules: { ok: 1 },
        certificate: poisoned,
      }).success,
      false
    );
    assert.equal(
      tools.knolo_kar_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: poisoned,
      }).success,
      false
    );
    assert.equal(
      tools.knolo_kar_verify.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: { ok: 1 },
        result: poisoned,
      }).success,
      false
    );
    assert.equal(
      tools.knolo_cortex_verify.inputSchema.safeParse({
        mountId: 'policy',
        answer: poisoned,
      }).success,
      false
    );

    assert.equal(
      tools.knolo_kite_verify.inputSchema.safeParse({
        mountId: 'policy',
        contract: { ok: 1 },
        rules: { ok: 1 },
        certificate: { ok: 1 },
      }).success,
      true
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
