import assert from 'node:assert/strict';
import test from 'node:test';
import { TURN_BYTE_CAP, turnTooLarge } from '../dist/limits.js';

test('turnTooLarge rejects oversized strings in O(1), multi-byte overflows, lone surrogates, and non-strings', () => {
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP)), false);
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP + 1)), true);
  // Multi-byte UTF-8: 3-byte CJK chars exceed 8192 bytes at 2731 chars (< 8192 code units)
  assert.equal(turnTooLarge('中'.repeat(2730)), false);
  assert.equal(turnTooLarge('中'.repeat(2731)), true);
  // Valid surrogate pair (4 UTF-8 bytes) stays accepted within cap
  assert.equal(turnTooLarge('😀'.repeat(2048)), false);
  assert.equal(turnTooLarge('😀'.repeat(2049)), true);
  // Unpaired UTF-16 surrogates are rejected fail-closed
  assert.equal(turnTooLarge('bad\ud800turn'), true);
  assert.equal(turnTooLarge('bad\udc00turn'), true);
  assert.equal(turnTooLarge(null), true);
  assert.equal(turnTooLarge(123), true);
});
