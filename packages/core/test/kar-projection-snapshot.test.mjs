import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { evaluateKarProjection } from '../dist/experimental/kar/index.js';

const validImage = {
  version: 1,
  evidence: [{ id: 'e1', text: 'alpha evidence text' }],
};

function makeValidGraph(knowledgeRoot) {
  return {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n-alpha' }],
    relations: [],
    bindings: [
      {
        id: 'b-1',
        nodeId: 'n-alpha',
        evidenceId: 'e1',
        requirements: ['r1'],
      },
    ],
  };
}

const validPlan = {
  version: 1,
  anchor: { mode: 'recompute', procedure: 'member-id-v1' },
  frontierMap: { supports: 'F_S' },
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

test('evaluateKarProjection snapshots imageInput and graphInput once to prevent getter TOCTOU', () => {
  const baselineImage = { version: 2, evidence: validImage.evidence };
  const validRoot = digest(validImage);

  let imageVersionReads = 0;
  const toctouImage = { evidence: validImage.evidence };
  Object.defineProperty(toctouImage, 'version', {
    enumerable: true,
    configurable: true,
    get() {
      imageVersionReads += 1;
      return imageVersionReads === 1 ? 2 : 1;
    },
  });

  let graphVersionReads = 0;
  const toctouGraph = {
    knowledgeRoot: validRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n-alpha' }],
    relations: [],
    bindings: [],
  };
  Object.defineProperty(toctouGraph, 'version', {
    enumerable: true,
    configurable: true,
    get() {
      graphVersionReads += 1;
      return graphVersionReads === 1 ? 99 : 1;
    },
  });

  const resImage = evaluateKarProjection(
    toctouImage,
    makeValidGraph(validRoot),
    'n-alpha',
    validPlan
  );
  assert.equal(imageVersionReads, 1);
  assert.equal(resImage.status, 'GRAPH_INVALID');
  assert.equal(
    resImage.roots.knowledgeRoot,
    digest({ invalidImage: true, image: baselineImage })
  );

  const baselineGraphCopy = { ...toctouGraph, version: 99 };
  graphVersionReads = 0;
  const resGraph = evaluateKarProjection(
    validImage,
    toctouGraph,
    'n-alpha',
    validPlan
  );
  assert.equal(graphVersionReads, 1);
  assert.equal(resGraph.status, 'GRAPH_INVALID');
  assert.equal(
    resGraph.roots.semanticRoot,
    digest({ invalid: true, graph: baselineGraphCopy })
  );
});

test('evaluateKarProjection fails closed with GRAPH_INVALID on throwing getters, length mutation, and non-plain inputs', () => {
  const throwingImage = {};
  Object.defineProperty(throwingImage, 'version', {
    enumerable: true,
    get() {
      throw new Error('boom image');
    },
  });
  const resThrowImage = evaluateKarProjection(
    throwingImage,
    null,
    'n-alpha',
    validPlan
  );
  assert.equal(resThrowImage.status, 'GRAPH_INVALID');
  assert.match(resThrowImage.roots.knowledgeRoot, /^sha256-[0-9a-f]{64}$/);

  const throwingGraph = {};
  Object.defineProperty(throwingGraph, 'nodes', {
    enumerable: true,
    get() {
      throw new Error('boom graph');
    },
  });
  const resThrowGraph = evaluateKarProjection(
    validImage,
    throwingGraph,
    'n-alpha',
    validPlan
  );
  assert.equal(resThrowGraph.status, 'GRAPH_INVALID');
  assert.match(resThrowGraph.roots.semanticRoot, /^sha256-[0-9a-f]{64}$/);

  const inheritedImage = Object.create(validImage);
  const inheritedGraph = Object.create(makeValidGraph(digest(validImage)));
  const resInheritedImage = evaluateKarProjection(
    inheritedImage,
    makeValidGraph(digest(validImage)),
    'n-alpha',
    validPlan
  );
  assert.equal(resInheritedImage.status, 'GRAPH_INVALID');

  const resInheritedGraph = evaluateKarProjection(
    validImage,
    inheritedGraph,
    'n-alpha',
    validPlan
  );
  assert.equal(resInheritedGraph.status, 'GRAPH_INVALID');

  const mutatingEvidence = [
    {
      get id() {
        mutatingEvidence.length = 0;
        return 'e1';
      },
      text: 'alpha',
    },
  ];
  const resMutatingArray = evaluateKarProjection(
    { version: 1, evidence: mutatingEvidence },
    null,
    'n-alpha',
    validPlan
  );
  assert.equal(resMutatingArray.status, 'GRAPH_INVALID');
  assert.match(resMutatingArray.roots.knowledgeRoot, /^sha256-[0-9a-f]{64}$/);
});
