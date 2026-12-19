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
