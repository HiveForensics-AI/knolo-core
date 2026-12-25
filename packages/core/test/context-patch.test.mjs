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

test('background ends at the first sentence in other scripts', () => {
  for (const [first, rest] of [
    ['返金は三日以内に行われます。', '領収書が必要です。'],
    ['退款将在三个工作日内完成。', '请保留收据。'],
    ['本当に三日で返金されますか？', 'はい、されます。'],
    ['係員は「三日以内です。」と答えた。', '領収書が必要です。'],
    ['まさか三日で返金されるとは！？', '驚きました。'],
    ['환불은 3일 안에 됩니다.', ' 영수증이 필요합니다.'],
    ['धनवापसी में तीन दिन लगते हैं।', ' रसीद रखें।'],
    ['هل يستغرق رد المبلغ ثلاثة أيام؟', ' نعم.'],
  ]) {
    const text = first + rest.repeat(20);
    assert.deepEqual(patch(text).background, [first]);
    assert.deepEqual(patch(first).background, [first]);
  }
  // Without a stop in the first 200 characters, the 160-unit limit applies.
  const long = '返金'.repeat(101) + '。';
  assert.deepEqual(patch(long).background, ['返金'.repeat(80)]);
});

test('context patch uses the same text value it validated', () => {
  let reads = 0;
  const hit = {
    blockId: 3,
    score: 1,
    get text() {
      reads += 1;
      return reads === 1 ? 'third snippet' : 42;
    },
  };
  const first = { blockId: 1, score: 3, text: 'first' };
  const second = { blockId: 2, score: 2, text: 'second' };
  const result = makeContextPatch([first, second, hit]);
  assert.equal(result.snippets[2].text, 'third snippet');
  assert.equal(reads, 1);
});

test('context patch still rejects a non-string first read', () => {
  const hit = {
    blockId: 1,
    score: 1,
    get text() {
      return 42;
    },
  };
  assert.throws(() => makeContextPatch([hit]), /own string text/);
});
