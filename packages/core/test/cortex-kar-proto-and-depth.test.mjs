import assert from 'node:assert/strict';
import test from 'node:test';
import { planDigestOf } from '../dist/cortex/kar.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';

test('planDigestOf preserves own __proto__ keys without mutating prototype and enforces nesting depth limit', () => {
  const withProto = JSON.parse('{"__proto__":{"polluted":true},"step":1}');
  const withoutProto = { step: 1 };

  assert.equal(planDigestOf(withProto), digest(withProto));
  assert.notEqual(planDigestOf(withProto), planDigestOf(withoutProto));
  assert.equal({}.polluted, undefined);

  let deep = { leaf: 1 };
  for (let i = 0; i < 140; i += 1) {
    deep = { nested: deep };
  }
  assert.throws(
    () => planDigestOf(deep),
    (err) =>
      err?.code === 'CORTEX_KAR_UNBOUND' &&
      /maximum nesting depth/i.test(err.message)
  );
});
