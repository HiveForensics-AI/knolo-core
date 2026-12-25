import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChanges,
  combinations,
  subsetCount,
} from '../dist/kite/counterfactual.js';
import { KiteError } from '../dist/kite/errors.js';

test('subsetCount rejects negative, -0, NaN, Infinity, and non-integer inputs', () => {
  for (const [n, k] of [
    [-1, 1],
    [3, -1],
    [-0, 1],
    [3, -0],
    [Number.NaN, 1],
    [3, Number.NaN],
    [Number.POSITIVE_INFINITY, 1],
    [3, Number.POSITIVE_INFINITY],
    [3.5, 1],
    [3, 1.5],
  ]) {
    assert.throws(
      () => subsetCount(n, k),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID',
      `Expected subsetCount(${String(n)}, ${String(k)}) to throw KITE_CONTRACT_INVALID`
    );
  }
});

test('subsetCount uses exact BigInt arithmetic and fails fast on huge inputs without hanging', () => {
  assert.equal(subsetCount(0, 0), 1);
  assert.equal(subsetCount(5, 2), 16);
  // 2^54 exceeds MAX_SAFE_INTEGER; float binomial loses precision or overflows
  assert.throws(
    () => subsetCount(54, 54),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
  // Huge input must abort immediately instead of looping 1e9 times
  const start = Date.now();
  assert.throws(
    () => subsetCount(1_000_000_000, 1_000_000_000),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
  assert.ok(
    Date.now() - start < 200,
    'subsetCount should fail fast on huge inputs'
  );
});

test('combinations rejects negative/non-integer size, sparse arrays, hostile Proxies, and combinatorial blowup', () => {
  for (const size of [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => combinations(['a', 'b', 'c'], size),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }

  const sparse = ['a'];
  sparse.length = 3;
  assert.throws(
    () => combinations(sparse, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const proxyItems = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') throw new Error('length-trap');
      return Reflect.get(target, prop);
    },
  });
  assert.throws(
    () => combinations(proxyItems, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Combinatorial blowup C(40, 20) >> MAX_COMBINATIONS must throw BOUND_EXCEEDED immediately
  const forty = Array.from({ length: 40 }, (_, i) => i);
  assert.throws(
    () => combinations(forty, 20),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  assert.deepEqual(combinations(['a', 'b', 'c'], 2), [
    ['a', 'b'],
    ['a', 'c'],
    ['b', 'c'],
  ]);
  assert.deepEqual(combinations(['a', 'b'], 0), [[]]);
  assert.deepEqual(combinations(['a', 'b'], 5), []);
});

test('applyChanges validates Map, dense array, own data properties, and strict KiteChangeKind', () => {
  const base = new Map([['ob-1', true]]);

  assert.throws(
    () => applyChanges({ notAMap: true }, []),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Bogus kind previously silently coerced to true (change.kind !== 'retract')
  assert.throws(
    () =>
      applyChanges(base, [{ id: 'c1', obligationId: 'ob-1', kind: 'bogus' }]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Sparse changes array
  const sparseChanges = [{ id: 'c1', obligationId: 'ob-1', kind: 'retract' }];
  sparseChanges.length = 2;
  assert.throws(
    () => applyChanges(base, sparseChanges),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Inherited property on change
  const inheritedChange = Object.create({
    id: 'c1',
    obligationId: 'ob-1',
    kind: 'retract',
  });
  assert.throws(
    () => applyChanges(base, [inheritedChange]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Hostile getter on change.kind
  const getterChange = { id: 'c1', obligationId: 'ob-1' };
  Object.defineProperty(getterChange, 'kind', {
    enumerable: true,
    get() {
      return 'retract';
    },
  });
  assert.throws(
    () => applyChanges(base, [getterChange]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const applied = applyChanges(base, [
    { id: 'c1', obligationId: 'ob-1', kind: 'retract' },
    { id: 'c2', obligationId: 'ob-2', kind: 'amend' },
  ]);
  assert.equal(applied.get('ob-1'), false);
  assert.equal(applied.get('ob-2'), true);
});
