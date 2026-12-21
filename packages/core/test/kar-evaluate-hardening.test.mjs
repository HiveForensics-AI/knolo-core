import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateKarProjection } from '../dist/experimental/kar/index.js';
import { prepareGraph, prepareImage } from '../dist/experimental/kar/graph.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { evaluateBound } from '../dist/experimental/kar/evaluate.js';

const validImage = {
  version: 1,
  evidence: [{ id: 'e1', text: 'alpha evidence text' }],
};

function makeGraph(knowledgeRoot) {
  return {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n-alpha' }, { id: 'n-target' }],
    relations: [
      { id: 'rel-1', from: 'n-alpha', relation: 'supports', to: 'n-target' },
    ],
    bindings: [
      {
        id: 'b-1',
        evidenceId: 'e1',
        nodeId: 'n-target',
        requirements: ['r1'],
        authority: 5,
      },
    ],
  };
}

function makePlan(overrides = {}) {
  return {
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
    ...overrides,
  };
}

test('evaluateBound snapshots planInput once so getter TOCTOU cannot desync planRoot from evaluated plan', () => {
  const prepared = prepareImage(validImage);
  const graph = prepareGraph(makeGraph(prepared.knowledgeRoot));
  const strictPlan = makePlan({ minAuthority: 10 });
  const expectedStrictPlanRoot = digest(strictPlan);

  let minAuthReads = 0;
  const toctouPlan = makePlan();
  Object.defineProperty(toctouPlan, 'minAuthority', {
    enumerable: true,
    configurable: true,
    get() {
      minAuthReads += 1;
      // First read returns strict authority=10; second read tries to weaken to null.
      return minAuthReads === 1 ? 10 : null;
    },
  });

  const res = evaluateKarProjection(
    validImage,
    makeGraph(prepared.knowledgeRoot),
    'n-alpha',
    toctouPlan
  );
  assert.equal(minAuthReads, 1);
  assert.equal(res.roots.planRoot, expectedStrictPlanRoot);
  // Under minAuthority=10, evidence with authority=5 is not admitted -> not SATISFIED.
  assert.notEqual(res.status, 'SATISFIED');
  // Sanity: baseline strictPlan gives identical result.
  const baseline = evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput: validImage,
    graphInput: graph,
    query: 'n-alpha',
    planInput: strictPlan,
  });
  assert.equal(res.status, baseline.status);
  assert.equal(res.roots.karRoot, baseline.roots.karRoot);
});

test('evaluateBound ignores incomplete KarIndexes and fails closed on malformed prepared/graph inputs', () => {
  const prepared = prepareImage(validImage);
  const graph = prepareGraph(makeGraph(prepared.knowledgeRoot));
  const plan = makePlan();

  // Partial indexes missing bindingsByNode/bindingsByEvidence/evidenceById must not crash closeFrontiers.
  const resPartialIdx = evaluateBound({
    prepared,
    graph,
    indexes: {
      nodeById: new Map(),
      relationsByFrom: new Map(),
    },
    imageInput: validImage,
    graphInput: graph,
    query: 'n-alpha',
    planInput: plan,
  });
  assert.equal(resPartialIdx.status, 'SATISFIED');

  // Malformed prepared (non-digest knowledgeRoot or inherited fields) -> GRAPH_INVALID.
  const resBadPrepared = evaluateBound({
    prepared: { knowledgeRoot: 'not-a-digest', texts: new Map(), image: validImage },
    graph,
    indexes: null,
    imageInput: validImage,
    graphInput: graph,
    query: 'n-alpha',
    planInput: plan,
  });
  assert.equal(resBadPrepared.status, 'GRAPH_INVALID');

  const inheritedPrepared = Object.create(prepared);
  assert.equal(
    evaluateBound({
      prepared: inheritedPrepared,
      graph,
      indexes: null,
      imageInput: validImage,
      graphInput: graph,
      query: 'n-alpha',
      planInput: plan,
    }).status,
    'GRAPH_INVALID'
  );

  // Sparse or null-element graph.nodes must fail closed with GRAPH_INVALID instead of throwing TypeError.
  const sparseNodes = new Array(1);
  for (const badGraph of [
    { ...graph, knowledgeRoot: 'bad-digest' },
    { ...graph, nodes: sparseNodes },
    { ...graph, nodes: [null] },
    { ...graph, bindings: new Array(1) },
  ]) {
    const res = evaluateBound({
      prepared,
      graph: badGraph,
      indexes: null,
      imageInput: validImage,
      graphInput: badGraph,
      query: 'n-alpha',
      planInput: plan,
    });
    assert.equal(res.status, 'GRAPH_INVALID');
  }

  // Unserializable BigInt nested in graph object must not crash semanticRootOf.
  const bigIntGraph = {
    ...graph,
    provenance: { producer: 'test', bad: 1n },
  };
  const resBigInt = evaluateBound({
    prepared,
    graph: bigIntGraph,
    indexes: null,
    imageInput: validImage,
    graphInput: { bad: 1n },
    query: 'n-alpha',
    planInput: plan,
  });
  assert.match(resBigInt.roots.semanticRoot, /^sha256-[0-9a-f]{64}$/);
});

test('evaluateBound refuses forged knowledgeRoot/semanticRoot overrides and non-digest semanticRoot', () => {
  const prepared = prepareImage(validImage);
  const graph = prepareGraph(makeGraph(prepared.knowledgeRoot));
  const plan = makePlan();
  const forgedRoot = `sha256-${'f'.repeat(64)}`;

  // Mismatched knowledgeRoot override cannot replace prepared.knowledgeRoot.
  const resValid = evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput: validImage,
    graphInput: graph,
    query: 'n-alpha',
    planInput: plan,
    knowledgeRoot: forgedRoot,
    semanticRoot: 'not-a-digest',
  });
  assert.equal(resValid.roots.knowledgeRoot, prepared.knowledgeRoot);
  assert.match(resValid.roots.semanticRoot, /^sha256-[0-9a-f]{64}$/);
  assert.notEqual(resValid.roots.semanticRoot, 'not-a-digest');

  // Forged roots cannot replace invalid-image / invalid-graph roots when prepared/graph are null.
  const resInvalid = evaluateBound({
    prepared: null,
    graph: null,
    indexes: null,
    imageInput: null,
    graphInput: null,
    query: 'n-alpha',
    planInput: plan,
    knowledgeRoot: forgedRoot,
    semanticRoot: forgedRoot,
  });
  assert.equal(resInvalid.status, 'GRAPH_INVALID');
  assert.notEqual(resInvalid.roots.knowledgeRoot, forgedRoot);
  assert.notEqual(resInvalid.roots.semanticRoot, forgedRoot);
});
