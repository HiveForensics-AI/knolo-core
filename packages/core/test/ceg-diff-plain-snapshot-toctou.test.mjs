import assert from 'node:assert/strict';
import test from 'node:test';
import { diffCegGraphs } from '../dist/experimental/kar/authoring/diff.js';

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

test('diffCegGraphs rejects non-plain wrappers, non-plain graphs, and non-plain nested entries while accepting null-prototype records', () => {
  const base = makeGraph();
  class Custom {}

  for (const badSide of [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(new Set(), base),
    Object.assign(new Custom(), base),
    Object.assign(Object.create({ inherited: 1 }), base),
    Object.assign(new Date(), { graph: base }),
    { graph: Object.assign(new Date(), base) },
    { graph: Object.assign(new Custom(), base) },
    makeGraph({ provenance: Object.assign(new Date(), { producer: 'test' }) }),
    makeGraph({
      nodes: [Object.assign(new Custom(), { id: 'n1' }), { id: 'n2' }],
    }),
  ]) {
    const res = diffCegGraphs(badSide, base);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }

  const nullProtoGraph = Object.assign(Object.create(null), base);
  const nullProtoSidecar = Object.assign(Object.create(null), {
    graph: nullProtoGraph,
    knowledgeRoot: ROOT_A,
  });
  const ok = diffCegGraphs(nullProtoSidecar, base);
  assert.equal(ok.ok, true);
  assert.equal(ok.semanticRoot.changed, false);
});

test('diffCegGraphs reads graph, knowledgeRoot, and nested getters once and catches throwing getters', () => {
  const base = makeGraph();
  let graphReads = 0;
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
          return authReads === 1 ? 25 : 999;
        },
      },
    ],
  });

  const toctouSidecar = {
    get graph() {
      graphReads += 1;
      return graphReads === 1 ? toctouGraph : null;
    },
    get knowledgeRoot() {
      rootReads += 1;
      return rootReads === 1 ? ROOT_A : ROOT_B;
    },
  };

  const res = diffCegGraphs(base, toctouSidecar);
  assert.equal(res.ok, true);
  assert.equal(graphReads, 1);
  assert.equal(rootReads, 1);
  assert.equal(authReads, 1);
  assert.equal(res.authority.length, 1);
  assert.equal(res.authority[0].after, 25);

  // Mismatched knowledgeRoot on first read fails even if second read would match.
  let badRootReads = 0;
  const mismatchSidecar = {
    graph: base,
    get knowledgeRoot() {
      badRootReads += 1;
      return badRootReads === 1 ? ROOT_B : ROOT_A;
    },
  };
  assert.equal(diffCegGraphs(mismatchSidecar, base).ok, false);
  assert.equal(badRootReads, 1);

  const throwingNodesGraph = makeGraph();
  Object.defineProperty(throwingNodesGraph, 'nodes', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('nodes getter boom');
    },
  });

  for (const throwingSide of [
    {
      get graph() {
        throw new Error('graph getter boom');
      },
    },
    {
      graph: base,
      get knowledgeRoot() {
        throw new Error('root getter boom');
      },
    },
    throwingNodesGraph,
  ]) {
    const failed = diffCegGraphs(throwingSide, base);
    assert.equal(failed.ok, false);
    assert.equal(failed.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }
});

test('diffCegGraphs rejects -0, sparse/giant/mutating arrays, cycles, deep nesting, DAGs, and non-plain prototype setters', () => {
  const base = makeGraph();

  // -0 authority rejected.
  const negZero = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: -0,
      },
    ],
  });
  assert.equal(diffCegGraphs(negZero, base).ok, false);

  // Sparse and giant sparse arrays rejected promptly without pre-allocation.
  const giantSparse = makeGraph({ nodes: new Array(2 ** 32 - 1) });
  const t0 = Date.now();
  assert.equal(diffCegGraphs(giantSparse, base).ok, false);
  assert.ok(Date.now() - t0 < 2000, 'giant sparse array must fail promptly');

  const sparseReqs = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1', ,],
      },
    ],
  });
  assert.equal(diffCegGraphs(sparseReqs, base).ok, false);

  // Length-mutating array fails closed.
  const growingNodes = [{ id: 'n1' }];
  Object.defineProperty(growingNodes, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growingNodes.push({ id: 'n2' });
      return { id: 'n1' };
    },
  });
  assert.equal(
    diffCegGraphs(makeGraph({ nodes: growingNodes }), base).ok,
    false
  );

  // Cyclic graph fails closed.
  const cyclic = makeGraph();
  cyclic.provenance.self = cyclic;
  assert.equal(diffCegGraphs(cyclic, base).ok, false);

  // Deep nesting fails closed.
  let deep = { id: 'leaf' };
  for (let i = 0; i < 64; i += 1) deep = { next: deep };
  assert.equal(diffCegGraphs(deep, base).ok, false);

  // Acyclic DAG fails closed promptly via node budget.
  let dag = { v: 1 };
  for (let i = 0; i < 40; i += 1) dag = { a: dag, b: dag };
  const t1 = Date.now();
  assert.equal(diffCegGraphs(dag, base).ok, false);
  assert.ok(Date.now() - t1 < 2000, 'DAG must fail promptly');

  // Unknown own fields and custom-prototype setters fail closed without mutating Object.prototype.
  const unknownFieldGraph = makeGraph({ diffSnapshotTrap: 'x' });
  assert.equal(diffCegGraphs(unknownFieldGraph, base).ok, false);
  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'diffSnapshotTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoTrapped = Object.assign(Object.create(customProto), base);
  Object.defineProperty(protoTrapped, 'diffSnapshotTrap', {
    value: 'x',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  assert.equal(diffCegGraphs(protoTrapped, base).ok, false);
  assert.equal(setterFired, false);
  const protoOwnGraph = makeGraph(
    JSON.parse('{"__proto__":{"polluted":true}}')
  );
  assert.equal(diffCegGraphs(protoOwnGraph, base).ok, false);
  assert.equal({}.polluted, undefined);
});

test('diffCegGraphs rejects prototype-stripped built-in brands and own Symbol.toStringTag before snapshot copy', () => {
  const base = makeGraph();

  function makeArgs() {
    return arguments;
  }

  function withCopySpy(target) {
    let reads = 0;
    Object.defineProperty(target, 'version', {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return 1;
      },
    });
    return { target, getReads: () => reads };
  }

  const strippedError = withCopySpy(
    Object.assign(Object.setPrototypeOf(new Error('boom'), null), base)
  );
  const strippedMap = withCopySpy(
    Object.assign(Object.setPrototypeOf(new Map(), null), base)
  );
  const strippedSet = withCopySpy(
    Object.assign(Object.setPrototypeOf(new Set(), null), base)
  );
  const strippedWeakMap = withCopySpy(
    Object.assign(Object.setPrototypeOf(new WeakMap(), null), base)
  );
  const strippedWeakSet = withCopySpy(
    Object.assign(Object.setPrototypeOf(new WeakSet(), null), base)
  );
  const strippedResolvedPromise = withCopySpy(
    Object.assign(Object.setPrototypeOf(Promise.resolve('ok'), null), base)
  );
  const strippedRejectedPromise = withCopySpy(
    Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('rejected boom')), null),
      base
    )
  );
  const strippedDate = withCopySpy(
    Object.assign(Object.setPrototypeOf(new Date(), null), base)
  );
  const strippedRegExp = withCopySpy(
    Object.assign(Object.setPrototypeOf(/boom/, null), base)
  );
  const strippedTypedArray = withCopySpy(
    Object.assign(Object.setPrototypeOf(new Uint8Array(1), null), base)
  );
  const strippedDataView = withCopySpy(
    Object.assign(
      Object.setPrototypeOf(new DataView(new ArrayBuffer(1)), null),
      base
    )
  );
  const strippedArrayBuffer = withCopySpy(
    Object.assign(Object.setPrototypeOf(new ArrayBuffer(1), null), base)
  );
  const strippedArgs = withCopySpy(
    Object.assign(Object.setPrototypeOf(makeArgs(), null), base)
  );
  const errorProtoObj = withCopySpy(
    Object.assign(Object.create(Error.prototype), base)
  );

  for (const spy of [
    strippedError,
    strippedMap,
    strippedSet,
    strippedWeakMap,
    strippedWeakSet,
    strippedResolvedPromise,
    strippedRejectedPromise,
    strippedDate,
    strippedRegExp,
    strippedTypedArray,
    strippedDataView,
    strippedArrayBuffer,
    strippedArgs,
    errorProtoObj,
  ]) {
    const res = diffCegGraphs(spy.target, base);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
    assert.equal(spy.getReads(), 0);
  }

  // Also reject prototype-stripped Error nested inside graph provenance before copying.
  let nestedReads = 0;
  const nestedError = Object.setPrototypeOf(new Error('nested boom'), null);
  Object.defineProperty(nestedError, 'producer', {
    enumerable: true,
    configurable: true,
    get() {
      nestedReads += 1;
      return 'evil';
    },
  });
  const nestedRes = diffCegGraphs(makeGraph({ provenance: nestedError }), base);
  assert.equal(nestedRes.ok, false);
  assert.equal(nestedRes.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  assert.equal(nestedReads, 0);

  let nestedPromiseReads = 0;
  const nestedPromise = Object.setPrototypeOf(
    Promise.reject(new Error('nested rejected')),
    null
  );
  Object.defineProperty(nestedPromise, 'producer', {
    enumerable: true,
    configurable: true,
    get() {
      nestedPromiseReads += 1;
      return 'evil';
    },
  });
  const nestedPromiseRes = diffCegGraphs(
    makeGraph({ provenance: nestedPromise }),
    base
  );
  assert.equal(nestedPromiseRes.ok, false);
  assert.equal(nestedPromiseRes.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  assert.equal(nestedPromiseReads, 0);

  // Reject own Symbol.toStringTag (including throwing getter tag) without invoking tag getter.
  let tagGetterCalls = 0;
  const taggedObj = makeGraph();
  Object.defineProperty(taggedObj, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      throw new Error('toStringTag getter should not run');
    },
  });
  const taggedRes = diffCegGraphs(taggedObj, base);
  assert.equal(taggedRes.ok, false);
  assert.equal(taggedRes.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  assert.equal(tagGetterCalls, 0);

  const nullProtoTagged = Object.assign(Object.create(null), base);
  Object.defineProperty(nullProtoTagged, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  assert.equal(diffCegGraphs(nullProtoTagged, base).ok, false);
  assert.equal(tagGetterCalls, 0);

  // Legitimate null-prototype plain graph remains accepted.
  const nullPlain = Object.assign(Object.create(null), base, {
    provenance: Object.assign(Object.create(null), { producer: 'test' }),
  });
  const ok = diffCegGraphs(nullPlain, base);
  assert.equal(ok.ok, true);
  assert.equal(ok.semanticRoot.changed, false);
});

test('diffCegGraphs rejects stripped Error and reads plain getter once on Node 20/22 without structuredClone', async () => {
  const base = makeGraph();
  const originalIsErrorDescriptor = Object.getOwnPropertyDescriptor(
    Error,
    'isError'
  );
  const originalStructuredCloneDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;
  try {
    if (originalIsErrorDescriptor?.configurable) {
      delete Error.isError;
    } else {
      Object.defineProperty(Error, 'isError', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      writable: true,
      value() {
        cloneCalls += 1;
        throw new Error('structuredClone must not be called');
      },
    });
    const { diffCegGraphs: diffNode20 } =
      await import('../dist/experimental/kar/authoring/diff.js?node20-sim');

    let errReads = 0;
    const strippedError = Object.assign(
      Object.setPrototypeOf(new Error('node20 boom'), null),
      base
    );
    Object.defineProperty(strippedError, 'version', {
      enumerable: true,
      configurable: true,
      get() {
        errReads += 1;
        return 1;
      },
    });
    assert.equal(diffNode20(strippedError, base).ok, false);
    assert.equal(errReads, 0);

    let spoofedTagReads = 0;
    const spoofedError = Object.assign(
      Object.setPrototypeOf(new Error('spoofed'), null),
      base
    );
    Object.defineProperty(spoofedError, Symbol.toStringTag, {
      configurable: true,
      get() {
        spoofedTagReads += 1;
        return 'Object';
      },
    });
    assert.equal(diffNode20(spoofedError, base).ok, false);
    assert.equal(spoofedTagReads, 0);

    let resolvedPromiseReads = 0;
    const strippedResolved = Object.assign(
      Object.setPrototypeOf(Promise.resolve('ok'), null),
      base
    );
    Object.defineProperty(strippedResolved, 'version', {
      enumerable: true,
      configurable: true,
      get() {
        resolvedPromiseReads += 1;
        return 1;
      },
    });
    assert.equal(diffNode20(strippedResolved, base).ok, false);
    assert.equal(resolvedPromiseReads, 0);

    let rejectedPromiseReads = 0;
    const strippedRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('node20 reject')), null),
      base
    );
    Object.defineProperty(strippedRejected, 'version', {
      enumerable: true,
      configurable: true,
      get() {
        rejectedPromiseReads += 1;
        return 1;
      },
    });
    assert.equal(diffNode20(strippedRejected, base).ok, false);
    assert.equal(rejectedPromiseReads, 0);

    let weakSetReads = 0;
    const strippedWeakSet = Object.assign(
      Object.setPrototypeOf(new WeakSet(), null),
      base
    );
    Object.defineProperty(strippedWeakSet, 'version', {
      enumerable: true,
      configurable: true,
      get() {
        weakSetReads += 1;
        return 1;
      },
    });
    assert.equal(diffNode20(strippedWeakSet, base).ok, false);
    assert.equal(weakSetReads, 0);

    let authReads = 0;
    const plainWithGetter = Object.assign(Object.create(null), base, {
      bindings: [
        {
          id: 'b1',
          nodeId: 'n1',
          evidenceId: 'e1',
          requirements: ['req-1'],
          get authority() {
            authReads += 1;
            return authReads === 1 ? 42 : 999;
          },
        },
      ],
    });
    const ok = diffNode20(base, plainWithGetter);
    assert.equal(ok.ok, true);
    assert.equal(authReads, 1);
    assert.equal(ok.authority[0]?.after, 42);
    assert.equal(cloneCalls, 0);
  } finally {
    if (originalIsErrorDescriptor) {
      Object.defineProperty(Error, 'isError', originalIsErrorDescriptor);
    }
    if (originalStructuredCloneDescriptor) {
      Object.defineProperty(
        globalThis,
        'structuredClone',
        originalStructuredCloneDescriptor
      );
    } else {
      delete globalThis.structuredClone;
    }
  }
});
