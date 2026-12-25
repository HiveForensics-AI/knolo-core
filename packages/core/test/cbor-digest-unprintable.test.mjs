import assert from 'node:assert/strict';
import test from 'node:test';
import { digestBytes } from '../dist/index.js';

test('digestBytes reports an unprintable digest as an invalid digest', () => {
  for (const digest of [Object.create(null), { toString: 1, valueOf: 1 }]) {
    assert.throws(() => digestBytes(digest), {
      name: 'Error',
      message: 'Invalid digest: [unprintable]',
    });
  }
  assert.throws(() => digestBytes('nope'), { message: 'Invalid digest: nope' });
});
