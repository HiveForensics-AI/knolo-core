import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/a2a.js';

const OFFER_ID = `sha256-${'a'.repeat(64)}`;

test('agent cards reject empty, zero, or leading-zero ports, empty DNS labels, and dot-segment paths', () => {
  for (const badUrl of [
    'https://agent.example:/a2a',
    'https://[2001:db8::1]:/a2a',
    'https://agent.example:00443/a2a',
    'https://[2001:db8::1]:00443/a2a',
    'https://agent.example:0/a2a',
    'https://[2001:db8::1]:0/a2a',
    'https://agent.example/a/../b',
    'https://agent.example/a/./b',
    'https://agent.example/a/..',
    'https://agent.example/.',
    'https://agent.example/a/%2e%2e/b',
    'https://agent..example/a2a',
    'https://.agent.example/a2a',
  ]) {
    assert.throws(
      () => buildExchangeAgentCard({ url: badUrl, offerId: OFFER_ID }),
      /url must be https/,
      badUrl
    );
    assert.throws(
      () =>
        readExchangeOfferRef({
          url: badUrl,
          capabilities: { 'knolo.exchange/offer': { offerId: OFFER_ID } },
        }),
      /url must be https/,
      badUrl
    );
  }

  for (const okUrl of [
    'https://agent.example',
    'https://agent.example:8443/a2a',
    'https://[::1]:8443/a2a',
    'https://agent.example/team@1/a2a/\u{1F680}',
  ]) {
    const card = buildExchangeAgentCard({ url: okUrl, offerId: OFFER_ID });
    assert.equal(card.url, okUrl);
    assert.equal(readExchangeOfferRef(card).url, okUrl);
  }
});
