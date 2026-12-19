import assert from 'node:assert/strict';
import test from 'node:test';
import { impose, proof, readRule } from './layout.mjs';

const zine = { pages: 10, binding: 'left', padding: 'keep-cover' };

test('the ten-page zine keeps its cover on the outside', () => {
  assert.deepEqual(impose(zine), [
    { front: [10, 1], back: [2, null] },
    { front: [null, 3], back: [4, 9] },
    { front: [8, 5], back: [6, 7] },
  ]);
});

test('a right-bound four-page sheet swaps panels on both faces', () => {
  assert.deepEqual(impose({ ...zine, pages: 4, binding: 'right' }), [
    { front: [1, 4], back: [3, 2] },
  ]);
});

test('folding every layout restores page order and blank placement', () => {
  for (let pages = 4; pages <= 64; pages++) {
    for (const binding of ['left', 'right']) {
      for (const padding of ['append', 'keep-cover']) {
        const job = { pages, binding, padding };
        const reading = proof(job, impose(job));
        assert.equal(reading.length, 4 * Math.ceil(pages / 4));
        assert.deepEqual(
          reading.filter((page) => page !== null),
          Array.from({ length: pages }, (_, i) => i + 1)
        );
        if (padding === 'keep-cover') assert.equal(reading.at(-1), pages);
      }
    }
  }
});

test('a complete set of pages can still fail the proof', () => {
  const packet = impose({ ...zine, padding: 'append' });
  assert.throws(() => proof(zine, packet), /slot 10/);
  const sheets = impose(zine);
  sheets[1].back.reverse();
  assert.throws(() => proof(zine, sheets), /slot 4/);
  assert.throws(() => proof(zine, sheets.slice(1)), /sheet count/);
  sheets[0].front.push(null);
  assert.throws(() => proof(zine, sheets), /two panels/);
});

test('ambiguous instructions and malformed jobs require a decision', () => {
  const directive = 'Padding rule `append`';
  assert.equal(readRule(directive), 'append');
  assert.throws(() => readRule(''), /exactly one/);
  assert.throws(
    () => readRule(directive + '\nPadding rule `keep-cover`'),
    /exactly one/
  );
  assert.throws(() => readRule('Padding rule `rotate`'), /Unknown/);
  for (const pages of [0, -1, 3, 65, 4.5, '8', NaN, Infinity]) {
    assert.throws(() => impose({ ...zine, pages }), RangeError);
  }
  assert.throws(() => impose({ ...zine, binding: 'top' }), /binding/);
  assert.throws(() => impose({ ...zine, padding: '' }), /padding/);
});
