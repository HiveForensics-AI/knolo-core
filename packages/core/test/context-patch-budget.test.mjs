import assert from 'node:assert/strict';
import test from 'node:test';
import { makeContextPatch } from '../dist/index.js';

const hits = Array.from({ length: 12 }, (_, i) => ({
  blockId: i,
  score: 1,
  text: 'x'.repeat(500),
  source: `s${i}`,
}));

test('makeContextPatch rejects unknown and Object.prototype budget keys', () => {
  for (const invalid of ['toString', 'constructor', 'valueOf', '__proto__', 'large', null, 123]) {
    assert.throws(
      () => makeContextPatch(hits, { budget: invalid }),
      /Unknown context patch budget/
    );
  }
});

test('makeContextPatch keeps mini, small, full, and default budgets unchanged', () => {
  assert.equal(makeContextPatch(hits).snippets.length, 6);
  assert.equal(makeContextPatch(hits, { budget: 'mini' }).snippets.length, 3);
  assert.equal(makeContextPatch(hits, { budget: 'small' }).snippets.length, 6);
  assert.equal(makeContextPatch(hits, { budget: 'full' }).snippets.length, 10);
});
