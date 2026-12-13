import assert from 'node:assert/strict';
import test from 'node:test';
import { makeContextPatch } from '../dist/index.js';

function patch(text, budget) {
  return makeContextPatch([{ blockId: 1, score: 1, text, source: 'notes' }], { budget });
}

for (const [budget, limit] of [['mini', 240], ['small', 420], ['full', 900]]) {
  test(`${budget} snippets preserve whole code points at the cutoff`, () => {
    const head = 'a'.repeat(limit - 1);
    const [snippet] = patch(head + '🚀end', budget).snippets;
    assert.deepEqual(snippet, { text: head + '…', source: 'notes' });
    const exact = head.slice(1) + '🚀';
    assert.equal(patch(exact, budget).snippets[0].text, exact);
    assert.equal(patch(exact + 'x', budget).snippets[0].text, exact + '…');
    assert.equal(patch(head + 'xy', budget).snippets[0].text, head + 'x…');
  });
}

test('background fallback keeps the 160-unit limit without adding an ellipsis', () => {
  const head = 'a'.repeat(159);
  const text = head + '𠮷野';
  const result = patch(text);
  assert.deepEqual(result.background, [head]);
  assert.equal(result.snippets[0].text, text);
  assert.deepEqual(patch(head.slice(1) + '𠮷野').background, [head.slice(1) + '𠮷']);
  assert.deepEqual(patch('Launch 🚀 today! More details.').background, ['Launch 🚀 today!']);
});
