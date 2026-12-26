import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCodeImage } from '../dist/index.js';

test('loadCodeImage rejects invalid root input cleanly', async () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(async () => loadCodeImage(proxy));
});
