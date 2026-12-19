import assert from 'node:assert/strict';
import test from 'node:test';
import { minCoverSpan } from '../dist/quality/proximity.js';

test('one term has zero span only when it has a finite occurrence', () => {
  assert.equal(minCoverSpan(), null);
  assert.equal(minCoverSpan(new Map([[4, []]])), null);
  assert.equal(minCoverSpan(new Map([[4, [NaN, Infinity]]])), null);
  assert.equal(minCoverSpan(new Map([[4, [NaN, 7, 2]]])), 0);
});

test('cover spans agree with exhaustive choices without changing posting lists', () => {
  const samples = [
    [], [2], [-3, 0, 2], [1, 1, 4], [7, 3, 1], [Infinity, -Infinity],
    [NaN, 1, 4], [4, 2, NaN, -1], [, 3, 5], [-2.5, 0.5, 7],
  ].map(list => Object.freeze(list));
  for (const a of samples) {
    for (const b of samples) {
      for (const c of samples) {
        // Independent oracle for these small lists. Pick one occurrence
        // per term and compare every valid interval, in the original order.
        let expected = null;
        for (const x of a) {
          for (const y of b) {
            for (const z of c) {
              if (![x, y, z].every(Number.isFinite)) continue;
              const span = Math.max(x, y, z) - Math.min(x, y, z);
              if (expected === null || span < expected) expected = span;
            }
          }
        }
        const positions = new Map([[9, a], [2, b], [15, c]]);
        assert.equal(minCoverSpan(positions), expected, `[${a}], [${b}], [${c}]`);
      }
    }
  }
});
