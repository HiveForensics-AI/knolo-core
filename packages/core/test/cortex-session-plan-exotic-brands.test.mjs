import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { createCortexSession } from '../dist/cortex/index.js';

test('createCortexSession rejects reparented exotic built-in objects in plan', async () => {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
  ]);

  const reparentedDate = new Date();
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  await assert.rejects(
    () => createCortexSession({ image: bytes, plan: reparentedDate }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND'
  );

  const reparentedMap = new Map([['a', 1]]);
  Object.setPrototypeOf(reparentedMap, null);

  await assert.rejects(
    () => createCortexSession({ image: bytes, plan: { nested: reparentedMap } }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND'
  );

  const tagged = { ok: true };
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Fake' });
  await assert.rejects(
    () => createCortexSession({ image: bytes, plan: tagged }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND'
  );
});
