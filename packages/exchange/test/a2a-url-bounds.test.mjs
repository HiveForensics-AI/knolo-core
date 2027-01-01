import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/index.js';

const OFFER_ID = `sha256-${'ab'.repeat(32)}`;
const CAPS = { 'knolo.exchange/offer': { offerId: OFFER_ID } };

test('agent cards reject query strings, fragments, and lone UTF-16 surrogates in URLs', () => {
  for (const url of [
    'https://agent.example/a2a?token=1',
    'https://agent.example/a2a?',
    'https://agent.example/a2a#frag',
    'https://agent.example/a2a#',
    'https://agent.example/a2a/\uD800',
    'https://agent.example/a2a/\uDC00',
  ]) {
    assert.throws(
      () => buildExchangeAgentCard({ url, offerId: OFFER_ID }),
      /url must be https/,
      `build should reject ${JSON.stringify(url)}`
    );
    assert.throws(
      () => readExchangeOfferRef({ url, capabilities: CAPS }),
      /url must be https/,
      `read should reject ${JSON.stringify(url)}`
    );
  }

  const valid = 'https://agent.example/team@1/a2a/\u{1F680}';
  const card = buildExchangeAgentCard({ url: valid, offerId: OFFER_ID });
  assert.deepEqual(readExchangeOfferRef(card), {
    url: valid,
    offerId: OFFER_ID,
  });
});
