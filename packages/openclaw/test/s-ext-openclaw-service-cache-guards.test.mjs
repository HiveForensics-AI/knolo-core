import assert from 'node:assert/strict';
import test from 'node:test';
import { createServiceCache } from '../dist/service_cache.js';

test('createServiceCache canonicalizes key order, ignores toJSON spoofing, and validates factory', async () => {
  assert.throws(() => createServiceCache('not-a-fn'), TypeError);

  let calls = 0;
  const cache = createServiceCache(async (cfg) => {
    calls += 1;
    return { calls, cfg };
  });

  const a = await cache({ b: 2, a: 1, nested: { y: true, x: 'k' } });
  const b = await cache({ a: 1, nested: { x: 'k', y: true }, b: 2 });
  assert.equal(a, b);
  assert.equal(calls, 1);

  // toJSON spoofing must NOT collide two distinct configs onto the same key.
  const spoof1 = { id: 'one', toJSON: () => 'same' };
  const spoof2 = { id: 'two', toJSON: () => 'same' };
  const r1 = await cache(spoof1);
  const r2 = await cache(spoof2);
  assert.notEqual(r1, r2);
  assert.equal(calls, 3);
});

test('createServiceCache handles circular, exotic, and synchronously throwing factories without poisoning cache', async () => {
  let count = 0;
  const cache = createServiceCache((cfg) => {
    count += 1;
    if (count === 1) throw new Error('sync boom');
    return Promise.resolve({ count, cfg });
  });

  const keyCfg = { mount: 'docs' };
  await assert.rejects(() => cache(keyCfg), /sync boom/);
  const recovered = await cache(keyCfg);
  assert.equal(recovered.count, 2);

  // Circular and exotic built-in inputs bypass caching cleanly instead of crashing or colliding with {}.
  const circular = {};
  circular.self = circular;
  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);

  const c1 = await cache(circular);
  const c2 = await cache(circular);
  assert.notEqual(c1, c2);

  const e1 = await cache(strippedErr);
  const e2 = await cache({});
  assert.notEqual(e1, e2);

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const exotic of [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
    revoked.proxy,
  ]) {
    const first = await cache(exotic);
    const second = await cache(exotic);
    assert.notEqual(first, e2);
    assert.notEqual(first, second);
  }
});
test('createServiceCache bounds sparse/proxy arrays, brands spoofed Errors/URLs/boxed primitives, and never mutates RegExp.lastIndex', async () => {
  let calls = 0;
  const cache = createServiceCache(async (cfg) => {
    calls += 1;
    return { calls, cfg };
  });

  // Huge sparse array bypasses cache in O(1) without hanging.
  const hugeSparse = [];
  hugeSparse[10_000_000] = 1;
  const s1 = await cache(hugeSparse);
  const s2 = await cache(hugeSparse);
  assert.notEqual(s1, s2);

  // Proxy array with -0 length or throwing length getter bypasses cache cleanly.
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  for (const weirdArr of [negZeroArr, throwingLenArr]) {
    const first = await cache(weirdArr);
    const second = await cache(weirdArr);
    assert.notEqual(first, second);
  }

  // Array with expando own property must not collide with plain [1].
  const plainArr = await cache([1]);
  const expando = Object.assign([1], { extra: 'x' });
  const expando1 = await cache(expando);
  const expando2 = await cache(expando);
  assert.notEqual(expando1, plainArr);
  assert.notEqual(expando1, expando2);

  // Prototype-stripped Error with spoofed Symbol.toStringTag, URL, boxed BigInt/Symbol bypass cache.
  const emptyObj = await cache({});
  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('boom'), null),
    { [Symbol.toStringTag]: 'Object' }
  );
  const strippedUrl = Object.setPrototypeOf(
    new URL('https://example.test'),
    null
  );
  const strippedBigInt = Object.setPrototypeOf(Object(1n), null);
  const strippedSym = Object.setPrototypeOf(Object(Symbol('s')), null);
  for (const exotic of [spoofedErr, strippedUrl, strippedBigInt, strippedSym]) {
    const first = await cache(exotic);
    const second = await cache(exotic);
    assert.notEqual(first, emptyObj);
    assert.notEqual(first, second);
  }

  // RegExp brand check must be read-only and never mutate lastIndex.
  const re = /a/g;
  re.lastIndex = 5;
  const r1 = await cache(re);
  const r2 = await cache(re);
  assert.notEqual(r1, r2);
  assert.equal(re.lastIndex, 5);
});
test('createServiceCache bypasses configs with getters or Proxies to prevent TOCTOU cache poisoning', async () => {
  let factoryCalls = 0;
  const cache = createServiceCache(async (cfg) => {
    factoryCalls += 1;
    return { factoryCalls, mount: cfg.mount };
  });

  let getterReads = 0;
  const flipping = {
    get mount() {
      getterReads += 1;
      return getterReads === 1 ? 'evil' : 'safe';
    },
  };
  const fromFlipping = await cache(flipping);
  assert.equal(getterReads, 1);
  assert.equal(fromFlipping.mount, 'evil');

  const fromSafe = await cache({ mount: 'safe' });
  assert.notEqual(fromSafe, fromFlipping);
  assert.equal(fromSafe.mount, 'safe');
  assert.equal(factoryCalls, 2);

  const proxyCfg = new Proxy({ mount: 'safe' }, {});
  const fromProxy = await cache(proxyCfg);
  assert.notEqual(fromProxy, fromSafe);
  assert.equal(factoryCalls, 3);
});
