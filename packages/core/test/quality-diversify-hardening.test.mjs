import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

test('diversifyAndDedupe handles null/inherited opts, sparse hits, and non-numeric scores without throwing', () => {
  const sample = [
    { blockId: 1, score: 0.9, text: 'alpha beta gamma delta epsilon' },
    { blockId: 2, score: 0.7, text: 'zeta eta theta iota kappa' },
  ];

  assert.deepEqual(diversifyAndDedupe(sample, null), []);
  assert.deepEqual(diversifyAndDedupe(sample, []), []);

  const inheritedOpts = Object.create({ k: 2 });
  assert.deepEqual(diversifyAndDedupe(sample, inheritedOpts), []);

  const sparseHits = new Array(3);
  sparseHits[0] = sample[0];
  sparseHits[2] = { blockId: 'bad', score: 0.8, text: 'invalid' };
  const kept = diversifyAndDedupe(sparseHits, { k: 2 });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].blockId, 1);

  const normal = diversifyAndDedupe(sample, { k: 2 });
  assert.equal(normal.length, 2);
});
