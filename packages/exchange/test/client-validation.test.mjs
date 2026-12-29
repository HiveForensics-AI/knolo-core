import assert from 'node:assert/strict';
import test from 'node:test';
import { publishExchangeOffer, pullExchangeOffer } from '../dist/client.js';

const DUMMY_CONFIG = {};

test('publishExchangeOffer and pullExchangeOffer reject invalid now, ttlMs, and expiresAt overflow', async () => {
  for (const badNow of [-1, -0, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      () =>
        publishExchangeOffer(DUMMY_CONFIG, {
          imagePath: 'sample.knolo',
          to: 'agent-b',
          now: badNow,
        }),
      /non-negative safe integer/
    );
    await assert.rejects(
      () =>
        pullExchangeOffer(DUMMY_CONFIG, {
          offerId: 'offer-1',
          from: 'agent-a',
          now: badNow,
        }),
      /non-negative safe integer/
    );
  }

  for (const badTtl of [0, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      () =>
        publishExchangeOffer(DUMMY_CONFIG, {
          imagePath: 'sample.knolo',
          to: 'agent-b',
          now: 1000,
          ttlMs: badTtl,
        }),
      /positive safe integer/
    );
    await assert.rejects(
      () =>
        pullExchangeOffer(DUMMY_CONFIG, {
          offerId: 'offer-1',
          from: 'agent-a',
          now: 1000,
          ttlMs: badTtl,
        }),
      /positive safe integer/
    );
  }

  await assert.rejects(
    () =>
      publishExchangeOffer(DUMMY_CONFIG, {
        imagePath: 'sample.knolo',
        to: 'agent-b',
        now: Number.MAX_SAFE_INTEGER - 10,
        ttlMs: 100,
      }),
    /expiresAt exceeds safe integer range/
  );
  await assert.rejects(
    () =>
      pullExchangeOffer(DUMMY_CONFIG, {
        offerId: 'offer-1',
        from: 'agent-a',
        now: Number.MAX_SAFE_INTEGER - 10,
        ttlMs: 100,
      }),
    /expiresAt exceeds safe integer range/
  );
});
