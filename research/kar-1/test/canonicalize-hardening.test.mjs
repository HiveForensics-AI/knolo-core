import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/canonicalize.js';

test('canonicalize emits valid JSON for sparse arrays and non-JSON primitives (function, symbol, undefined)', () => {
  // Sparse array: Array.prototype.map skips holes and produces invalid JSON '[,1]' on unhardened code
  const sparse = [];
  sparse[1] = 1;
  sparse[3] = 'ok';
  const sparseJson = canonicalize(sparse);
  assert.equal(sparseJson, '[null,1,null,"ok"]');
  assert.deepEqual(JSON.parse(sparseJson), [null, 1, null, 'ok']);

  // Functions and symbols: JSON.stringify returns undefined, crashing digest() and producing invalid JSON in objects
  const fn = () => 42;
  const sym = Symbol('s');
  assert.equal(canonicalize(fn), 'null');
  assert.equal(canonicalize(sym), 'null');
  assert.equal(canonicalize(undefined), 'null');
  assert.match(digest(fn), /^sha256-[0-9a-f]{64}$/);
  assert.match(digest(sym), /^sha256-[0-9a-f]{64}$/);

  const objJson = canonicalize({ b: sym, a: fn, c: undefined, d: 1 });
  assert.equal(objJson, '{"a":null,"b":null,"c":null,"d":1}');
  assert.deepEqual(JSON.parse(objJson), { a: null, b: null, c: null, d: 1 });
});

test('canonicalize rejects circular references and excessive nesting depth with TypeError while allowing DAGs', () => {
  // Shared non-circular DAG reference must remain valid and deterministic
  const shared = { k: 'v' };
  const dag = { left: shared, right: shared };
  assert.equal(canonicalize(dag), '{"left":{"k":"v"},"right":{"k":"v"}}');

  // Circular object must throw TypeError (not RangeError stack overflow)
  const cyclicObj = { a: 1 };
  cyclicObj.self = cyclicObj;
  assert.throws(
    () => canonicalize(cyclicObj),
    (err) => err instanceof TypeError && /circular/i.test(err.message)
  );

  // Circular array must throw TypeError (not RangeError stack overflow)
  const cyclicArr = [1];
  cyclicArr.push(cyclicArr);
  assert.throws(
    () => canonicalize(cyclicArr),
    (err) => err instanceof TypeError && /circular/i.test(err.message)
  );

  // Excessive nesting depth must throw TypeError (not RangeError stack overflow)
  let deep = {};
  let cursor = deep;
  for (let i = 0; i < 200; i += 1) {
    cursor.next = {};
    cursor = cursor.next;
  }
  assert.throws(
    () => canonicalize(deep),
    (err) => err instanceof TypeError && /depth/i.test(err.message)
  );
});

test('canonicalize handles Object.create(null), revoked Proxies, BigInt, and single-pass hostile getters safely', () => {
  // Object.create(null) with unsorted keys
  const nullProto = Object.create(null);
  nullProto.z = 1;
  nullProto.a = 2;
  assert.equal(canonicalize(nullProto), '{"a":2,"z":1}');

  // Revoked function Proxy returns 'null' cleanly
  const { proxy: revokedFn, revoke: revokeFn } = Proxy.revocable(() => {}, {});
  revokeFn();
  assert.equal(canonicalize(revokedFn), 'null');
  assert.match(digest(revokedFn), /^sha256-[0-9a-f]{64}$/);

  // Revoked object Proxy throws explicit TypeError
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { a: 1 },
    {}
  );
  revokeObj();
  assert.throws(() => canonicalize(revokedObj), TypeError);

  // BigInt throws explicit TypeError
  assert.throws(
    () => canonicalize(1n),
    (err) => err instanceof TypeError && /BigInt/i.test(err.message)
  );

  // Hostile getter throws explicit TypeError and stateful getter is only read once
  let reads = 0;
  const stateful = {};
  Object.defineProperty(stateful, 'x', {
    enumerable: true,
    get() {
      reads += 1;
      return reads;
    },
  });
  assert.equal(canonicalize(stateful), '{"x":1}');
  assert.equal(reads, 1);

  const hostile = {};
  Object.defineProperty(hostile, 'boom', {
    enumerable: true,
    get() {
      throw new Error('getter-exploded');
    },
  });
  assert.throws(() => canonicalize(hostile), TypeError);
});
