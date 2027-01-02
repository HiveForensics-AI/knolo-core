import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/experimental/kar/canonicalize.js';

test('canonicalize rejects exponential diamond DAGs via visited-node budget', () => {
  let node = { a: 1 };
  for (let i = 0; i < 30; i += 1) {
    node = [node, node];
  }
  const start = performance.now();
  assert.throws(() => canonicalize(node), TypeError);
  const elapsedMs = performance.now() - start;
  assert.ok(
    elapsedMs < 1000,
    `Expected fast DAG rejection, took ${elapsedMs}ms`
  );
});

test('canonicalize rejects excessive nesting depth with TypeError instead of stack overflow', () => {
  let nested = 1;
  for (let i = 0; i < 128; i += 1) {
    nested = [nested];
  }
  assert.throws(() => canonicalize(nested), TypeError);
});

test('canonicalize rejects huge sparse arrays and invalid/mutating Proxy lengths', () => {
  const start = performance.now();
  assert.throws(() => canonicalize(new Array(1e8)), TypeError);
  const elapsedMs = performance.now() - start;
  assert.ok(
    elapsedMs < 200,
    `Expected O(1) sparse rejection, took ${elapsedMs}ms`
  );

  for (const badLen of [-1, '0', 1.5, 2 ** 32, Number.NaN, Symbol('len')]) {
    const proxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => canonicalize(proxy), TypeError);
  }

  let reads = 0;
  const mutating = new Proxy([1], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => canonicalize(mutating), TypeError);
});

test('canonicalize rejects revoked Proxies, hostile getters, and __proto__ own keys cleanly', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({ a: 1 }, {});
  revoke();
  assert.throws(() => canonicalize(revoked), TypeError);

  const hostileError = new Error('boom');
  Object.defineProperty(hostileError, 'message', {
    get() {
      throw new Error('message getter threw');
    },
  });
  const throwingObj = {};
  Object.defineProperty(throwingObj, 'a', {
    enumerable: true,
    get() {
      throw hostileError;
    },
  });
  assert.throws(() => canonicalize(throwingObj), TypeError);

  const protoKeyObj = Object.create(null);
  protoKeyObj['__proto__'] = { polluted: true };
  assert.throws(() => canonicalize(protoKeyObj), TypeError);
});

test('canonicalize preserves legitimate shared references, key sorting, and digest output', () => {
  const shared = { b: 2, a: 1 };
  const input = { z: [shared, shared], a: null };
  assert.equal(
    canonicalize(input),
    '{"a":null,"z":[{"a":1,"b":2},{"a":1,"b":2}]}'
  );
  const nullProto = Object.create(null);
  nullProto.b = 2;
  nullProto.a = 1;
  assert.equal(canonicalize(nullProto), '{"a":1,"b":2}');
  assert.equal(digest(nullProto), digest(shared));
});

test('canonicalize rejects negative zero array length while allowing real zero', () => {
  const negZeroArray = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => canonicalize(negZeroArray), TypeError);
  assert.equal(canonicalize([]), '[]');
});
