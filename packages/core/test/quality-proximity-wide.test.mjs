import assert from 'node:assert/strict';
import test from 'node:test';
import { minCoverSpan } from '../dist/quality/proximity.js';

// Try every possible left endpoint. The earliest occurrence from each term
// at or after that endpoint determines the tightest possible right endpoint.
function referenceSpan(input) {
  const lists = [...input.values()].map((xs) => xs.filter(Number.isFinite));
  let best = Infinity;
  for (const left of lists.flat()) {
    let right = left;
    for (const xs of lists) {
      const first = Math.min(...xs.filter((x) => x >= left));
      right = Math.max(right, first);
      if (!Number.isFinite(right)) break;
    }
    best = Math.min(best, right - left);
  }
  return Number.isFinite(best) ? best : null;
}

test('minimum cover agrees with endpoint enumeration across widths and ties', () => {
  for (const width of [3, 15, 16, 17, 31, 32, 65]) {
    for (let shift = 0; shift < 5; shift++) {
      const input = new Map();
      for (let i = 0; i < width; i++) {
        const x = ((i * 17 + shift * 11) % 29) / 2;
        const xs = [12 + x, NaN, i - width, -x, x, x, 50 - i, Infinity];
        input.set(i, Object.freeze(xs));
      }
      assert.equal(minCoverSpan(input), referenceSpan(input), `${width}/${shift}`);
    }
  }
});

test('wide windows stop on exhaustion and can improve after many advances', () => {
  const input = new Map(Array.from({ length: 32 }, (_, i) => [i, [i]]));
  assert.equal(minCoverSpan(input), 31);
  input.set(0, Array.from({ length: 100 }, (_, i) => i - 98));
  assert.equal(minCoverSpan(input), 30);
  input.set(17, [NaN]);
  assert.equal(minCoverSpan(input), null);
});

test('wide windows skip overflowing spans and preserve a finite result', () => {
  const limit = Number.MAX_VALUE;
  const input = new Map(Array.from({ length: 17 }, (_, i) => [i, [limit]]));
  input.set(0, [-limit, -limit]);
  assert.equal(minCoverSpan(input), null);
  input.set(0, [-limit, -limit, limit]);
  assert.equal(minCoverSpan(input), 0);
});
