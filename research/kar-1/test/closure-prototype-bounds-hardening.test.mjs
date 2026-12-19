import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFrontiers } from '../dist/closure.js';

function baseGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: 'k1',
    provenance: { producer: 'test' },
    nodes: [{ id: 'a' }, { id: 'b' }],
    relations: [{ id: 'r1', from: 'a', relation: 'supports', to: 'b' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'b',
        evidenceId: 'e1',
        requirements: ['req1'],
      },
    ],
    ...overrides,
  };
}

function basePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'a' }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01T00:00:00Z',
    minAuthority: null,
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

test('closeFrontiers ignores Object.prototype keys in plan.frontierMap instead of creating forged frontiers', () => {
  const graph = baseGraph({
    relations: [
      { id: 'r-proto', from: 'a', relation: 'constructor', to: 'b' },
      { id: 'r-tostr', from: 'a', relation: 'toString', to: 'b' },
    ],
  });
  const plan = basePlan({ frontierMap: {} });
  const outcome = closeFrontiers(graph, plan, ['a']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.edges, 0);
  assert.deepEqual(outcome.frontiers.F_S, []);
});

test('closeFrontiers separates Map<string, Set<string>> keys cleanly when nodeId or evidenceId contains NUL (\\0)', () => {
  const graph = baseGraph({
    nodes: [{ id: 'root' }, { id: 'a\0b' }, { id: 'a' }],
    relations: [
      { id: 'r1', from: 'root', relation: 'supports', to: 'a\0b' },
      { id: 'r2', from: 'root', relation: 'supports', to: 'a' },
    ],
    bindings: [
      { id: 'b1', nodeId: 'a\0b', evidenceId: 'c', requirements: ['r'] },
      { id: 'b2', nodeId: 'a', evidenceId: 'b\0c', requirements: ['r'] },
    ],
  });
  const outcome = closeFrontiers(graph, basePlan(), ['root']);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.frontiers.F_S, ['b\0c', 'c']);
  assert.equal(outcome.witnesses.length, 2);
  assert.deepEqual(outcome.witnesses.map((w) => w.evidenceId).sort(), [
    'b\0c',
    'c',
  ]);
});

test('closeFrontiers fails closed on NaN, negative, non-integer, or -0 bounds and depth', () => {
  const graph = baseGraph();
  const badBoundCases = [
    { maxAnchorNodes: Number.NaN },
    { maxClosureNodes: -1 },
    { maxClosureEdges: Number.NaN },
    { maxFrontierEvidence: -0 },
    { maxEvidenceBindings: 1.5 },
    { maxClosureNodes: Number.POSITIVE_INFINITY },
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

test('closeFrontiers fails closed with edges: 0 on invalid plan.lexical.frontier and invalid frontierMap values', () => {
  const graph = baseGraph();
  const badLexicalPlan = basePlan({
    lexical: { frontier: 'toString', evidenceIds: ['e1'] },
  });
  assert.deepEqual(closeFrontiers(graph, badLexicalPlan, ['a']), {
    ok: false,
    edges: 0,
  });

  const badFrontierMapPlan = basePlan({
    frontierMap: { supports: 'NOT_A_FRONTIER' },
  });
  assert.deepEqual(closeFrontiers(graph, badFrontierMapPlan, ['a']), {
    ok: false,
    edges: 0,
  });
});

test('closeFrontiers rejects huge Array Proxies (length: 1e9) in O(1) without iterating elements', () => {
  let elementReads = 0;
  const hugeProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1e9;
      elementReads += 1;
      return Reflect.get(target, prop, receiver);
    },
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return {
          value: 1e9,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      elementReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });

  const plan = basePlan();
  assert.deepEqual(
    closeFrontiers(baseGraph({ bindings: hugeProxy }), plan, ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(closeFrontiers(baseGraph(), plan, hugeProxy), {
    ok: false,
    edges: 0,
  });
  assert.equal(elementReads, 0);
});

test('closeFrontiers fails closed on NaN/undefined minAuthority, malformed bindings/relations, and throwing getters or revoked Proxies', () => {
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  const graph = baseGraph();
  const plan = basePlan();

  // Top-level revoked Proxies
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

  // Revoked frontierMap rejected even when depth === 0 (no edges expanded)
  assert.deepEqual(
    closeFrontiers(
      graph,
      basePlan({ depth: 0, frontierMap: revokedObj.proxy }),
      ['a']
    ),
    { ok: false, edges: 0 }
  );

  // Revoked bounds / lexical / relation / binding / requirements
  assert.deepEqual(
    closeFrontiers(graph, basePlan({ bounds: revokedObj.proxy }), ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(
    closeFrontiers(graph, basePlan({ lexical: revokedObj.proxy }), ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(
    closeFrontiers(baseGraph({ relations: [revokedObj.proxy] }), plan, ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(
    closeFrontiers(baseGraph({ bindings: [revokedObj.proxy] }), plan, ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(
    closeFrontiers(
      baseGraph({
        bindings: [
          {
            id: 'b1',
            nodeId: 'b',
            evidenceId: 'e1',
            requirements: revokedObj.proxy,
          },
        ],
      }),
      plan,
      ['a']
    ),
    { ok: false, edges: 0 }
  );

  // Throwing getter on binding.authority
  const throwingBinding = {
    id: 'b1',
    nodeId: 'b',
    evidenceId: 'e1',
    requirements: ['req1'],
    get authority() {
      throw new Error('boom');
    },
  };
  assert.deepEqual(
    closeFrontiers(baseGraph({ bindings: [throwingBinding] }), plan, ['a']),
    { ok: false, edges: 0 }
  );

  // NaN and undefined minAuthority
  assert.deepEqual(
    closeFrontiers(graph, basePlan({ minAuthority: Number.NaN }), ['a']),
    { ok: false, edges: 0 }
  );
  assert.deepEqual(
    closeFrontiers(graph, basePlan({ minAuthority: undefined }), ['a']),
    { ok: false, edges: 0 }
  );

  // Sparse anchors array
  const sparseAnchors = new Array(2);
  sparseAnchors[0] = 'a';
  assert.deepEqual(closeFrontiers(graph, plan, sparseAnchors), {
    ok: false,
    edges: 0,
  });
});

test('closeFrontiers supports null-prototype objects (Object.create(null)) for graph, plan, bounds, frontierMap, relations, and bindings', () => {
  const nullBounds = Object.assign(Object.create(null), basePlan().bounds);
  const nullFrontierMap = Object.assign(Object.create(null), {
    supports: 'F_S',
  });
  const nullRelation = Object.assign(Object.create(null), {
    id: 'r1',
    from: 'a',
    relation: 'supports',
    to: 'b',
  });
  const nullBinding = Object.assign(Object.create(null), {
    id: 'b1',
    nodeId: 'b',
    evidenceId: 'e1',
    requirements: ['req1'],
  });
  const nullGraph = Object.assign(Object.create(null), baseGraph(), {
    relations: [nullRelation],
    bindings: [nullBinding],
  });
  const nullPlan = Object.assign(Object.create(null), basePlan(), {
    bounds: nullBounds,
    frontierMap: nullFrontierMap,
  });

  const outcome = closeFrontiers(nullGraph, nullPlan, ['a']);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});
