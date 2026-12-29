import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectCegQuality,
  inspectKarReadiness,
} from '../dist/experimental/kar/authoring/index.js';

const ROOT_A = `sha256-${'a'.repeat(64)}`;
const ROOT_B = `sha256-${'b'.repeat(64)}`;

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT_A,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: 10,
      },
    ],
    ...overrides,
  };
}

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 3,
    coverageMode: 'requirements',
    requirements: { F_S: ['req-1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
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

test('inspectCegQuality and inspectKarReadiness verify sidecar knowledgeRoot once and deep-snapshot graphs safely', () => {
  const graph = makeGraph();

  // Matching sidecar root succeeds.
  assert.equal(inspectCegQuality({ graph, knowledgeRoot: ROOT_A }).ok, true);
  assert.equal(
    inspectKarReadiness({ graph, knowledgeRoot: ROOT_A }, [makePlan()]).ok,
    true
  );

  // Mismatched, non-string, undefined, and throwing sidecar knowledgeRoot fail closed.
  for (const badSidecar of [
    { graph, knowledgeRoot: ROOT_B },
    { graph, knowledgeRoot: 123 },
    { graph, knowledgeRoot: undefined },
    {
      graph,
      get knowledgeRoot() {
        throw new Error('sidecar root boom');
      },
    },
  ]) {
    const q = inspectCegQuality(badSidecar);
    assert.equal(q.ok, false);
    assert.equal(q.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

    const r = inspectKarReadiness(badSidecar, []);
    assert.equal(r.ok, false);
    assert.equal(r.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }

  // Single-read TOCTOU sidecar root and nested binding authority.
  let rootReads = 0;
  let authReads = 0;
  const toctouGraph = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        get authority() {
          authReads += 1;
          return authReads === 1 ? 5 : -0;
        },
      },
    ],
  });
  const toctouSidecar = {
    graph: toctouGraph,
    get knowledgeRoot() {
      rootReads += 1;
      return rootReads === 1 ? ROOT_A : ROOT_B;
    },
  };
  const qOk = inspectCegQuality(toctouSidecar);
  assert.equal(qOk.ok, true);
  assert.equal(rootReads, 1);
  assert.equal(authReads, 1);
  assert.equal(qOk.quality.authorityBindingCount, 1);

  // Deep snapshot rejects -0, sparse/giant arrays, cycles, non-plain nested objects, and throwing nested getters.
  const cyclic = makeGraph();
  cyclic.provenance.loop = cyclic;

  const throwingNodes = makeGraph();
  Object.defineProperty(throwingNodes, 'nodes', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('nodes getter boom');
    },
  });

  for (const badGraph of [
    makeGraph({
      bindings: [
        {
          id: 'b1',
          nodeId: 'n1',
          evidenceId: 'e1',
          requirements: ['req-1'],
          authority: -0,
        },
      ],
    }),
    makeGraph({ nodes: new Array(2 ** 32 - 1) }),
    makeGraph({ provenance: Object.assign(new Date(), { producer: 'test' }) }),
    cyclic,
    throwingNodes,
  ]) {
    const t0 = Date.now();
    const res = inspectCegQuality(badGraph);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
    assert.ok(Date.now() - t0 < 2000);
  }
});

test('inspectKarReadiness deep-snapshots plans, preserves own __proto__ frontier mappings, and rejects unknown fields and non-plain prototype setters', () => {
  const graph = makeGraph();

  const cyclicPlan = makePlan();
  cyclicPlan.loop = cyclicPlan;

  const throwingPlan = makePlan();
  Object.defineProperty(throwingPlan, 'depth', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('plan depth boom');
    },
  });

  const sparsePlan = makePlan({
    requirements: {
      F_S: new Array(2 ** 32 - 1),
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
  });

  const badPlans = [
    makePlan({ depth: -0 }),
    Object.assign(new Date(), makePlan()),
    Object.create(makePlan()),
    sparsePlan,
    cyclicPlan,
    throwingPlan,
  ];
  const t0 = Date.now();
  const res = inspectKarReadiness(graph, badPlans);
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(res.ok, true);
  const invalidPaths = res.readiness.diagnostics
    .filter((d) => d.code === 'CEG_PLAN_INVALID')
    .map((d) => d.path);
  assert.deepEqual(
    invalidPaths,
    badPlans.map((_, idx) => `plans[${idx}]`)
  );

  // Single-read TOCTOU getter on plan fields.
  let depthReads = 0;
  const toctouPlan = makePlan();
  Object.defineProperty(toctouPlan, 'depth', {
    enumerable: true,
    configurable: true,
    get() {
      depthReads += 1;
      return depthReads === 1 ? 2 : -1;
    },
  });
  const okReadiness = inspectKarReadiness(graph, [toctouPlan]);
  assert.equal(okReadiness.ok, true);
  assert.equal(depthReads, 1);
  assert.deepEqual(okReadiness.readiness.mappedRelations, ['supports']);
  assert.deepEqual(okReadiness.readiness.unmappedRelations, []);

  // Own __proto__ frontierMap mapping is preserved on null-prototype copy.
  const protoGraph = makeGraph({
    relations: [{ id: 'r1', from: 'n1', relation: '__proto__', to: 'n2' }],
  });
  const protoPlan = makePlan({
    frontierMap: JSON.parse('{"__proto__":"F_S"}'),
  });
  const protoRes = inspectKarReadiness(protoGraph, [protoPlan]);
  assert.equal(protoRes.ok, true);
  assert.deepEqual(protoRes.readiness.mappedRelations, ['__proto__']);
  assert.deepEqual(protoRes.readiness.unmappedRelations, []);
  assert.equal(
    protoRes.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_UNMAPPED_RELATION'
    ),
    false
  );

  // Unknown own fields and custom-prototype setters fail closed without mutating Object.prototype.
  const unknownGraph = makeGraph({ qualitySnapshotTrap: 'x' });
  assert.equal(inspectCegQuality(unknownGraph).ok, false);
  const unknownPlanRes = inspectKarReadiness(graph, [
    makePlan({ qualitySnapshotTrap: 'y' }),
  ]);
  assert.equal(unknownPlanRes.ok, true);
  assert.ok(
    unknownPlanRes.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
    )
  );
  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'qualitySnapshotTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoTrappedGraph = Object.assign(Object.create(customProto), graph);
  Object.defineProperty(protoTrappedGraph, 'qualitySnapshotTrap', {
    value: 'x',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  assert.equal(inspectCegQuality(protoTrappedGraph).ok, false);
  const protoTrappedPlan = Object.assign(
    Object.create(customProto),
    makePlan()
  );
  Object.defineProperty(protoTrappedPlan, 'qualitySnapshotTrap', {
    value: 'y',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const trappedPlanRes = inspectKarReadiness(graph, [protoTrappedPlan]);
  assert.equal(trappedPlanRes.ok, true);
  assert.ok(
    trappedPlanRes.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
    )
  );
  assert.equal(setterFired, false);
});

test('isPlainObject rejects prototype-stripped Error/built-ins, own Symbol.toStringTag, and Object.create(Error.prototype) without structuredClone', () => {
  const graph = makeGraph();

  // Helper that attaches an enumerable spy getter to detect if snapshot copies before rejecting.
  let copiedProps = 0;
  function attachCopySpy(obj) {
    Object.defineProperty(obj, 'producer', {
      enumerable: true,
      configurable: true,
      get() {
        copiedProps += 1;
        return 'spy';
      },
    });
    return obj;
  }

  // Prototype-stripped Error (plain and with spoofed Symbol.toStringTag).
  const strippedError = attachCopySpy(
    Object.setPrototypeOf(new Error('boom'), null)
  );
  const spoofedStrippedError = attachCopySpy(
    Object.setPrototypeOf(new Error('spoof'), null)
  );
  Object.defineProperty(spoofedStrippedError, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });

  // Own throwing Symbol.toStringTag getter must never be invoked.
  let tagGetterCalls = 0;
  const throwingTagObj = attachCopySpy({ producer: 'x' });
  Object.defineProperty(throwingTagObj, Symbol.toStringTag, {
    enumerable: false,
    configurable: true,
    get() {
      tagGetterCalls += 1;
      throw new Error('toStringTag getter should not run');
    },
  });

  // Object.create(Error.prototype) must be rejected.
  const errorProtoChild = attachCopySpy(Object.create(Error.prototype));

  // Prototype-stripped built-ins must be rejected before snapshot copy.
  const strippedDate = attachCopySpy(Object.setPrototypeOf(new Date(), null));
  const strippedMap = attachCopySpy(Object.setPrototypeOf(new Map(), null));
  const strippedSet = attachCopySpy(Object.setPrototypeOf(new Set(), null));
  const strippedWeakSet = attachCopySpy(
    Object.setPrototypeOf(new WeakSet(), null)
  );
  const strippedResolvedPromise = attachCopySpy(
    Object.setPrototypeOf(Promise.resolve(1), null)
  );
  const strippedRejectedPromise = attachCopySpy(
    Object.setPrototypeOf(Promise.reject(new Error('rejected probe')), null)
  );
  const strippedTypedArray = attachCopySpy(
    Object.setPrototypeOf(new Uint8Array(2), null)
  );

  // Legitimate null-prototype plain graph must still be accepted.
  function toNullProto(value) {
    if (Array.isArray(value)) return value.map(toNullProto);
    if (!value || typeof value !== 'object') return value;
    const out = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
      Object.defineProperty(out, k, {
        value: toNullProto(v),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }

  const origIsErrorDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  const origStructuredCloneDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;
  try {
    // Simulate Node 20/22 where Error.isError is absent and fail if structuredClone is called.
    delete Error.isError;
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      writable: true,
      value() {
        cloneCalls += 1;
        throw new Error('structuredClone must not be called');
      },
    });

    const badValues = [
      strippedError,
      spoofedStrippedError,
      throwingTagObj,
      errorProtoChild,
      strippedDate,
      strippedMap,
      strippedSet,
      strippedWeakSet,
      strippedResolvedPromise,
      strippedRejectedPromise,
      strippedTypedArray,
    ];

    for (const bad of badValues) {
      const top = inspectCegQuality(bad);
      assert.equal(top.ok, false);
      assert.equal(top.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

      const sidecar = inspectCegQuality({ graph: bad, knowledgeRoot: ROOT_A });
      assert.equal(sidecar.ok, false);
      assert.equal(sidecar.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

      const nested = inspectCegQuality(makeGraph({ provenance: bad }));
      assert.equal(nested.ok, false);
      assert.equal(nested.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

      const planRes = inspectKarReadiness(graph, [bad]);
      assert.equal(planRes.ok, true);
      assert.ok(
        planRes.readiness.diagnostics.some(
          (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
        )
      );
    }

    assert.equal(copiedProps, 0);
    assert.equal(tagGetterCalls, 0);

    // Legitimate null-prototype plain graph & plan with enumerable getters still pass cleanly.
    const nullGraph = toNullProto(makeGraph());
    let producerReads = 0;
    Object.defineProperty(nullGraph.provenance, 'producer', {
      enumerable: true,
      configurable: true,
      get() {
        producerReads += 1;
        return 'null-proto-test';
      },
    });

    const nullPlan = toNullProto(makePlan());
    let depthReads = 0;
    Object.defineProperty(nullPlan, 'depth', {
      enumerable: true,
      configurable: true,
      get() {
        depthReads += 1;
        return 2;
      },
    });

    const qRes = inspectCegQuality(nullGraph);
    assert.equal(qRes.ok, true);
    assert.equal(producerReads, 1);

    const rRes = inspectKarReadiness(nullGraph, [nullPlan]);
    assert.equal(rRes.ok, true);
    assert.equal(producerReads, 2);
    assert.equal(depthReads, 1);
    assert.deepEqual(rRes.readiness.mappedRelations, ['supports']);

    assert.equal(cloneCalls, 0);
  } finally {
    if (origIsErrorDesc) {
      Object.defineProperty(Error, 'isError', origIsErrorDesc);
    }
    if (origStructuredCloneDesc) {
      Object.defineProperty(
        globalThis,
        'structuredClone',
        origStructuredCloneDesc
      );
    } else {
      delete globalThis.structuredClone;
    }
  }
});
