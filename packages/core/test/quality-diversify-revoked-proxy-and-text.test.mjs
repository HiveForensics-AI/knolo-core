import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

test('diversifyAndDedupe fails closed on revoked Proxy inputs and skips non-string text hits for default jaccard5', () => {
  const valid = [
    { blockId: 1, score: 0.9, text: 'alpha beta gamma delta' },
    { blockId: 2, score: 0.8, text: 'zeta eta theta iota' },
  ];

  const revokedOpts = Proxy.revocable({ k: 2 }, {});
  revokedOpts.revoke();
  assert.deepEqual(diversifyAndDedupe(valid, revokedOpts.proxy), []);

  const revokedHits = Proxy.revocable(valid, {});
  revokedHits.revoke();
  assert.deepEqual(diversifyAndDedupe(revokedHits.proxy, { k: 2 }), []);

  const revokedEntry = Proxy.revocable(valid[0], {});
  revokedEntry.revoke();
  const kept = diversifyAndDedupe(
    [
      revokedEntry.proxy,
      { blockId: 3, score: 0.95, text: 12345 },
      valid[0],
      valid[1],
    ],
    { k: 3 }
  );
  assert.deepEqual(
    kept.map((h) => h.blockId),
    [1, 2]
  );
});
