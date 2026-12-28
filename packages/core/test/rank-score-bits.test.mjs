import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, queryWithReceipt } from '../dist/index.js';
import { rankBM25L } from '../dist/rank.js';

// Receipts hash the scores, so one changed bit gives another replayHash and a
// stored Cortex trace no longer verifies.

test('V4 scores stay the ones @knolo/core 6.2.6 and 6.2.7 returned', async () => {
  const pack = await mountPack({
    src: await buildPack([
      {
        id: 'deploy',
        heading: 'Deploy guide',
        text: 'Deploy the service on Monday, then watch the error rate for one hour.',
      },
      {
        id: 'rollback',
        heading: 'Rollback guide',
        text: 'Roll back the deploy when the error rate stays above two percent. A rollback takes five minutes.',
      },
      { id: 'oncall', text: 'The on-call engineer decides on a rollback.' },
    ]),
  });
  const scores = (query) =>
    queryWithReceipt(pack, query, { topK: 3 }).hits.map((hit) => [
      hit.source,
      hit.score,
    ]);

  assert.deepEqual(scores('rollback guide'), [
    ['rollback', 2.2641424770116263],
    ['deploy', 1.21533036321122],
    ['oncall', 0.9823079925332475],
  ]);
  assert.deepEqual(scores('who decides on a rollback'), [
    ['oncall', 5.384697019266873],
    ['rollback', 1.3339446414216507],
    ['deploy', 0.8910270817011339],
  ]);
});

test('rankBM25L rounds each term like tf * (k1 + 1) / (tf + length norm)', () => {
  const k1 = 1.5;
  const b = 0.75;
  const docCount = 50;
  const df = 7;
  const idf = Math.log(1 + (docCount - df + 0.5) / (df + 0.5));
  for (let tf = 1; tf <= 12; tf += 1) {
    for (let len = 1; len <= 60; len += 1) {
      const avgLen = 17.25;
      const expected =
        idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (len / avgLen))));
      const [hit] = rankBM25L(
        new Map([[0, { tf: new Map([[1, tf]]) }]]),
        avgLen,
        docCount,
        new Map([[1, df]]),
        [len]
      );
      assert.equal(hit.score, expected, `tf=${tf} len=${len}`);
    }
  }
});

test('rankBM25L stays finite where the plain fraction would overflow', () => {
  const score = (tf, len, opts) =>
    rankBM25L(
      new Map([[0, { tf: new Map([[1, tf]]) }]]),
      1,
      2,
      new Map([[1, 1]]),
      [len],
      opts
    )[0].score;
  const limit = Math.log(2) * 2.5;
  assert.equal(score(Number.MAX_VALUE, 4), limit);
  // Only the denominator overflows here: tf / Infinity would score 0.
  assert.ok(score(1.1e308, 1.7e308, { k1: 0.5, b: 1 }) > 0);
});
