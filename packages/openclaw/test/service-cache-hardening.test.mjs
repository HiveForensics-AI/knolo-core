import assert from 'node:assert/strict';
import test from 'node:test';
import { createServiceCache } from '../dist/service_cache.js';

test('createServiceCache reuses instances across key-reordered configs', async () => {
  let calls = 0;
  const getService = createServiceCache(async (config) => {
    calls += 1;
    return { id: calls, config };
  });

  const first = await getService({ a: 1, nested: { x: 1, y: 2 }, b: 2 });
  const second = await getService({ b: 2, nested: { y: 2, x: 1 }, a: 1 });
  assert.equal(first, second);
  assert.equal(calls, 1);
});

test('createServiceCache rejects circular configs asynchronously and evicts synchronous create throws', async () => {
  let attempts = 0;
  const getService = createServiceCache((config) => {
    attempts += 1;
    if (attempts === 1) {
      throw new Error('sync boom');
    }
    return Promise.resolve({ ok: true, config });
  });

  const circular = {};
  circular.self = circular;
  await assert.rejects(() => getService(circular), /Circular Knolo plugin/);

  await assert.rejects(() => getService({ a: 1 }), /sync boom/);
  const recovered = await getService({ a: 1 });
  assert.equal(recovered.ok, true);
  assert.equal(attempts, 2);
});
