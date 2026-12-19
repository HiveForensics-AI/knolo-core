import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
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

test('top-level input validation and revoked Proxies throw TypeError', () => {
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
  assert.throws(
    () => viewGraph(revokedGraph.proxy, tokenize, normalize),
    TypeError
  );
  assert.throws(
    () => viewGraph({ nodes: [], edges: [] }, revokedFn.proxy, normalize),
    TypeError
  );

  assert.throws(
    () => mirrorPrefixQuery(123, {}, tokenize, normalize),
    TypeError
  );
  assert.throws(() => activateAll(null, {}, tokenize, normalize), TypeError);
  assert.throws(() => graphInventory(revokedGraph.proxy), TypeError);
  assert.throws(() => graphInventory('bad'), TypeError);
  assert.throws(() => expandedQuery(123, ['alpha']), TypeError);
  assert.throws(() => expandedQuery('query', 'not-array'), TypeError);
  assert.throws(() => expandedQuery('query', revokedTerms.proxy), TypeError);
  assert.throws(() => expandedQuery('query', [123]), TypeError);
  assert.throws(() => selfTestActivation(null, normalize), TypeError);
  assert.throws(() => selfTestActivation(tokenize, null), TypeError);
});

test('predicate counting avoids prototype pollution and Object.prototype collisions', () => {
  const graph = {
    nodes: [
      { id: 'n1', label: 'customer cancel policy' },
      { id: 'n2', label: 'refund ledger manual' },
    ],
    edges: [
      { id: 'e1', from: 'n1', p: 'toString', to: 'n2' },
      { id: 'e2', from: 'n1', p: 'constructor', to: 'n2' },
      { id: 'e3', from: 'n1', p: '__proto__', to: 'n2' },
      { id: 'e4', from: 'n1', p: 'valueOf', to: 'n2' },
    ],
  };

  const inv = graphInventory(graph);
  assert.equal(Object.getPrototypeOf(inv.predicates), null);
  assert.equal(inv.predicates.toString, 1);
  assert.equal(inv.predicates.constructor, 1);
  assert.equal(inv.predicates['__proto__'], 1);
  assert.equal(inv.predicates.valueOf, 1);

  const act = activateAll('customer cancel', graph, tokenize, normalize);
  assert.equal(Object.getPrototypeOf(act.endpoint.predicates), null);
  assert.equal(act.endpoint.predicates.tostring, 1);
  assert.equal(act.endpoint.predicates.constructor, 1);
  assert.equal(act.endpoint.predicates['__proto__'], 1);
  assert.equal(act.endpoint.predicates.valueof, 1);
  assert.equal(Object.getPrototypeOf(act.ceiling.predicates), null);
  assert.equal(act.ceiling.predicates.tostring, 1);
});

test('prototype inheritance, null-proto objects, Proxy get traps, and revoked nested entries', () => {
  const proto = {
    nodes: [{ id: 'ghost', label: 'ghost policy' }],
    edges: [{ id: 'eg', from: 'ghost', p: 'is', to: 'ghost' }],
  };
  const inheritedGraph = Object.create(proto);
  assert.deepEqual(graphInventory(inheritedGraph), {
    nodes: 0,
    edges: 0,
    predicates: Object.create(null),
  });
  const emptyView = viewGraph(inheritedGraph, tokenize, normalize);
  assert.equal(emptyView.nodes.length, 0);
  assert.equal(emptyView.edges.length, 0);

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
  const proxyTarget = { id: 'n2', label: 'shadow' };
  const proxyNode = new Proxy(proxyTarget, {
    get(target, prop, receiver) {
      if (prop === 'label') return 'binding manual';
      return Reflect.get(target, prop, receiver);
    },
  });
  const nullProtoGraph = Object.create(null);
  nullProtoGraph.nodes = [null, revokedNode.proxy, nullProtoNode, proxyNode];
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
