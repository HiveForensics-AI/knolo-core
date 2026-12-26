import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBoxConfig, BoxError } from '../dist/index.js';

test('loadBoxConfig fails closed on invalid config input', async () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(
    async () => loadBoxConfig(proxy),
    (err) => err instanceof BoxError || err instanceof TypeError
  );
});
