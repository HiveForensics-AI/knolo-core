import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  activateAll,
  expandedQuery,
  graphInventory,
  mirrorPrefixQuery,
  selfTestActivation,
  viewGraph,
} from '../src/activate.mjs';

const normalize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .trim();
const tokenize = (value) =>
  normalize(value)
    .split(/[^a-z0-9_]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('top-level input validation, non-plain objects, and revoked Proxies throw TypeError', () => {
  const revokedGraph = Proxy.revocable({ nodes: [], edges: [] }, {});
  revokedGraph.revoke();
  const revokedFn = Proxy.revocable(() => [], {});
  revokedFn.revoke();
  const revokedTerms = Proxy.revocable(['alpha'], {});
  revokedTerms.revoke();

  assert.throws(() => viewGraph({}, null, normalize), TypeError);
  assert.throws(() => viewGraph({}, tokenize, null), TypeError);
  assert.throws(() => viewGraph(42, tokenize, normalize), TypeError);
  assert.throws(() => viewGraph([], tokenize, normalize), TypeError);
  assert.throws(() => viewGraph(new Date(), tokenize, normalize), TypeError);
  assert.throws(
    () => viewGraph(new RegExp('a'), tokenize, normalize),
    TypeError
  );
  assert.throws(() => viewGraph(new Map(), tokenize, normalize), TypeError);
  assert.throws(() => viewGraph(new Set(), tokenize, normalize), TypeError);
  assert.throws(
    () => viewGraph(revokedGraph.proxy, tokenize, normalize),
    TypeError
  );
  assert.throws(
    () => viewGraph({ nodes: [], edges: [] }, revokedFn.proxy, normalize),
    TypeError
  );

  // mirrorPrefixQuery on valid, malformed, and revoked
  assert.throws(
    () => mirrorPrefixQuery(123, {}, tokenize, normalize),
    TypeError
  );
  assert.throws(
    () =>
      mirrorPrefixQuery('customer', revokedGraph.proxy, tokenize, normalize),
    TypeError
  );
  const mirrored = mirrorPrefixQuery(
    'customer',
    {
      nodes: [
        { id: 'n1', label: 'customer' },
        { id: 'n2', label: 'binder manual' },
      ],
      edges: [{ id: 'e1', from: 'n1', p: 'is', to: 'n2' }],
    },
    tokenize,
    normalize
  );
  assert.equal(mirrored, 'customer binder manual');

  assert.throws(() => activateAll(null, {}, tokenize, normalize), TypeError);
  assert.throws(() => graphInventory(revokedGraph.proxy), TypeError);
  assert.throws(() => graphInventory('bad'), TypeError);
  assert.throws(() => graphInventory(new Date()), TypeError);
  assert.throws(() => expandedQuery(123, ['alpha']), TypeError);
  assert.throws(() => expandedQuery('query', 'not-array'), TypeError);
  assert.throws(() => expandedQuery('query', revokedTerms.proxy), TypeError);
  assert.throws(() => expandedQuery('query', [123]), TypeError);

  // expandedQuery null/undefined/sparse
  assert.equal(expandedQuery('query', null), 'query');
  assert.equal(expandedQuery('query', undefined), 'query');
  const sparseTerms = new Array(2);
  sparseTerms[0] = 'alpha';
  assert.throws(() => expandedQuery('query', sparseTerms), TypeError);

  // selfTestActivation with null and revoked function Proxy
  assert.throws(() => selfTestActivation(null, normalize), TypeError);
  assert.throws(() => selfTestActivation(tokenize, null), TypeError);
  assert.throws(
    () => selfTestActivation(revokedFn.proxy, normalize),
    TypeError
  );
  assert.throws(() => selfTestActivation(tokenize, revokedFn.proxy), TypeError);

  // normalize returning non-string and tokenize returning non-array / malformed tokens
  assert.throws(
    () =>
      viewGraph(
        { nodes: [{ id: 'n1', label: 'hello' }], edges: [] },
        tokenize,
        () => 42
      ),
    TypeError
  );
  assert.throws(
    () =>
      viewGraph(
        { nodes: [{ id: 'n1', label: 'hello' }], edges: [] },
        () => 'not-an-array',
        normalize
      ),
    TypeError
  );
  const malformedTokView = viewGraph(
    { nodes: [{ id: 'n1', label: 'hello' }], edges: [] },
    () => [null, 123, { term: 99 }, { term: 'valid' }],
    normalize
  );
  assert.deepEqual(malformedTokView.nodes[0].tokens, ['valid']);
});

test('predicate counting uses plain prototype parity, avoids prototype pollution, and keeps graphInventory edge count consistent', () => {
  const simpleInv = graphInventory({
    nodes: [{ id: 'n1', label: 'a' }],
    edges: [{ id: 'e1', from: 'n1', p: 'is', to: 'n1' }],
  });
  assert.deepStrictEqual(simpleInv.predicates, { is: 1 });

  const graph = {
    nodes: [
      { id: 'n1', label: 'customer cancel policy' },
      { id: 'n2', label: 'refund ledger manual' },
    ],
    edges: [
      null,
      { id: 'e1', from: 'n1', p: 'toString', to: 'n2' },
      { id: 'e2', from: 'n1', p: 'constructor', to: 'n2' },
      { id: 'e3', from: 'n1', p: '__proto__', to: 'n2' },
      { id: 'e4', from: 'n1', p: 'valueOf', to: 'n2' },
    ],
  };

  const inv = graphInventory(graph);
  assert.equal(Object.getPrototypeOf(inv.predicates), Object.prototype);
  assert.equal(inv.edges, 4);
  const sumPreds = Object.values(inv.predicates).reduce((a, b) => a + b, 0);
  assert.equal(inv.edges, sumPreds);
  assert.equal(inv.predicates.toString, 1);
  assert.equal(inv.predicates.constructor, 1);
  assert.equal(
    Object.prototype.hasOwnProperty.call(inv.predicates, '__proto__'),
    true
  );
  assert.equal(inv.predicates['__proto__'], 1);
  assert.equal(inv.predicates.valueOf, 1);

  const act = activateAll('customer cancel', graph, tokenize, normalize);
  assert.equal(
    Object.getPrototypeOf(act.endpoint.predicates),
    Object.prototype
  );
  assert.equal(act.endpoint.predicates.tostring, 1);
  assert.equal(act.endpoint.predicates.constructor, 1);
  assert.equal(act.endpoint.predicates['__proto__'], 1);
  assert.equal(act.endpoint.predicates.valueof, 1);
});

test('MAX_* length caps, sparse arrays, mid-read length mutation, and cross-realm arrays', () => {
  const fakeHuge = (len) =>
    new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return len;
        return Reflect.get(target, prop, receiver);
      },
    });

  assert.throws(
    () =>
      viewGraph({ nodes: fakeHuge(100_001), edges: [] }, tokenize, normalize),
    RangeError
  );
  assert.throws(
    () =>
      viewGraph({ nodes: [], edges: fakeHuge(500_001) }, tokenize, normalize),
    RangeError
  );
  assert.throws(
    () =>
      viewGraph(
        { nodes: [{ id: 'n1', label: 'hello' }], edges: [] },
        () => fakeHuge(100_001),
        normalize
      ),
    RangeError
  );
  assert.throws(() => expandedQuery('q', fakeHuge(100_001)), RangeError);

  // Mid-read length mutation in snapshotArray throws TypeError
  const mutatingNodes = [
    { id: 'n1', label: 'a' },
    { id: 'n2', label: 'b' },
  ];
  Object.defineProperty(mutatingNodes, 0, {
    enumerable: true,
    get() {
      mutatingNodes.length = 1;
      return { id: 'n1', label: 'a' };
    },
  });
  assert.throws(
    () => viewGraph({ nodes: mutatingNodes, edges: [] }, tokenize, normalize),
    TypeError
  );

  // Cross-realm arrays work seamlessly
  const xrNodes = vm.runInNewContext(
    '[{ id: "n1", label: "customer policy" }, { id: "n2", label: "binder manual" }]'
  );
  const xrEdges = vm.runInNewContext(
    '[{ id: "e1", from: "n1", p: "is", to: "n2" }]'
  );
  const xrTerms = vm.runInNewContext('["binder", "manual"]');
  const xrAct = activateAll(
    'customer policy',
    { nodes: xrNodes, edges: xrEdges },
    tokenize,
    normalize
  );
  assert.ok(xrAct.endpoint.terms.includes('binder'));
  assert.equal(expandedQuery('customer', xrTerms), 'customer binder manual');
});

test('10k-node and 50k-edge graph completes fast without algorithmic DoS', () => {
  const N = 10_000;
  const E = 50_000;
  const nodes = new Array(N);
  for (let i = 0; i < N; i += 1) {
    nodes[i] = {
      id: `n${i}`,
      label: `alpha${i % 200} beta${i % 500} gamma${i % 100}`,
    };
  }
  const edges = new Array(E);
  for (let i = 0; i < E; i += 1) {
    edges[i] = {
      id: `e${i}`,
      from: `n${i % N}`,
      p: i % 2 === 0 ? 'is' : 'contradicted_by',
      to: `n${(i * 7 + 13) % N}`,
    };
  }
  const start = performance.now();
  const res = activateAll(
    'alpha0 beta0 gamma0',
    { nodes, edges },
    tokenize,
    normalize
  );
  const elapsedMs = performance.now() - start;
  assert.ok(res.endpoint.edges > 0);
  assert.ok(
    elapsedMs < 3000,
    `10k-node/50k-edge activation took ${elapsedMs.toFixed(1)}ms (expected < 3000ms)`
  );
});

test('prototype inheritance, null-proto objects, throwing getters, and revoked nested entries', () => {
  const proto = {
    nodes: [{ id: 'ghost', label: 'ghost policy' }],
    edges: [{ id: 'eg', from: 'ghost', p: 'is', to: 'ghost' }],
  };
  const inheritedGraph = Object.create(proto);
  assert.deepStrictEqual(graphInventory(inheritedGraph), {
    nodes: 0,
    edges: 0,
    predicates: {},
  });
  const emptyView = viewGraph(inheritedGraph, tokenize, normalize);
  assert.equal(emptyView.nodes.length, 0);
  assert.equal(emptyView.edges.length, 0);

  // Throwing getter on graph.nodes throws TypeError via readOwnStrict
  const throwingGraph = {};
  Object.defineProperty(throwingGraph, 'nodes', {
    enumerable: true,
    get() {
      throw new Error('nodes-boom');
    },
  });
  assert.throws(() => viewGraph(throwingGraph, tokenize, normalize), TypeError);

  const revokedNode = Proxy.revocable({ id: 'bad', label: 'bad' }, {});
  revokedNode.revoke();
  const revokedEdge = Proxy.revocable(
    { id: 'eb', from: 'n1', p: 'is', to: 'n2' },
    {}
  );
  revokedEdge.revoke();

  const nullProtoNode = Object.assign(Object.create(null), {
    id: 'n1',
    label: 'customer cancel',
  });
  const getterNode = { id: 'n2' };
  Object.defineProperty(getterNode, 'label', {
    enumerable: true,
    get() {
      return 'binding manual';
    },
  });
  const nullProtoGraph = Object.create(null);
  nullProtoGraph.nodes = [null, revokedNode.proxy, nullProtoNode, getterNode];
  nullProtoGraph.edges = [
    null,
    revokedEdge.proxy,
    { id: 'e1', from: 'n1', p: 'is', to: 'n2' },
  ];

  const result = activateAll(
    'customer cancel',
    nullProtoGraph,
    tokenize,
    normalize
  );
  assert.ok(result.endpoint.terms.includes('binding'));
  assert.ok(result.endpoint.terms.includes('manual'));
});

test('deterministic UTF-16 code-unit sorting and source-ban + selfTest compatibility', () => {
  const graph = {
    nodes: [
      { id: 'n1', label: 'alpha' },
      { id: 'n2', label: 'beta' },
    ],
    edges: [
      { id: 'a-edge', from: 'n1', p: 'is', to: 'n2' },
      { id: 'B-edge', from: 'n1', p: 'is', to: 'n2' },
    ],
  };
  const view = viewGraph(graph, tokenize, normalize);
  const outIds = view.outgoing.get('n1').map((e) => e.id);
  assert.deepEqual(outIds, ['B-edge', 'a-edge']);

  assert.doesNotThrow(() => selfTestActivation(tokenize, normalize));

  const source = readFileSync(
    path.join(import.meta.dirname, '..', 'src', 'activate.mjs'),
    'utf8'
  );
  const SOURCE_BANS = [
    'counterQuery',
    'qualifierQuery',
    'non-terminable',
    'irrevocable',
    'grandfathered',
    'cutoff',
    '.relation',
    '.facts',
    'kar-theory/fixtures',
  ];
  for (const banned of SOURCE_BANS) {
    assert.equal(
      source.includes(banned),
      false,
      `activate.mjs must not contain banned term: ${banned}`
    );
  }
});
