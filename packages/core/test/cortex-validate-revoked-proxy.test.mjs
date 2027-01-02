import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCortexTrace } from '../dist/cortex/validate.js';

test('validateCortexTrace fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => validateCortexTrace(proxy), /Cortex|trace/i);
});
