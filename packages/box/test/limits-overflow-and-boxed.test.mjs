import assert from 'node:assert/strict';
import test from 'node:test';
import { chatFileTooLarge, turnTooLarge } from '../dist/limits.js';

test('chatFileTooLarge rejects fractional and unsafe integers; turnTooLarge rejects NUL bytes', () => {
  assert.equal(chatFileTooLarge(1.5), true);
  assert.equal(chatFileTooLarge(0.1), true);
  assert.equal(chatFileTooLarge(Number.MAX_SAFE_INTEGER + 2), true);
  assert.equal(chatFileTooLarge(1024), false);

  assert.equal(turnTooLarge('hello\0world'), true);
  assert.equal(turnTooLarge('valid turn text'), false);
});
