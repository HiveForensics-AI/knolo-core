import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFrontiers } from '../dist/closure.js';

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n0' }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 64,
    },
    lexical: null,
    ...overrides,
  };
}

test('closeFrontiers ignores Object.prototype keys in frontierMap instead of traversing toString/constructor relations', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [
      { id: 'r1', from: 'n0', relation: 'toString', to: 'n1' },
      { id: 'r2', from: 'n0', relation: 'constructor', to: 'n1' },
    ],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] }],
  };

  const out = closeFrontiers(graph, makePlan(), ['n0']);
  assert.equal(out.ok, true);
  assert.equal(out.edges, 0);
  assert.deepEqual(out.frontiers.F_S, []);
});

test('closeFrontiers deduplicates anchors and fails closed on sparse anchors or NaN/negative bounds', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [{ id: 'r1', from: 'n0', relation: 'supports', to: 'n1' }],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] }],
  };

  const deduped = closeFrontiers(
    graph,
    makePlan({
      bounds: {
        maxAnchorNodes: 1,
        maxClosureNodes: 2,
        maxClosureEdges: 1,
        maxFrontierEvidence: 4,
        maxRequirementsPerFrontier: 4,
        maxEvidenceBindings: 4,
        maxCoverVisits: 16,
      },
    }),
    ['n0', 'n0']
  );
  assert.equal(deduped.ok, true);
  assert.equal(deduped.edges, 1);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 'n0';
  const sparseAnchors = Object.setPrototypeOf(['n0', ,], sparseProto);
  assert.equal(closeFrontiers(graph, makePlan(), sparseAnchors).ok, false);

  const { proxy: revokedAnchors, revoke: revokeAnchors } = Proxy.revocable(
    ['n0'],
    {}
  );
  revokeAnchors();
  assert.deepEqual(closeFrontiers(graph, makePlan(), revokedAnchors), {
    ok: false,
    edges: 0,
  });

  const { proxy: revokedPlan, revoke: revokePlan } = Proxy.revocable(
    makePlan(),
    {}
  );
  revokePlan();
  assert.deepEqual(closeFrontiers(graph, revokedPlan, ['n0']), {
    ok: false,
    edges: 0,
  });

  assert.equal(
    closeFrontiers(graph, makePlan({ depth: Number.NaN }), ['n0']).ok,
    false
  );
  assert.equal(
    closeFrontiers(
      graph,
      makePlan({
        bounds: { ...makePlan().bounds, maxClosureEdges: Number.NaN },
      }),
      ['n0']
    ).ok,
    false
  );
});

test('closeFrontiers fails closed on -0 bounds/length, revoked frontierMap/graph, and single-reads depth/anchors', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [{ id: 'r1', from: 'n0', relation: 'supports', to: 'n1' }],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] }],
  };

  assert.equal(
    closeFrontiers(graph, makePlan({ depth: -0 }), ['n0']).ok,
    false
  );
  assert.equal(
    closeFrontiers(
      graph,
      makePlan({ bounds: { ...makePlan().bounds, maxClosureEdges: -0 } }),
      ['n0']
    ).ok,
    false
  );

  const negZeroAnchors = new Proxy(['n0'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(closeFrontiers(graph, makePlan(), negZeroAnchors).ok, false);

  const { proxy: revokedMap, revoke: revokeMap } = Proxy.revocable({}, {});
  revokeMap();
  assert.deepEqual(
    closeFrontiers(graph, makePlan({ frontierMap: revokedMap }), ['n0']),
    { ok: false, edges: 0 }
  );

  const { proxy: revokedGraph, revoke: revokeGraph } = Proxy.revocable(
    graph,
    {}
  );
  revokeGraph();
  assert.deepEqual(closeFrontiers(revokedGraph, makePlan(), ['n0']), {
    ok: false,
    edges: 0,
  });

  const throwingMap = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new TypeError('map-desc-boom');
      },
    }
  );
  assert.deepEqual(
    closeFrontiers(graph, makePlan({ frontierMap: throwingMap }), ['n0']),
    { ok: false, edges: 0 }
  );

  let depthReads = 0;
  const singleReadPlan = makePlan();
  Object.defineProperty(singleReadPlan, 'depth', {
    enumerable: true,
    get() {
      depthReads += 1;
      return depthReads === 1 ? 0 : 2;
    },
  });
  const resDepth = closeFrontiers(graph, singleReadPlan, ['n0']);
  assert.equal(depthReads, 1);
  assert.equal(resDepth.ok, true);
  assert.equal(resDepth.edges, 0);
});

test('closeFrontiers snapshots relations/bindings/bounds/frontierMap/lexical once and rejects NaN length, exotic frontierMap/bounds, and throwing lexical', () => {
  const baseGraph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [{ id: 'r1', from: 'n0', relation: 'supports', to: 'n1' }],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] }],
  };

  // 1. Single-read TOCTOU: flipping getters on relations, bindings, bounds, frontierMap must not crash or bypass.
  const counts = { relations: 0, bindings: 0, bounds: 0, frontierMap: 0 };
  const toctouGraph = {
    version: 1,
    knowledgeRoot: baseGraph.knowledgeRoot,
    provenance: baseGraph.provenance,
    nodes: baseGraph.nodes,
  };
  Object.defineProperty(toctouGraph, 'relations', {
    enumerable: true,
    get() {
      counts.relations += 1;
      return counts.relations === 1 ? baseGraph.relations : null;
    },
  });
  Object.defineProperty(toctouGraph, 'bindings', {
    enumerable: true,
    get() {
      counts.bindings += 1;
      return counts.bindings === 1 ? baseGraph.bindings : null;
    },
  });
  const toctouPlan = makePlan();
  const realBounds = toctouPlan.bounds;
  const realMap = toctouPlan.frontierMap;
  Object.defineProperty(toctouPlan, 'bounds', {
    enumerable: true,
    get() {
      counts.bounds += 1;
      return counts.bounds === 1 ? realBounds : null;
    },
  });
  Object.defineProperty(toctouPlan, 'frontierMap', {
    enumerable: true,
    get() {
      counts.frontierMap += 1;
      return counts.frontierMap === 1 ? realMap : null;
    },
  });
  const resToctou = closeFrontiers(toctouGraph, toctouPlan, ['n0']);
  assert.equal(resToctou.ok, true);
  assert.equal(resToctou.edges, 1);
  assert.deepEqual(counts, {
    relations: 1,
    bindings: 1,
    bounds: 1,
    frontierMap: 1,
  });

  // 2. Proxy bindings/relations with length: NaN or -0 fail closed.
  for (const badLen of [Number.NaN, -0]) {
    const badBindings = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.deepEqual(
      closeFrontiers({ ...baseGraph, bindings: badBindings }, makePlan(), [
        'n0',
      ]),
      { ok: false, edges: 0 }
    );
    const badRelations = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.deepEqual(
      closeFrontiers({ ...baseGraph, relations: badRelations }, makePlan(), [
        'n0',
      ]),
      { ok: false, edges: 0 }
    );
  }

  // 3. Exotic frontierMap and bounds (stripped WeakRef, FinalizationRegistry, rejected Promise, Error, Map) fail closed.
  const rejected = Promise.reject(new Error('closure-probe'));
  rejected.catch(() => {});
  const exoticMaps = [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
      supports: 'F_S',
    }),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      { supports: 'F_S' }
    ),
    Object.assign(Object.setPrototypeOf(rejected, null), { supports: 'F_S' }),
    Object.assign(Object.setPrototypeOf(new Error('x'), null), {
      supports: 'F_S',
    }),
    Object.assign(Object.setPrototypeOf(new Map(), null), { supports: 'F_S' }),
  ];
  for (const badMap of exoticMaps) {
    assert.deepEqual(
      closeFrontiers(baseGraph, makePlan({ frontierMap: badMap }), ['n0']),
      { ok: false, edges: 0 }
    );
  }
  const exoticBounds = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    makePlan().bounds
  );
  assert.deepEqual(
    closeFrontiers(baseGraph, makePlan({ bounds: exoticBounds }), ['n0']),
    { ok: false, edges: 0 }
  );

  // 4. Throwing lexical getter, revoked lexical Proxy, and sparse lexical.evidenceIds fail closed.
  const throwingLexPlan = makePlan();
  Object.defineProperty(throwingLexPlan, 'lexical', {
    enumerable: true,
    get() {
      throw new Error('lexical boom');
    },
  });
  assert.deepEqual(closeFrontiers(baseGraph, throwingLexPlan, ['n0']), {
    ok: false,
    edges: 0,
  });

  const { proxy: revokedLex, revoke: revokeLex } = Proxy.revocable({}, {});
  revokeLex();
  assert.deepEqual(
    closeFrontiers(baseGraph, makePlan({ lexical: revokedLex }), ['n0']),
    { ok: false, edges: 0 }
  );

  const sparseLexIds = new Array(2);
  sparseLexIds[0] = 'e1';
  assert.deepEqual(
    closeFrontiers(
      baseGraph,
      makePlan({ lexical: { frontier: 'F_S', evidenceIds: sparseLexIds } }),
      ['n0']
    ),
    { ok: false, edges: 0 }
  );
});
