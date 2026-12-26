import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../dist/verify.js';

test('verify fails closed on non-plain, null, or uncanonicalizable claimed results', () => {
  for (const claimed of [null, undefined, [], 'bad', 42, new Date()]) {
    const res = verify({}, {}, 'q', {}, claimed);
    assert.equal(res.ok, false);
    assert.ok(res.reason.length > 0);
  }
  const circular = {};
  circular.self = circular;
  const res = verify({}, {}, 'q', {}, circular);
  assert.equal(res.ok, false);
  assert.match(res.reason, /canonicalized/);
});
