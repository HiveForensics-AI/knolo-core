import test from 'node:test';
import assert from 'node:assert/strict';
import { success } from '../dist/tool-response.js';

test('success rejects revoked Proxy with clean TypeError message', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => success(proxy), /MCP tool result must be a JSON object/);
});
