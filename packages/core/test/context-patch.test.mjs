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

test('background stops at the first sentence across line breaks', () => {
  for (const separator of ['\n', '\r\n', '\u2028', '\u2029']) {
    const first = `Delivery takes${separator}three business days.`;
    const text = `${first} Returns are free.`;
    const result = patch(text, 'mini');
    assert.deepEqual(result.background, [first]);
    assert.deepEqual(result.snippets, [{ text, source: 'notes' }]);
  }
});

test('background recognizes final punctuation with or without trailing whitespace', () => {
  const first = 'Delivery details '.repeat(10) + 'follow!';
  assert.deepEqual(patch(first).background, [first]);
  assert.deepEqual(patch(first + ' ').background, [first]);
  assert.deepEqual(patch('a'.repeat(201) + '.').background, ['a'.repeat(160)]);
});

test('background fallback keeps the 160-unit limit without adding an ellipsis', () => {
  const head = 'a'.repeat(159);
  const text = head + '𠮷野';
  const result = patch(text);
  assert.deepEqual(result.background, [head]);
  assert.equal(result.snippets[0].text, text);
  assert.deepEqual(patch(head.slice(1) + '𠮷野').background, [head.slice(1) + '𠮷']);
  assert.deepEqual(patch('Launch 🚀 today! More details.').background, ['Launch 🚀 today!']);
});
