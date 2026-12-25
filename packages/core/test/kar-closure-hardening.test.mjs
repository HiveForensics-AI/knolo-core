import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeFrontiers,
  frontierRoot,
  frontierWitnessRoot,
} from '../dist/experimental/kar/closure.js';

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: 'sha256-' + '0'.repeat(64),
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n2',
        evidenceId: 'e1',
        requirements: ['req1'],
        authority: 5,
      },
    ],
    ...overrides,
  };
}

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['req1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-12-19',
    minAuthority: 3,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 100,
    },
    lexical: null,
    ...overrides,
  };
}

test('closeFrontiers limits the total length of paths deeper than 1,024', () => {
  const close = (steps, evidence) => {
    const ids = Array.from({ length: steps }, (_, index) => index + 1);
    const plan = makePlan({ depth: steps, minAuthority: null });
    for (const bound of Object.keys(plan.bounds)) plan.bounds[bound] = 10_000;
    return closeFrontiers(
      makeGraph({
        nodes: ['n0', ...ids.map((id) => `n${id}`)].map((id) => ({ id })),
        relations: ids.map((id) => ({
          id: `r${id}`,
          from: `n${id - 1}`,
          relation: 'supports',
          to: `n${id}`,
        })),
        bindings: ids.slice(-evidence).map((id) => ({
          id: `b${id}`,
          nodeId: `n${id}`,
          evidenceId: `e${id}`,
          requirements: ['req1'],
        })),
      }),
      plan,
      ['n0']
    );
  };
  const long = close(9_000, 2);
  assert.equal(long.ok, true);
  assert.deepEqual(
    long.witnesses.map((witness) => witness.path.length),
    [9_000, 9_001]
  );
  // Evidence at every step would store about 40 million path entries.
  assert.throws(() => close(9_000, 9_000), {
    name: 'RangeError',
    message: /Witness paths deeper than 1024 exceed 2000000 steps/,
  });
});

test('closeFrontiers ignores Object.prototype keys in frontierMap and rejects invalid frontierMap entries', () => {
  const graph = makeGraph({
    relations: [
      { id: 'r1', from: 'n1', relation: 'toString', to: 'n2' },
      { id: 'r2', from: 'n1', relation: 'constructor', to: 'n2' },
      { id: 'r3', from: 'n1', relation: '__proto__', to: 'n2' },
    ],
  });
  const outcome = closeFrontiers(graph, makePlan(), ['n1']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.edges, 0);
  assert.deepEqual(outcome.frontiers.F_S, []);

  assert.throws(
    () =>
      closeFrontiers(
        makeGraph(),
        makePlan({ frontierMap: { supports: 'INVALID' } }),
        ['n1']
      ),
    /frontierMap.*valid Frontier/i
  );

  const withProto = JSON.parse('{"__proto__":"F_S"}');
  assert.throws(
    () =>
      closeFrontiers(makeGraph(), makePlan({ frontierMap: withProto }), ['n1']),
    /reserved key/i
  );
});

test('closeFrontiers rejects NaN, Infinity, negative, and -0 bounds or depth', () => {
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    -0,
    1.5,
    '10',
    10n,
    Symbol('b'),
  ]) {
    assert.throws(
      () =>
        closeFrontiers(
          makeGraph(),
          makePlan({
            bounds: { ...makePlan().bounds, maxClosureEdges: bad },
          }),
          ['n1']
        ),
      /bounds.maxClosureEdges.*non-negative safe integer/i
    );
  }

  for (const badDepth of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    -0,
    2.5,
    2n,
  ]) {
    assert.throws(
      () => closeFrontiers(makeGraph(), makePlan({ depth: badDepth }), ['n1']),
      /plan.depth.*non-negative safe integer/i
    );
  }

  assert.throws(
    () =>
      closeFrontiers(makeGraph(), makePlan({ minAuthority: Number.NaN }), [
        'n1',
      ]),
    /plan.minAuthority.*safe integer or null/i
  );
});

test('closeFrontiers treats NaN binding authority as inapplicable when minAuthority is set', () => {
  const graph = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n2',
        evidenceId: 'e1',
        requirements: ['req1'],
        authority: Number.NaN,
      },
    ],
  });
  const outcome = closeFrontiers(graph, makePlan({ minAuthority: 3 }), ['n1']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.admissions.length, 1);
  assert.equal(outcome.admissions[0].applicable, false);
  assert.deepEqual(outcome.admissions[0].requirements, []);
});

test('closeFrontiers deduplicates duplicate anchors without inflating edge count', () => {
  const outcome = closeFrontiers(
    makeGraph(),
    makePlan({ bounds: { ...makePlan().bounds, maxClosureEdges: 1 } }),
    ['n1', 'n1', 'n1']
  );
  assert.equal(outcome.ok, true);
  assert.equal(outcome.edges, 1);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});

test('closeFrontiers rejects sparse anchors, Proxy length mutation, throwing getters, and invalid lexical frontier', () => {
  const sparse = [];
  sparse.length = 2;
  sparse[0] = 'n1';
  assert.throws(
    () => closeFrontiers(makeGraph(), makePlan(), sparse),
    /anchors.*sparse/i
  );

  let reads = 0;
  const mutatingProxy = new Proxy(['n1'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => closeFrontiers(makeGraph(), makePlan(), mutatingProxy),
    /anchors.*length/i
  );

  const throwingPlan = makePlan();
  Object.defineProperty(throwingPlan, 'depth', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.throws(
    () => closeFrontiers(makeGraph(), throwingPlan, ['n1']),
    /plan.depth/i
  );

  assert.throws(
    () =>
      closeFrontiers(
        makeGraph(),
        makePlan({ lexical: { frontier: '__proto__', evidenceIds: ['e1'] } }),
        ['n1']
      ),
    /plan.lexical.frontier.*valid Frontier/i
  );
});

test('frontierRoot and frontierWitnessRoot reject malformed, sparse, or prototype-polluted inputs', () => {
  assert.throws(() => frontierRoot(null), /frontiers must be a plain object/i);
  assert.throws(
    () => frontierRoot({ F_S: [], F_O: [], F_Q: [], F_T: [] }),
    /frontiers.F_A.*array/i
  );
  const sparseList = [];
  sparseList.length = 1;
  assert.throws(
    () => frontierRoot({ F_S: sparseList, F_O: [], F_Q: [], F_T: [], F_A: [] }),
    /frontiers.F_S.*sparse/i
  );
  assert.throws(() => frontierWitnessRoot(null), /witnesses must be an array/i);
  assert.throws(
    () =>
      frontierWitnessRoot([
        { evidenceId: 'e1', frontier: 'INVALID', anchorId: null, path: [] },
      ]),
    /witnesses\[0\]\.frontier.*valid Frontier/i
  );
});

test('closeFrontiers reads indexes maps only once (no TOCTOU double-read)', () => {
  const graph = makeGraph();
  const baseIndexes = {
    relationsByFrom: new Map([['n1', graph.relations]]),
    bindingsByNode: new Map([['n2', graph.bindings]]),
    bindingsByEvidence: new Map([['e1', graph.bindings]]),
  };
  let relReads = 0;
  let nodeReads = 0;
  let evReads = 0;
  const hostileIndexes = {};
  Object.defineProperty(hostileIndexes, 'relationsByFrom', {
    enumerable: true,
    get() {
      relReads += 1;
      return relReads === 1 ? baseIndexes.relationsByFrom : null;
    },
  });
  Object.defineProperty(hostileIndexes, 'bindingsByNode', {
    enumerable: true,
    get() {
      nodeReads += 1;
      return nodeReads === 1 ? baseIndexes.bindingsByNode : null;
    },
  });
  Object.defineProperty(hostileIndexes, 'bindingsByEvidence', {
    enumerable: true,
    get() {
      evReads += 1;
      return evReads === 1 ? baseIndexes.bindingsByEvidence : null;
    },
  });

  const outcome = closeFrontiers(graph, makePlan(), ['n1'], hostileIndexes);
  assert.equal(outcome.ok, true);
  assert.equal(relReads, 1);
  assert.equal(nodeReads, 1);
  assert.equal(evReads, 1);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});

test('closeFrontiers snapshots graph.bindings once to prevent maxEvidenceBindings TOCTOU bypass', () => {
  const baseGraph = makeGraph();
  let bindingReads = 0;
  const hostileGraph = {
    version: baseGraph.version,
    knowledgeRoot: baseGraph.knowledgeRoot,
    provenance: baseGraph.provenance,
    nodes: baseGraph.nodes,
    relations: baseGraph.relations,
  };
  Object.defineProperty(hostileGraph, 'bindings', {
    enumerable: true,
    get() {
      bindingReads += 1;
      if (bindingReads === 1) return baseGraph.bindings;
      return [
        ...baseGraph.bindings,
        {
          id: 'b2',
          nodeId: 'n2',
          evidenceId: 'e2',
          requirements: [],
          authority: 1,
          unauthorized: false,
          provenance: { producer: 'test' },
        },
      ];
    },
  });

  const plan = makePlan({
    bounds: {
      maxEvidenceBindings: 1,
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
    },
  });
  const outcome = closeFrontiers(hostileGraph, plan, ['n1']);
  assert.equal(outcome.ok, true);
  assert.equal(bindingReads, 1);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});

test('closeFrontiers allows a relation named "length" in plan.frontierMap', () => {
  const graph = makeGraph();
  graph.relations = [
    {
      id: 'r-len',
      from: 'n1',
      to: 'n2',
      relation: 'length',
      provenance: { producer: 'test' },
    },
  ];
  const plan = makePlan({ frontierMap: { length: 'F_S' } });
  const outcome = closeFrontiers(graph, plan, ['n1']);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});

test('closeFrontiers rejects -0 Proxy length and validates non-string binding dates in applicable()', () => {
  const negZeroAnchors = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => closeFrontiers(makeGraph(), makePlan(), negZeroAnchors),
    /anchors.*invalid length/i
  );

  const graph = makeGraph();
  graph.bindings = [
    {
      ...graph.bindings[0],
      validFrom: 12345,
    },
  ];
  const outcome = closeFrontiers(graph, makePlan(), ['n1']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.admissions.length, 1);
  assert.equal(outcome.admissions[0].applicable, false);
});

test('frontierWitnessRoot rejects malformed or sparse witnesses[i].path', () => {
  const sparsePath = [];
  sparsePath.length = 1;
  assert.throws(
    () =>
      frontierWitnessRoot([
        { evidenceId: 'e1', frontier: 'F_S', anchorId: 'n1', path: sparsePath },
      ]),
    /witnesses\[0\]\.path.*sparse/i
  );

  assert.throws(
    () =>
      frontierWitnessRoot([
        {
          evidenceId: 'e1',
          frontier: 'F_S',
          anchorId: 'n1',
          path: ['not-an-object'],
        },
      ]),
    /witnesses\[0\]\.path\[0\].*plain object/i
  );

  assert.throws(
    () =>
      frontierWitnessRoot([
        {
          evidenceId: 'e1',
          frontier: 'F_S',
          anchorId: 'n1',
          path: [{ node: 42 }],
        },
      ]),
    /witnesses\[0\]\.path\[0\]\.node.*string/i
  );

  assert.throws(
    () =>
      frontierWitnessRoot([
        {
          evidenceId: 'e1',
          frontier: 'F_S',
          anchorId: 'n1',
          path: [{ node: 'n1', relation: 99 }],
        },
      ]),
    /witnesses\[0\]\.path\[0\]\.relation.*string/i
  );
});
