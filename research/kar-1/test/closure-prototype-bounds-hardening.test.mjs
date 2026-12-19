import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFrontiers } from '../dist/closure.js';

function baseGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: 'sha256-' + '00'.repeat(32),
    nodes: [{ id: 'a' }, { id: 'b' }],
    relations: [{ id: 'r1', from: 'a', to: 'b', relation: 'supports' }],
    bindings: [
      {
        evidenceId: 'e1',
        nodeId: 'b',
        requirements: [],
      },
    ],
    ...overrides,
  };
}

function basePlan(overrides = {}) {
  return {
    version: 1,
    profile: 'default',
    depth: 2,
    asOf: '2026-01-01',
    minAuthority: null,
    coverageMode: 'presence',
    cardinalityBound: 4,
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    frontierMap: { supports: 'F_S' },
    anchor: { mode: 'supplied', witness: [] },
    bounds: {
      maxEvidenceBindings: 10,
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
    },
    ...overrides,
  };
}

test('closeFrontiers ignores Object.prototype keys in plan.frontierMap instead of crashing', () => {
  const graph = baseGraph({
    relations: [
      { id: 'r-proto', from: 'a', to: 'b', relation: 'toString' },
      { id: 'r-ok', from: 'a', to: 'b', relation: 'supports' },
    ],
  });
  const plan = basePlan();
  const outcome = closeFrontiers(graph, plan, ['a']);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
  assert.equal(outcome.edges, 1);
});

test('closeFrontiers deduplicates repeated anchor nodes so edges are not double-counted against maxClosureEdges', () => {
  const graph = baseGraph();
  const plan = basePlan({
    bounds: {
      maxEvidenceBindings: 10,
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 1,
      maxFrontierEvidence: 10,
    },
  });
  const outcome = closeFrontiers(graph, plan, ['a', 'a']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.edges, 1);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});

test('closeFrontiers fails closed on NaN, negative, or -0 bounds and depth instead of bypassing DoS limits', () => {
  const graph = baseGraph();
  const badBoundCases = [
    { maxClosureEdges: Number.NaN },
    { maxClosureEdges: -1 },
    { maxClosureEdges: -0 },
    { maxClosureNodes: Number.NaN },
    { maxAnchorNodes: Number.NaN },
    { maxEvidenceBindings: Number.NaN },
    { maxFrontierEvidence: Number.NaN },
  ];
  for (const boundPatch of badBoundCases) {
    const plan = basePlan({
      bounds: { ...basePlan().bounds, ...boundPatch },
    });
    const outcome = closeFrontiers(graph, plan, ['a']);
    assert.deepEqual(
      outcome,
      { ok: false, edges: 0 },
      `expected fail-closed for ${JSON.stringify(boundPatch)}`
    );
  }

  for (const badDepth of [Number.NaN, -1, -0, 1.5, Number.POSITIVE_INFINITY]) {
    const plan = basePlan({ depth: badDepth });
    const outcome = closeFrontiers(graph, plan, ['a']);
    assert.deepEqual(
      outcome,
      { ok: false, edges: 0 },
      `expected fail-closed for depth=${String(badDepth)}`
    );
  }
});

test('closeFrontiers fails closed on invalid plan.lexical.frontier instead of throwing TypeError', () => {
  const graph = baseGraph();
  const plan = basePlan({
    lexical: { frontier: 'toString', evidenceIds: ['e1'] },
  });
  const outcome = closeFrontiers(graph, plan, ['a']);
  assert.equal(outcome.ok, false);
});

test('closeFrontiers fails closed on revoked object/function Proxies and sparse anchors without throwing', () => {
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  const graph = baseGraph();
  const plan = basePlan();

  assert.deepEqual(closeFrontiers(revokedObj.proxy, plan, ['a']), {
    ok: false,
    edges: 0,
  });
  assert.deepEqual(closeFrontiers(graph, revokedObj.proxy, ['a']), {
    ok: false,
    edges: 0,
  });
  assert.deepEqual(closeFrontiers(graph, plan, revokedObj.proxy), {
    ok: false,
    edges: 0,
  });
  assert.deepEqual(closeFrontiers(graph, plan, revokedFn.proxy), {
    ok: false,
    edges: 0,
  });

  // Sparse anchors array must fail closed rather than creating undefined anchor states.
  const sparseAnchors = new Array(2);
  sparseAnchors[0] = 'a';
  assert.deepEqual(closeFrontiers(graph, plan, sparseAnchors), {
    ok: false,
    edges: 0,
  });
});
