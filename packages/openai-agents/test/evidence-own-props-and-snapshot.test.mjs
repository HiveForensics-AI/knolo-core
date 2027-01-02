import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { KnoloPluginError } from '@knolo/tools';
import {
  assertPlanSize,
  evaluateEvidence,
  MAX_KAR_PLAN_BYTES,
  snapshotJsonObject,
  verifyCortexEvidence,
  verifyEvidence,
} from '../dist/evidence.js';
import { knoloTools } from '../dist/index.js';

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createToolsFixture() {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-hardening-')
  );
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
    })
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
  return { root, tools: await knoloTools(config) };
}

test('assertPlanSize and snapshotJsonObject reject exotics, own __proto__, custom toJSON, and revoked proxies', () => {
  const circular = {};
  circular.self = circular;

  const strippedError = new Error('boom');
  Object.setPrototypeOf(strippedError, null);

  const strippedPromise = Promise.resolve(1);
  Object.setPrototypeOf(strippedPromise, null);

  const strippedMap = new Map([['a', 1]]);
  Object.setPrototypeOf(strippedMap, null);

  const strippedSet = new Set([1]);
  Object.setPrototypeOf(strippedSet, null);

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);

  const spoofedTag = {};
  Object.defineProperty(spoofedTag, Symbol.toStringTag, { value: 'Error' });

  const sparse = [1];
  sparse.length = 3;

  const { proxy: revokedProxy, revoke } = Proxy.revocable({ ok: 1 }, {});
  revoke();

  const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');

  for (const bad of [
    circular,
    { id: 1n },
    undefined,
    new Error('err'),
    strippedError,
    strippedPromise,
    strippedMap,
    strippedSet,
    strippedDate,
    { nested: strippedPromise },
    { nested: strippedMap },
    spoofedTag,
    new Date(),
    new RegExp('a'),
    new Map(),
    new Set(),
    new Uint8Array([1, 2]),
    { nested: sparse },
    { toJSON: () => ({ tiny: true }) },
    revokedProxy,
    poisoned,
    { nested: poisoned },
  ]) {
    assert.throws(
      () => assertPlanSize(bad),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
    assert.throws(
      () => snapshotJsonObject(bad, 'payload'),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }

  assert.doesNotThrow(() => assertPlanSize({ kind: 'kar', claims: [] }));
});

test('verifyCortexEvidence ignores inherited graph-binding fields, binds own knowledgeRoot, and snapshots getters once', async () => {
  const pinnedSha = 'c'.repeat(64);
  const graphs = new Map([
    [
      'docs',
      {
        graphSha256: pinnedSha,
        graph: { version: 'kar-1', nodes: [], edges: [] },
      },
    ],
  ]);

  const recorded = [];
  const service = {
    readAuthorizedMount() {
      return {
        id: 'docs',
        byteSha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        image: { bytes: new Uint8Array([1, 2, 3]) },
      };
    },
    async writeEvidenceReceipt(record) {
      recorded.push(record);
      return { receiptId: `er_${recorded.length}` };
    },
  };

  const inheritedProto = {
    karEvaluations: [{ claimId: 'c1' }],
    image: { knowledgeRoot: 'sha256-inherited' },
    question: 'inherited question',
  };
  const inheritedAnswer = Object.create(inheritedProto);
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: inheritedAnswer,
  });
  assert.equal(recorded[0].graphSha256, null);

  const ownAnswer = {
    image: { knowledgeRoot: 'sha256-own' },
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: ownAnswer,
  });
  assert.equal(recorded[1].graphSha256, pinnedSha);

  let imageReads = 0;
  const toctouAnswer = {
    get image() {
      imageReads += 1;
      return imageReads === 1
        ? { knowledgeRoot: 'sha256-first' }
        : { knowledgeRoot: 'sha256-second' };
    },
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: toctouAnswer,
  });
  assert.equal(imageReads, 1);
  assert.equal(recorded[2].graphSha256, pinnedSha);
});

test('evaluateEvidence and verifyEvidence snapshot plan getters once before KAR size checks', async () => {
  let reads = 0;
  const mutatingPlan = {
    get payload() {
      reads += 1;
      return reads === 1 ? 'small' : 'x'.repeat(MAX_KAR_PLAN_BYTES + 10);
    },
  };
  const graphs = new Map([
    [
      'docs',
      {
        graphSha256: 'c'.repeat(64),
        graph: { version: 'kar-1', nodes: [], edges: [] },
        session: {},
      },
    ],
  ]);
  const service = {
    readAuthorizedMount() {
      return {
        id: 'docs',
        byteSha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        image: { bytes: new Uint8Array([1, 2, 3]) },
      };
    },
    async writeEvidenceReceipt() {
      return { receiptId: 'er_1' };
    },
  };

  // verifyEvidence / evaluateEvidence snapshot plan once, so getter is read once
  // and core sees the exact 'small' snapshot (failing KAR schema validation, not TOCTOU).
  await assert.rejects(() =>
    evaluateEvidence({
      service,
      graphs,
      caller: { agentId: 'a1' },
      mountId: 'docs',
      proposition: 'p',
      plan: mutatingPlan,
    })
  );
  assert.equal(reads, 1);

  reads = 0;
  const verdict = await verifyEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    proposition: 'p',
    plan: mutatingPlan,
    result: { ok: true },
  });
  assert.equal(verdict.ok, false);
  assert.equal(reads, 1);
});

test('OpenAI Agents KITE, KAR, and Cortex tools reject own __proto__ payloads', async () => {
  const { root, tools } = await createToolsFixture();
  try {
    const poisoned = '{"__proto__":{"tampered":true},"ok":1}';

    const kiteEval = await tools.knolo_kite_evaluate.invoke(
      {},
      `{"mountId":"policy","contract":${poisoned},"rules":{"ok":1}}`
    );
    assert.match(String(kiteEval), /^QUERY_INVALID: /);

    const kiteVerify = await tools.knolo_kite_verify.invoke(
      {},
      `{"mountId":"policy","contract":{"ok":1},"rules":{"ok":1},"certificate":${poisoned}}`
    );
    assert.match(String(kiteVerify), /^QUERY_INVALID: /);

    const karEval = await tools.knolo_kar_evaluate.invoke(
      {},
      `{"mountId":"policy","proposition":"alpha","plan":${poisoned}}`
    );
    assert.match(String(karEval), /^QUERY_INVALID: /);

    const karVerify = await tools.knolo_kar_verify.invoke(
      {},
      `{"mountId":"policy","proposition":"alpha","plan":{"ok":1},"result":${poisoned}}`
    );
    assert.match(String(karVerify), /^QUERY_INVALID: /);

    const cortexVerify = await tools.knolo_cortex_verify.invoke(
      {},
      `{"mountId":"policy","answer":${poisoned}}`
    );
    assert.match(String(cortexVerify), /^QUERY_INVALID: /);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
