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

const normalize = (s) => s.toLowerCase().replace(/_/g, ' ').trim();
const tokenize = (s) =>
  normalize(s)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-activation validates arguments, avoids Object.prototype predicate collisions, and passes selfTestActivation', () => {
  selfTestActivation(tokenize, normalize);

  const source = readFileSync(
    path.join(import.meta.dirname, '../src/activate.mjs'),
    'utf8'
  );
  const bans = [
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
  for (const ban of bans) {
    assert.equal(source.includes(ban), false, `banned token present: ${ban}`);
  }

  assert.throws(() => viewGraph({}, null, normalize), TypeError);
  assert.throws(
    () => mirrorPrefixQuery(null, {}, tokenize, normalize),
    TypeError
  );
  assert.throws(() => activateAll(null, {}, tokenize, normalize), TypeError);
  assert.throws(() => expandedQuery(null, ['a']), TypeError);

  const graph = {
    nodes: [
      null,
      { id: 'n1', label: 'customer policy' },
      { id: 'n2', label: 'binder manual' },
      { id: 'n3', label: Symbol('sym') },
    ],
    edges: [
      null,
      { id: 'e1', from: 'n1', to: 'n2', p: 'toString' },
      { id: 'e2', from: 'n1', to: 'n2', p: 'constructor' },
      { id: 'e3', from: 'n1', to: 'n2', p: '__proto__' },
    ],
  };

  const inv = graphInventory(graph);
  assert.equal(inv.predicates.toString, 1);
  assert.equal(inv.predicates.constructor, 1);
  assert.equal(
    Object.prototype.hasOwnProperty.call(inv.predicates, '__proto__'),
    true
  );
  assert.equal(inv.predicates['__proto__'], 1);
  assert.equal(Object.getPrototypeOf(inv.predicates), Object.prototype);

  const res = activateAll('customer policy', graph, tokenize, normalize);
  assert.equal(res.ceiling.predicates.tostring, 1);
  assert.equal(res.ceiling.predicates.constructor, 1);
  assert.equal(res.endpoint.predicates.tostring, 1);
});

test('kar-activation rejects revoked Proxies, exotic graphs, sparse 10M arrays, -0 lengths, and throwing getters', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const revObj = Proxy.revocable({}, {});
    revObj.revoke();
    const revArr = Proxy.revocable([], {});
    revArr.revoke();

    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const tagSpoof = Object.defineProperty({}, Symbol.toStringTag, {
      value: 'Custom',
    });

    for (const badGraph of [
      revObj.proxy,
      new Date(),
      new Map(),
      new Set(),
      strippedErr,
      strippedWr,
      strippedFr,
      strippedRej,
      tagSpoof,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      [],
    ]) {
      assert.throws(() => viewGraph(badGraph, tokenize, normalize), TypeError);
      assert.throws(() => graphInventory(badGraph), TypeError);
    }

    const hugeSparse = new Array(10_000_000);
    assert.throws(
      () => viewGraph({ nodes: hugeSparse, edges: [] }, tokenize, normalize),
      TypeError
    );
    assert.throws(
      () => graphInventory({ nodes: [], edges: hugeSparse }),
      TypeError
    );
    assert.throws(() => expandedQuery('q', hugeSparse), TypeError);
    assert.throws(() => expandedQuery('q', revArr.proxy), TypeError);

    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => viewGraph({ nodes: negZeroLen, edges: [] }, tokenize, normalize),
      TypeError
    );
    assert.throws(() => expandedQuery('q', negZeroLen), TypeError);

    const throwingGraph = {};
    Object.defineProperty(throwingGraph, 'nodes', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(
      () => viewGraph(throwingGraph, tokenize, normalize),
      TypeError
    );
    assert.throws(() => graphInventory(throwingGraph), TypeError);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
