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
