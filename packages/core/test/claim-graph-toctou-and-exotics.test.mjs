import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalEvidence,
  getClaimGraph,
  validateClaimGraph,
} from '../dist/graph/claim_graph.js';

function makeArguments() {
  return (function () {
    return arguments;
  })(1, 2);
}

function exoticInstances() {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const spoofedTag = {};
  Object.defineProperty(spoofedTag, Symbol.toStringTag, { value: 'Object' });
  const list = [
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(/abc/, Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(1), Object.prototype),
    Object.setPrototypeOf(new ArrayBuffer(8), Object.prototype),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(8)), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(42), Object.prototype),
    Object.setPrototypeOf(new String('s'), Object.prototype),
    Object.setPrototypeOf(makeArguments(), Object.prototype),
    strippedError,
    spoofedTag,
  ];
  if (typeof WeakRef === 'function') {
    list.push(Object.setPrototypeOf(new WeakRef({}), Object.prototype));
  }
  if (typeof FinalizationRegistry === 'function') {
    list.push(
      Object.setPrototypeOf(
        new FinalizationRegistry(() => {}),
        Object.prototype
      )
    );
  }
  return list;
}

test('validateClaimGraph rejects reparented and prototype-stripped exotic built-ins across graph, nodes, props, and edges', () => {
  for (const exotic of exoticInstances()) {
    const asGraph = Object.assign(exotic, {
      version: 1,
      nodes: [],
      edges: [],
    });
    assert.equal(validateClaimGraph(asGraph), null);
  }

  for (const exotic of exoticInstances()) {
    const asNode = Object.assign(exotic, { id: 'n1', label: 'Node 1' });
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [asNode], edges: [] }),
      null
    );
  }

  for (const exotic of exoticInstances()) {
    const asProps = Object.assign(exotic, { k: 'v' });
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [{ id: 'n1', label: 'Node 1', props: asProps }],
        edges: [],
      }),
      null
    );
  }

  for (const exotic of exoticInstances()) {
    const asEdge = Object.assign(exotic, {
      id: 'e1',
      from: 'n1',
      p: 'rel',
      to: 'n1',
    });
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [], edges: [asEdge] }),
      null
    );
  }
});

test('validateClaimGraph snapshots fields in a single read and prevents stateful-getter TOCTOU injection', () => {
  const counts = {
    version: 0,
    nodes: 0,
    edges: 0,
    nodeId: 0,
    nodeLabel: 0,
    nodeProps: 0,
    propVal: 0,
    edgeId: 0,
    edgeFrom: 0,
    edgeP: 0,
    edgeTo: 0,
    edgeActor: 0,
    edgeTs: 0,
    edgeEvidence: 0,
  };

  const props = {};
  Object.defineProperty(props, 'role', {
    enumerable: true,
    get() {
      counts.propVal += 1;
      return counts.propVal === 1 ? 'primary' : 999;
    },
  });

  const node = {};
  Object.defineProperty(node, 'id', {
    enumerable: true,
    get() {
      counts.nodeId += 1;
      return counts.nodeId === 1 ? 'n1' : 12345;
    },
  });
  Object.defineProperty(node, 'label', {
    enumerable: true,
    get() {
      counts.nodeLabel += 1;
      return counts.nodeLabel === 1 ? 'Alpha Claim' : null;
    },
  });
  Object.defineProperty(node, 'props', {
    enumerable: true,
    get() {
      counts.nodeProps += 1;
      return counts.nodeProps === 1 ? props : { role: 123 };
    },
  });

  const edge = {};
  Object.defineProperty(edge, 'id', {
    enumerable: true,
    get() {
      counts.edgeId += 1;
      return counts.edgeId === 1 ? 'e1' : {};
    },
  });
  Object.defineProperty(edge, 'from', {
    enumerable: true,
    get() {
      counts.edgeFrom += 1;
      return counts.edgeFrom === 1 ? 'n1' : 0;
    },
  });
  Object.defineProperty(edge, 'p', {
    enumerable: true,
    get() {
      counts.edgeP += 1;
      return counts.edgeP === 1 ? 'supports' : false;
    },
  });
  Object.defineProperty(edge, 'to', {
    enumerable: true,
    get() {
      counts.edgeTo += 1;
      return counts.edgeTo === 1 ? 'n1' : undefined;
    },
  });
  Object.defineProperty(edge, 'actor', {
    enumerable: true,
    get() {
      counts.edgeActor += 1;
      return counts.edgeActor === 1 ? 'auditor' : 42;
    },
  });
  Object.defineProperty(edge, 'ts', {
    enumerable: true,
    get() {
      counts.edgeTs += 1;
      return counts.edgeTs === 1 ? -0 : Number.NaN;
    },
  });
  Object.defineProperty(edge, 'evidence', {
    enumerable: true,
    get() {
      counts.edgeEvidence += 1;
      return counts.edgeEvidence === 1 ? [4, 1, 4] : 'not-an-array';
    },
  });

  const root = {};
  Object.defineProperty(root, 'version', {
    enumerable: true,
    get() {
      counts.version += 1;
      return counts.version === 1 ? 1 : 99;
    },
  });
  Object.defineProperty(root, 'nodes', {
    enumerable: true,
    get() {
      counts.nodes += 1;
      return counts.nodes === 1 ? [node] : 'bad';
    },
  });
  Object.defineProperty(root, 'edges', {
    enumerable: true,
    get() {
      counts.edges += 1;
      return counts.edges === 1 ? [edge] : 'bad';
    },
  });

  const graph = validateClaimGraph(root);
  assert.ok(graph);
  for (const [k, v] of Object.entries(counts)) {
    assert.equal(v, 1, `Expected single read for ${k}, got ${v}`);
  }
  assert.equal(graph.nodes[0].id, 'n1');
  assert.equal(graph.nodes[0].label, 'Alpha Claim');
  assert.equal(graph.nodes[0].props.role, 'primary');
  assert.equal(graph.edges[0].id, 'e1');
  assert.equal(graph.edges[0].actor, 'auditor');
  assert.equal(Object.is(graph.edges[0].ts, 0), true);
  assert.deepEqual(graph.edges[0].evidence, [1, 4]);
});

test('validateClaimGraph fails closed on mid-iteration array mutation and canonicalEvidence drops unsafe integers', () => {
  const mutatingNodes = [{ id: 'n0', label: 'Zero' }, null];
  Object.defineProperty(mutatingNodes, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingNodes.pop();
      return { id: 'n0', label: 'Zero' };
    },
  });
  assert.equal(
    validateClaimGraph({ version: 1, nodes: mutatingNodes, edges: [] }),
    null
  );

  const mutatingEdges = [{ id: 'e0', from: 'a', p: 'r', to: 'b' }, null];
  Object.defineProperty(mutatingEdges, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingEdges.push({ id: 'e2', from: 'a', p: 'r', to: 'b' });
      return { id: 'e0', from: 'a', p: 'r', to: 'b' };
    },
  });
  assert.equal(
    validateClaimGraph({ version: 1, nodes: [], edges: mutatingEdges }),
    null
  );

  const mutatingEvidence = [1, 2];
  Object.defineProperty(mutatingEvidence, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingEvidence.push(99);
      return 1;
    },
  });
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        { id: 'e0', from: 'a', p: 'r', to: 'b', evidence: mutatingEvidence },
      ],
    }),
    null
  );

  assert.deepEqual(
    canonicalEvidence([
      3,
      0,
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER + 1,
      1e25,
      -1,
      1.5,
    ]),
    [0, 3, Number.MAX_SAFE_INTEGER]
  );
});

test('validateClaimGraph, canonicalEvidence, and getClaimGraph fail closed on revoked and mid-traversal self-revoking Proxies', () => {
  function revokedObjectProxy() {
    const { proxy, revoke } = Proxy.revocable(
      { version: 1, nodes: [], edges: [] },
      {}
    );
    revoke();
    return proxy;
  }

  function revokedArrayProxy() {
    const { proxy, revoke } = Proxy.revocable([1, 2], {});
    revoke();
    return proxy;
  }

  for (const makeRevoked of [revokedObjectProxy, revokedArrayProxy]) {
    assert.equal(validateClaimGraph(makeRevoked()), null);
    assert.equal(
      validateClaimGraph({ version: 1, nodes: makeRevoked(), edges: [] }),
      null
    );
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [], edges: makeRevoked() }),
      null
    );
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [makeRevoked()], edges: [] }),
      null
    );
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [{ id: 'n1', label: 'Node 1', props: makeRevoked() }],
        edges: [],
      }),
      null
    );
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [], edges: [makeRevoked()] }),
      null
    );
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [],
        edges: [
          {
            id: 'e1',
            from: 'n1',
            p: 'rel',
            to: 'n1',
            evidence: makeRevoked(),
          },
        ],
      }),
      null
    );
    assert.deepEqual(canonicalEvidence(makeRevoked()), []);
    assert.equal(getClaimGraph(makeRevoked()), null);
  }

  // Sibling getter revoking nodes proxy after Array.isArray(rawNodes) passes
  const nodesRevocable = Proxy.revocable([{ id: 'n1', label: 'Node 1' }], {});
  const crossRevokingGraph = {
    version: 1,
    nodes: nodesRevocable.proxy,
    get edges() {
      nodesRevocable.revoke();
      return [];
    },
  };
  assert.equal(validateClaimGraph(crossRevokingGraph), null);

  // Node proxy that revokes itself after isPlainObject passes
  const selfRevokingNode = (() => {
    let ref;
    const target = { id: 'n1', label: 'Node 1' };
    ref = Proxy.revocable(target, {
      get(obj, prop, receiver) {
        if (prop === 'label') {
          ref.revoke();
          return Reflect.get(obj, prop, receiver);
        }
        return Reflect.get(obj, prop, receiver);
      },
    });
    return ref.proxy;
  })();
  assert.equal(
    validateClaimGraph({ version: 1, nodes: [selfRevokingNode], edges: [] }),
    null
  );

  // Props proxy that revokes itself during Object.keys / value read
  const selfRevokingProps = (() => {
    let ref;
    ref = Proxy.revocable(
      { a: 'ok', b: 'ok' },
      {
        get(obj, prop, receiver) {
          if (prop === 'a') {
            ref.revoke();
          }
          return Reflect.get(obj, prop, receiver);
        },
      }
    );
    return ref.proxy;
  })();
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [{ id: 'n1', label: 'Node 1', props: selfRevokingProps }],
      edges: [],
    }),
    null
  );

  // Evidence array proxy that revokes itself mid-element read
  const selfRevokingEvidence = (() => {
    let ref;
    ref = Proxy.revocable([1, 2], {
      get(obj, prop, receiver) {
        if (prop === '0') {
          ref.revoke();
        }
        return Reflect.get(obj, prop, receiver);
      },
    });
    return ref.proxy;
  })();
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        {
          id: 'e1',
          from: 'n1',
          p: 'rel',
          to: 'n1',
          evidence: selfRevokingEvidence,
        },
      ],
    }),
    null
  );
  assert.deepEqual(canonicalEvidence(selfRevokingEvidence), []);
});
