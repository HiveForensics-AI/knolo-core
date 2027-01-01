import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAT_FILE_BYTE_CAP,
  TURN_BYTE_CAP,
  chatFileTooLarge,
  turnTooLarge,
} from '../dist/limits.js';

test('chatFileTooLarge fails closed on NaN, negative, -0, Infinity, and non-numbers while allowing valid sizes', () => {
  assert.equal(chatFileTooLarge(0), false);
  assert.equal(chatFileTooLarge(CHAT_FILE_BYTE_CAP), false);
  assert.equal(chatFileTooLarge(CHAT_FILE_BYTE_CAP + 1), true);

  for (const bad of [
    Number.NaN,
    -1,
    -0,
    Number.POSITIVE_INFINITY,
    '10',
    null,
  ]) {
    assert.equal(chatFileTooLarge(bad), true);
  }
});

test('turnTooLarge fails closed on non-strings and checks UTF-8 byte length accurately', () => {
  assert.equal(turnTooLarge('hello'), false);
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP)), false);
  assert.equal(turnTooLarge('a'.repeat(TURN_BYTE_CAP + 1)), true);
  assert.equal(turnTooLarge(null), true);
  assert.equal(turnTooLarge(123), true);
});
