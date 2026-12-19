import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';
import { evaluateCortexKar, planDigestOf } from '../dist/cortex/kar.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';
import { createKarSession } from '../dist/experimental/kar/session.js';
import { compileCegSource } from '../dist/experimental/kar/authoring/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';

const isUnbound = (err) =>
  err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND';

test('planDigestOf rejects non-plain objects, non-JSON values, non-finite numbers, sparse arrays, and cycles', () => {
  const circular = { version: 1 };
  circular.self = circular;
  const sparse = new Array(2);
  sparse[1] = 'x';
  class CustomPlan {
    version = 1;
  }

  for (const bad of [
    new URL('https://example.com'),
    new URLSearchParams('a=1'),
    Object(1n),
    Object(Symbol('s')),
    Object.create({ version: 1 }),
    new CustomPlan(),
    { a: undefined },
    { a: Number.NaN },
    { a: Number.POSITIVE_INFINITY },
    { a: Symbol('x') },
    { a: () => {} },
    { a: 1n },
    { d: new Date(0) },
    { arr: sparse },
    circular,
  ]) {
    assert.throws(() => planDigestOf(bad), isUnbound);
  }

  assert.equal(planDigestOf({ version: 1, nested: [true, null, 'ok', 2] }), digest({ version: 1, nested: [true, null, 'ok', 2] }));
});

test('evaluateCortexKar snapshots plan once so getters cannot mutate the plan between digest check and evaluateKar', () => {
  const image = createKnowledgeImageV5({
    actor: 'cortex-kar-snapshot-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination.'),
        meta: { source: 'doc-a.txt' },
      },
    ],
  });
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { alpha: {} },
      evidence: { e1: { source: 'doc-a.txt' } },
      relations: [],
      bindings: [{ concept: 'alpha', evidence: 'e1', requirements: ['req-1'] }],
      requirements: ['req-1'],
    },
  });
  assert.equal(compiled.ok, true);
  const kar = createKarSession({ image: image.bytes, graph: compiled.sidecar });
  const nodeId = compiled.sidecar.graph.nodes[0].id;

  const basePlan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 1,
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 8,
      maxEvidenceBindings: 8,
      maxCoverVisits: 64,
    },
  };
  const expectedDigest = planDigestOf(basePlan);

  let reads = 0;
  const toctouPlan = { ...basePlan };
  Object.defineProperty(toctouPlan, 'cardinalityBound', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 1 : 0;
    },
  });

  const direct = evaluateCortexKar({ kar, plan: basePlan, planDigest: expectedDigest }, nodeId);
  const guarded = evaluateCortexKar({ kar, plan: toctouPlan, planDigest: expectedDigest }, nodeId);
  assert.equal(reads, 1);
  assert.equal(guarded.status, direct.status);
  assert.equal(guarded.karRoot, direct.karRoot);
  assert.equal(guarded.planDigest, expectedDigest);
});
