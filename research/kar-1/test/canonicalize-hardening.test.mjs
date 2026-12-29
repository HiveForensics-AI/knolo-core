import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/canonicalize.js';

test('canonicalize emits valid JSON for sparse arrays, non-finite numbers, -0, and non-JSON primitives', () => {
  // Sparse array: Array.prototype.map skips holes and produces invalid JSON '[,1]' on unhardened code
  const sparse = [];
  sparse[1] = 1;
  sparse[3] = 'ok';
  const sparseJson = canonicalize(sparse);
  assert.equal(sparseJson, '[null,1,null,"ok"]');
  assert.deepEqual(JSON.parse(sparseJson), [null, 1, null, 'ok']);

  // Non-finite numbers and -0
  assert.equal(canonicalize(NaN), 'null');
  assert.equal(canonicalize(Infinity), 'null');
  assert.equal(canonicalize(-Infinity), 'null');
  assert.equal(canonicalize(-0), '0');
  assert.equal(
    canonicalize([NaN, Infinity, -Infinity, -0]),
    '[null,null,null,0]'
  );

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

test('canonicalize rejects circular references, exact depth boundary (>128), and node-budget DoS vectors (sparse, Proxy, DAG, SharedArrayBuffer, String, DataView)', () => {
  // Small shared non-circular DAG reference remains valid and deterministic
  const shared = { k: 'v' };
  const smallDag = { left: shared, right: shared };
  assert.equal(canonicalize(smallDag), '{"left":{"k":"v"},"right":{"k":"v"}}');

  // Small valid TypedArray, small boxed String, and large DataView preserve origin/main behavior
  assert.equal(canonicalize(new Uint8Array([1, 2, 3])), '{"0":1,"1":2,"2":3}');
  assert.equal(canonicalize(new String('ab')), '{"0":"a","1":"b"}');
  assert.equal(canonicalize(new DataView(new ArrayBuffer(200_000))), '{}');

  // Exact depth boundary: 128 nested objects allowed, 129 rejected
  let depth128 = {};
  for (let i = 0; i < 128; i += 1) {
    depth128 = { n: depth128 };
  }
  assert.doesNotThrow(() => canonicalize(depth128));

  const depth129 = { n: depth128 };
  assert.throws(
    () => canonicalize(depth129),
    (err) => err instanceof TypeError && /depth/i.test(err.message)
  );

  // Circular object and circular array throw TypeError (not RangeError)
  const cyclicObj = { a: 1 };
  cyclicObj.self = cyclicObj;
  assert.throws(
    () => canonicalize(cyclicObj),
    (err) => err instanceof TypeError && /circular/i.test(err.message)
  );

  const cyclicArr = [1];
  cyclicArr.push(cyclicArr);
  assert.throws(
    () => canonicalize(cyclicArr),
    (err) => err instanceof TypeError && /circular/i.test(err.message)
  );

  // 40-level binary DAG (2^40 nodes) must fail fast via node budget
  let binaryDag = { v: 1 };
  for (let i = 0; i < 40; i += 1) {
    binaryDag = { l: binaryDag, r: binaryDag };
  }
  assert.throws(
    () => canonicalize(binaryDag),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );

  // Huge sparse array must fail in O(1) via node budget
  const hugeSparse = [];
  hugeSparse[50_000_000] = 1;
  assert.throws(
    () => canonicalize(hugeSparse),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );

  // Large SharedArrayBuffer-backed TypedArray (plain, shadowed length: 0, and Proxy-wrapped) must fail in O(1)
  const bigSabView = new Uint8Array(new SharedArrayBuffer(50_000_000));
  assert.throws(
    () => canonicalize(bigSabView),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );

  const shadowedSabView = new Uint8Array(new SharedArrayBuffer(50_000_000));
  Object.defineProperty(shadowedSabView, 'length', { value: 0 });
  assert.throws(
    () => canonicalize(shadowedSabView),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );

  const proxiedSabView = new Proxy(
    new Uint8Array(new SharedArrayBuffer(50_000_000)),
    {}
  );
  assert.throws(() => canonicalize(proxiedSabView), TypeError);

  // Giant boxed String object must fail in O(1) before Object.keys
  const bigBoxedString = new String('a'.repeat(50_000_000));
  assert.throws(
    () => canonicalize(bigBoxedString),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );
});

test('canonicalize handles Object.create(null), revoked/hostile Proxies, BigInt, ownKeys traps, and single-pass getters safely', () => {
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

  // Revoked object Proxy and revoked array Proxy throw explicit TypeError
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { a: 1 },
    {}
  );
  revokeObj();
  assert.throws(() => canonicalize(revokedObj), TypeError);

  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([1], {});
  revokeArr();
  assert.throws(() => canonicalize(revokedArr), TypeError);

  // Hostile array Proxies (length throwing, negative, non-integer, MAX_SAFE_INTEGER, element getter throwing)
  const throwingLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('len-boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => canonicalize(throwingLenProxy), TypeError);

  for (const badLen of [-1, 1.5, NaN, Infinity]) {
    const badLenProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => canonicalize(badLenProxy), TypeError);
  }

  const maxSafeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => canonicalize(maxSafeLenProxy),
    (err) => err instanceof TypeError && /budget/i.test(err.message)
  );

  const throwingElemProxy = new Proxy([1], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('elem-boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => canonicalize(throwingElemProxy), TypeError);

  // Hostile ownKeys trap
  const hostileOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys-boom');
      },
    }
  );
  assert.throws(() => canonicalize(hostileOwnKeys), TypeError);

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
