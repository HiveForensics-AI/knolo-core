import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { TURN_BYTE_CAP, turnTooLarge } from '../dist/limits.js';

test('turnTooLarge rejects oversized strings in O(1), multi-byte overflows, lone surrogates, and non-strings', () => {
  assert.equal(turnTooLarge(''), false);
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP)), false);
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP + 1)), true);

  const huge = 'a'.repeat(10_000_000);
  const t0 = performance.now();
  assert.equal(turnTooLarge(huge), true);
  assert.ok(performance.now() - t0 < 50);

  // Multi-byte UTF-8: 3-byte CJK chars exceed 8192 bytes at 2731 chars (< 8192 code units)
  assert.equal(turnTooLarge('\u4e2d'.repeat(2730)), false);
  assert.equal(turnTooLarge('\u4e2d'.repeat(2731)), true);

  // Valid surrogate pair (4 UTF-8 bytes) stays accepted within cap
  assert.equal(turnTooLarge('\u{1f600}'.repeat(2048)), false);
  assert.equal(turnTooLarge('\u{1f600}'.repeat(2049)), true);

  // Unpaired UTF-16 surrogates are rejected fail-closed
  assert.equal(turnTooLarge('bad\ud800turn'), true);
  assert.equal(turnTooLarge('bad\udc00turn'), true);
  assert.equal(turnTooLarge('trailing\ud800'), true);
  assert.equal(turnTooLarge('\udc00leading'), true);
  assert.equal(turnTooLarge('\ud800\ud800'), true);
  assert.equal(turnTooLarge('\udc00\ud800'), true);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(turnTooLarge(null), true);
  assert.equal(turnTooLarge(undefined), true);
  assert.equal(turnTooLarge(123), true);
  assert.equal(turnTooLarge(new String('ok')), true);
  assert.equal(turnTooLarge(revoked.proxy), true);
  assert.equal(turnTooLarge(Symbol('s')), true);
});
