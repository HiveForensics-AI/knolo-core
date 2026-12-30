import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';
import { ngramSet } from '../dist/quality/similarity.js';
import { normalize } from '../dist/tokenize.js';

function windows(text, n = 5) {
  const chars = Array.from(normalize(text).trim());
  const grams = new Set();
  if (!chars.length) return grams;
  for (let i = 0; i === 0 || i + n <= chars.length; i++) {
    grams.add(chars.slice(i, i + n).join(''));
  }
  return grams;
}

function plain(a, b) {
  const x = windows(a.text);
  const y = windows(b.text);
  const common = [...x].filter((s) => y.has(s)).length;
  const size = x.size + y.size - common;
  return size ? common / size : 1;
}

const alphabet = Array.from({ length: 145 }, (_, i) =>
  String.fromCodePoint(0x20000 + i)
);

test('n-gram boundaries follow normalized code points', () => {
  for (const text of [
    '',
    '?!',
    '𠮷aë𝟠!!b𠮷',
    ' a\u0301	b  c',
    alphabet.join(''),
  ]) {
    for (const n of [1, 2, 5, 31, 32, 33, 64, Number.MAX_SAFE_INTEGER]) {
      assert.deepEqual([...ngramSet(text, n)], [...windows(text, n)]);
    }
  }
});

test('exact Jaccard thresholds include bit 31 and multiple words', () => {
  const full = alphabet.join('');
  for (const count of [1, 31, 32, 33, 63, 64, 65, 96, 127, 128]) {
    const part = alphabet.slice(3, count + 7).join('');
    for (const texts of [
      [part, full],
      [full, part],
    ]) {
      const hits = texts.map((text, blockId) => ({
        text,
        blockId,
        score: 2 - blockId,
      }));
      const cutoff = count / (alphabet.length - 4);
      assert.equal(plain(...hits), cutoff);
      assert.deepEqual(
        diversifyAndDedupe(hits, { k: 2, simThreshold: cutoff }),
        [hits[0]]
      );
      assert.deepEqual(
        diversifyAndDedupe(hits, {
          k: 2,
          simThreshold: cutoff + Number.EPSILON,
        }),
        hits
      );
    }
  }
});

test('default and explicit set similarity give identical picks including ties', () => {
  const texts = [
    'café 봄',
    'cafe\u0301 봄',
    '',
    '!!',
    'xy',
    'xy',
    'abcabcabcabc',
    'abcabcabcabcx',
    'xyzabcabc',
    '𠮷𠮷a𠮷𠮷b',
    '𠮷𠮷a𠮷𠮷c',
  ];
  const hits = texts.map((text, i) => ({
    text,
    score: 1 - (i % 3) / 100,
    blockId: i % 5,
  }));
  for (const lambda of [0, 0.8, 1]) {
    for (const simThreshold of [0, 0.5, 0.92, 1, 2]) {
      const options = { k: hits.length, lambda, simThreshold };
      const expected = diversifyAndDedupe(hits, { ...options, sim: plain });
      const actual = diversifyAndDedupe(hits, options);
      assert.equal(actual.length, expected.length);
      actual.forEach((hit, i) => assert.equal(hit, expected[i]));
    }
  }
});

test('normalization is lazy and shared by equal text for one selection', (t) => {
  const texts = ['abcde', 'abcde', 'abcdef', 'defghi'];
  const hits = texts.map((text, blockId) => ({ blockId, text, score: 1 }));
  const original = String.prototype.normalize;
  let visits = 0;
  const spy = t.mock.method(String.prototype, 'normalize', function (form) {
    if (form === 'NFKD' && texts.includes(String(this))) visits++;
    return original.call(this, form);
  });
  const options = { k: hits.length, simThreshold: 2 };
  diversifyAndDedupe(hits, { k: 1 });
  assert.equal(visits, 0);
  diversifyAndDedupe(hits, { ...options, sim: () => 0 });
  assert.equal(visits, 0);
  diversifyAndDedupe(hits, options);
  assert.equal(visits, 3);
  diversifyAndDedupe(hits, options);
  assert.equal(visits, 6);
  spy.mock.restore();
});
