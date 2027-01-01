import test from 'node:test';
import assert from 'node:assert/strict';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

// Plain MMR: every candidate is compared with every kept hit on every pick.
function everyPair(hits, { k, lambda = 0.8, simThreshold = 0.92, sim }) {
  const pool = [...hits].sort(
    (a, b) => b.score - a.score || a.blockId - b.blockId
  );
  const kept = [];
  while (pool.length && kept.length < k) {
    let best = -1;
    let bestMmr = -Infinity;
    pool.forEach((hit, index) => {
      const similar = kept.map((other) => sim(hit, other));
      if (similar.some((value) => value >= simThreshold)) return;
      const mmr = lambda * hit.score - (1 - lambda) * Math.max(0, ...similar);
      if (best === -1 || mmr > bestMmr) {
        best = index;
        bestMmr = mmr;
      }
    });
    if (best === -1) break;
    kept.push(pool.splice(best, 1)[0]);
  }
  return kept;
}

function randomSource(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

test('hits that cannot be picked are not compared', () => {
  // Scores fall by 1 per hit and similarity can cost at most 0.2, so each pick
  // is the next hit in order.
  const hits = Array.from({ length: 50 }, (_, index) => ({
    blockId: index,
    score: 50 - index,
    text: `hit ${index}`,
  }));
  let calls = 0;
  const kept = diversifyAndDedupe(hits, {
    k: 10,
    sim: () => {
      calls += 1;
      return 0.5;
    },
  });
  assert.deepEqual(
    kept.map((hit) => hit.blockId),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  );
  // The nine later picks are each compared with the hits kept before them.
  assert.equal(calls, 45);
});

test('two hits are compared at most once', () => {
  const hits = Array.from({ length: 12 }, (_, index) => ({
    blockId: index,
    score: 1,
    text: `hit ${index}`,
  }));
  const seen = new Set();
  diversifyAndDedupe(hits, {
    k: 6,
    sim: (a, b) => {
      const pair = `${a.blockId}:${b.blockId}`;
      assert.ok(!seen.has(pair), `compared ${pair} twice`);
      seen.add(pair);
      return a.blockId % 5 === b.blockId % 5 ? 1 : 0.1;
    },
  });
  assert.ok(seen.size > 0);
});

test('picks match a search that compares every pair', () => {
  const random = randomSource(294);
  for (let round = 0; round < 400; round += 1) {
    const size = 1 + Math.floor(random() * 30);
    // Close scores make similarity decide; spread scores make rank decide.
    const spread = [0, 0.05, 0.5, 10][round % 4];
    const hits = Array.from({ length: size }, (_, index) => ({
      blockId: index,
      score: 5 - Math.floor(random() * 8) * spread,
      text: `hit ${index}`,
    }));
    const table = hits.map(() => hits.map(() => random()));
    const options = {
      k: 1 + Math.floor(random() * 12),
      lambda: [0, 0.3, 0.8, 1][Math.floor(random() * 4)],
      simThreshold: [0.5, 0.92, 2][Math.floor(random() * 3)],
      sim: (a, b) => table[a.blockId][b.blockId],
    };
    assert.deepEqual(
      diversifyAndDedupe(hits, options),
      everyPair(hits, options),
      `round ${round}`
    );
  }
});
