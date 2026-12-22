import assert from 'node:assert/strict';
import test from 'node:test';
import { createServiceCache } from '../dist/service_cache.js';

test('createServiceCache validates factory and rejects circular or non-serializable configs asynchronously', async () => {
  assert.throws(() => createServiceCache('not-a-fn'), TypeError);

  let calls = 0;
  const getService = createServiceCache(async (cfg) => {
    calls += 1;
    return { cfg };
  });

  const circular = {};
  circular.self = circular;
  await assert.rejects(() => getService(circular), TypeError);
  await assert.rejects(() => getService(undefined), TypeError);
  assert.equal(calls, 0);

  const a = await getService({ id: 1 });
  const b = await getService({ id: 1 });
  assert.equal(a, b);
  assert.equal(calls, 1);
});
