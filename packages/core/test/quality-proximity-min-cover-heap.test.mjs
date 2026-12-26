import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { minCoverSpan } from '../dist/quality/proximity.js';

function referenceMinCoverSpan(posMap) {
  const lists = [];
  for (const arr of posMap.values()) {
    const cleaned = arr
      .filter((v) => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (cleaned.length === 0) return null;
    lists.push(cleaned);
  }
  const idx = new Array(lists.length).fill(0);
  let best = null;
  while (true) {
    let min = Infinity;
    let max = -Infinity;
    let minList = 0;
    for (let i = 0; i < lists.length; i++) {
      const val = lists[i][idx[i]];
      if (val === undefined) return best;
      if (val < min) {
        min = val;
        minList = i;
      }
      if (val > max) max = val;
    }
    const span = max - min;
    if (Number.isFinite(span) && (best === null || span < best)) best = span;
    idx[minList]++;
  }
}

test('minCoverSpan heap implementation matches reference scan across 300 seeded randomized cases and extreme edge cases', () => {
  let seed = 0x51a7c3d1;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };

  for (let trial = 0; trial < 300; trial++) {
    const k = 1 + (rand() % 12);
    const map = new Map();
    for (let t = 0; t < k; t++) {
      const len = 1 + (rand() % 15);
      const arr = [];
      for (let j = 0; j < len; j++) {
        arr.push((rand() % 200) - 50);
      }
      map.set(t, arr);
    }
    assert.equal(
      minCoverSpan(map),
      referenceMinCoverSpan(map),
      `mismatch on trial ${trial}`
    );
  }

  assert.equal(
    minCoverSpan(
      new Map([
        [1, [-1e308, 10]],
        [2, [1e308]],
      ])
    ),
    1e308
  );
  const z = minCoverSpan(
    new Map([
      [1, [-0, 5]],
      [2, [-0, 8]],
    ])
  );
  assert.equal(Object.is(z, 0), true);
  assert.equal(
    minCoverSpan(
      new Map([
        [1, [1, 52]],
        [2, [1, 50]],
        [3, [51]],
      ])
    ),
    2
  );
});

test('minCoverSpan avoids O(k * n) blowup on large multi-term position maps', () => {
  const k = 2000;
  const perTerm = 80;
  const map = new Map();
  for (let t = 0; t < k; t++) {
    const positions = new Array(perTerm);
    for (let j = 0; j < perTerm; j++) {
      positions[j] = j * 4000 + t;
    }
    map.set(t, positions);
  }

  const start = performance.now();
  const span = minCoverSpan(map);
  const elapsedMs = performance.now() - start;

  assert.equal(span, k - 1);
  assert.ok(
    elapsedMs < 2000,
    `expected O(n log k) minCoverSpan under 2000ms for k=${k} x ${perTerm}, took ${elapsedMs.toFixed(1)}ms`
  );
});
