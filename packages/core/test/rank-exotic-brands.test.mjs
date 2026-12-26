import assert from 'node:assert/strict';
import test from 'node:test';
import { rankBM25L } from '../dist/rank.js';

test('rankBM25L ignores reparented exotic built-in options objects', () => {
  const candidates = new Map([[0, { tf: new Map([[1, 2]]) }]]);
  const dfs = new Map([[1, 1]]);
  const baseline = rankBM25L(candidates, 10, 5, dfs, [10]);

  for (const ctor of [() => new Map(), () => new Set(), () => new Date(), () => Promise.resolve()]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    exotic.k1 = 0;
    exotic.b = 0;
    exotic.proximityBonus = () => 100;
    const ranked = rankBM25L(candidates, 10, 5, dfs, [10], exotic);
    assert.deepEqual(ranked, baseline);
  }
});
