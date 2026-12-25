import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateKarProjection } from '../dist/experimental/kar/index.js';
import { evaluateBound } from '../dist/experimental/kar/evaluate.js';

const validImage = {
  version: 1,
  evidence: [{ id: 'e1', text: 'alpha evidence text' }],
};

const validPlan = {
  version: 1,
  anchor: { mode: 'recompute', procedure: 'member-id-v1' },
  frontierMap: { supports: 'F_S', prohibits: 'F_O' },
  depth: 1,
  cardinalityBound: 4,
  coverageMode: 'requirements',
  requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
  floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
  profile: 'minimum-cover',
  asOf: '2026-10-10',
  minAuthority: null,
  bounds: {
    maxAnchorNodes: 4,
    maxClosureNodes: 16,
    maxClosureEdges: 16,
    maxFrontierEvidence: 8,
    maxRequirementsPerFrontier: 4,
    maxEvidenceBindings: 8,
    maxCoverVisits: 1000,
  },
  lexical: null,
};

test('evaluateKarProjection ignores prototype-inherited knowledgeRoot and semanticRoot', () => {
  const baseline = evaluateKarProjection(validImage, null, 'alpha', validPlan);
  assert.equal(baseline.status, 'GRAPH_INVALID');

  Object.defineProperty(Object.prototype, 'knowledgeRoot', {
    value: 'sha256-' + 'f'.repeat(64),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'semanticRoot', {
    value: 'sha256-' + 'e'.repeat(64),
    configurable: true,
    writable: true,
  });
  try {
    const result = evaluateKarProjection(validImage, null, 'alpha', validPlan);
    assert.equal(result.roots.knowledgeRoot, baseline.roots.knowledgeRoot);
    assert.equal(result.roots.semanticRoot, baseline.roots.semanticRoot);
    assert.equal(result.roots.karRoot, baseline.roots.karRoot);
  } finally {
    delete Object.prototype.knowledgeRoot;
    delete Object.prototype.semanticRoot;
  }
});

test('evaluateKarProjection fails closed with PLAN_INVALID or GRAPH_INVALID on non-serializable inputs instead of throwing', () => {
  const circularPlan = {};
  circularPlan.self = circularPlan;
  const resCircular = evaluateKarProjection(
    validImage,
    null,
    'alpha',
    circularPlan
  );
  assert.equal(resCircular.status, 'PLAN_INVALID');

  const resBigIntPlan = evaluateKarProjection(validImage, null, 'alpha', {
    bad: 1n,
  });
  assert.equal(resBigIntPlan.status, 'PLAN_INVALID');

  const resBigIntImage = evaluateKarProjection(
    { bad: 1n },
    null,
    'alpha',
    validPlan
  );
  assert.equal(resBigIntImage.status, 'GRAPH_INVALID');

  const resBigIntGraph = evaluateKarProjection(
    validImage,
    { bad: 1n },
    'alpha',
    validPlan
  );
  assert.equal(resBigIntGraph.status, 'GRAPH_INVALID');

  const resNullBound = evaluateBound(null);
  assert.equal(resNullBound.status, 'PLAN_INVALID');

  // Non-string or empty knowledgeRoot/semanticRoot must not forge certificate roots
  const resForgedRoots = evaluateBound({
    prepared: null,
    graph: null,
    indexes: null,
    imageInput: validImage,
    graphInput: null,
    query: 'alpha',
    planInput: validPlan,
    knowledgeRoot: 123,
    semanticRoot: '',
  });
  assert.equal(resForgedRoots.status, 'GRAPH_INVALID');
  assert.match(resForgedRoots.roots.knowledgeRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(resForgedRoots.roots.semanticRoot, /^sha256-[0-9a-f]{64}$/);

  // Non-object prepared/graph/indexes must fail closed with GRAPH_INVALID instead of crashing
  const resMalformedBound = evaluateBound({
    prepared: 123,
    graph: 456,
    indexes: 789,
    imageInput: validImage,
    graphInput: null,
    query: 'alpha',
    planInput: validPlan,
  });
  assert.equal(resMalformedBound.status, 'GRAPH_INVALID');
  assert.match(resMalformedBound.roots.knowledgeRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(resMalformedBound.roots.semanticRoot, /^sha256-[0-9a-f]{64}$/);

  // Function/symbol plan inputs must fail closed with PLAN_INVALID instead of hashing empty bytes
  const resFnPlan = evaluateKarProjection(validImage, null, 'alpha', () => {});
  assert.equal(resFnPlan.status, 'PLAN_INVALID');
});
