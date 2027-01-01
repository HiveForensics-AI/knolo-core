import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { askCortex, createCortexSession } from '@knolo/core/cortex';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../dist/index.js';

const encoder = new TextEncoder();

const supportSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;

function makeSupportPlan() {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'evidence' }],
    },
    frontierMap: { permits: 'F_S' },
    depth: 2,
    cardinalityBound: 8,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 1000,
    },
    lexical: null,
  };
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function evidenceReceiptFiles(auditDir) {
  try {
    return (await readdir(auditDir)).filter((name) => name.startsWith('er_'));
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
}

test('knolo_cortex_verify fails closed with IMAGE_UNAVAILABLE and writes no receipt when a graph-bound trace targets an unpinned mount', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-mcp-cortex-unpinned-'));
  const policy = { version: 1, default: 'allow', rules: [] };
  const image = createKnowledgeImageV5({
    actor: 'cortex-unpinned-graph-test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(supportSource);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);

  const imgPath = join(root, 'support.v5');
  const polPath = join(root, 'policy.json');
  const graphPath = join(root, 'support.kar.json');
  const auditDir = join(root, 'audit');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imgPath, image.bytes);
  await writeFile(polPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  // Both mounts expose the exact same Knowledge Image bytes, but only 'support'
  // pins the KAR graph while 'support-unpinned' omits a kar block.
  const { server } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'support',
        path: imgPath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath: polPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kar: { graphPath, graphSha256: sha256(graphBytes) },
      },
      {
        id: 'support-unpinned',
        path: imgPath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath: polPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });

  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: 'cortex-unpinned-graph-test',
    version: '1.0.0',
  });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const call = (name, args) => client.callTool({ name, arguments: args });

  try {
    const proposition = 'What evidence supports cancellation?';

    // 1. Trace from a graph-bound session without KAR evaluations (binds via image.knowledgeRoot).
    const boundFindSession = await createCortexSession({
      image: image.bytes,
      graph: compiled.sidecar,
    });
    const boundFindTrace = await askCortex(boundFindSession, {
      question: proposition,
      mode: 'find_relevant',
    });
    assert.equal(boundFindTrace.karEvaluations, undefined);
    assert.equal(typeof boundFindTrace.image.knowledgeRoot, 'string');

    const beforeBound = (await evidenceReceiptFiles(auditDir)).length;
    const unpinnedBoundRes = await call('knolo_cortex_verify', {
      mountId: 'support-unpinned',
      answer: boundFindTrace,
    });
    assert.equal(unpinnedBoundRes.isError, true);
    assert.equal(unpinnedBoundRes.structuredContent, undefined);
    assert.match(
      unpinnedBoundRes.content[0].text,
      /^IMAGE_UNAVAILABLE: Mount support-unpinned has no pinned KAR graph\./
    );
    assert.equal((await evidenceReceiptFiles(auditDir)).length, beforeBound);

    // 2. Trace with explicit karEvaluations (prove_or_abstain) also fails closed on the unpinned mount.
    const proveSession = await createCortexSession({
      image: image.bytes,
      graph: compiled.sidecar,
      plan: makeSupportPlan(),
    });
    const proveTrace = await askCortex(proveSession, {
      question: proposition,
      mode: 'prove_or_abstain',
    });
    assert.ok(
      Array.isArray(proveTrace.karEvaluations) &&
        proveTrace.karEvaluations.length > 0
    );

    const unpinnedProveRes = await call('knolo_cortex_verify', {
      mountId: 'support-unpinned',
      answer: proveTrace,
    });
    assert.equal(unpinnedProveRes.isError, true);
    assert.equal(unpinnedProveRes.structuredContent, undefined);
    assert.match(
      unpinnedProveRes.content[0].text,
      /^IMAGE_UNAVAILABLE: Mount support-unpinned has no pinned KAR graph\./
    );
    assert.equal((await evidenceReceiptFiles(auditDir)).length, beforeBound);

    // Even if image.knowledgeRoot is stripped while karEvaluations remains non-empty,
    // bindsGraph(answer) is still true and must fail closed with IMAGE_UNAVAILABLE.
    const strippedRootTrace = structuredClone(proveTrace);
    delete strippedRootTrace.image.knowledgeRoot;
    const unpinnedStrippedRes = await call('knolo_cortex_verify', {
      mountId: 'support-unpinned',
      answer: strippedRootTrace,
    });
    assert.equal(unpinnedStrippedRes.isError, true);
    assert.equal(unpinnedStrippedRes.structuredContent, undefined);
    assert.match(
      unpinnedStrippedRes.content[0].text,
      /^IMAGE_UNAVAILABLE: Mount support-unpinned has no pinned KAR graph\./
    );
    assert.equal((await evidenceReceiptFiles(auditDir)).length, beforeBound);

    // 3. The same graph-bound traces verify cleanly on the KAR-pinned mount.
    const pinnedProveRes = await call('knolo_cortex_verify', {
      mountId: 'support',
      answer: proveTrace,
    });
    assert.notEqual(pinnedProveRes.isError, true);
    assert.equal(pinnedProveRes.structuredContent.ok, true);
    assert.equal(
      pinnedProveRes.structuredContent.traceRoot,
      proveTrace.receipt.traceRoot
    );

    // 4. An unbound Cortex trace (no KAR graph) still verifies on the unpinned mount
    // with graphSha256: null in its evidence receipt.
    const unboundSession = await createCortexSession({ image: image.bytes });
    const unboundTrace = await askCortex(unboundSession, {
      question: proposition,
      mode: 'find_relevant',
    });
    assert.equal(unboundTrace.karEvaluations, undefined);
    assert.equal(unboundTrace.image.knowledgeRoot, undefined);

    const unboundOnUnpinned = await call('knolo_cortex_verify', {
      mountId: 'support-unpinned',
      answer: unboundTrace,
    });
    assert.notEqual(unboundOnUnpinned.isError, true);
    assert.equal(unboundOnUnpinned.structuredContent.ok, true);
    const receipt = JSON.parse(
      await readFile(
        join(auditDir, `${unboundOnUnpinned.structuredContent.receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(receipt.graphSha256, null);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
