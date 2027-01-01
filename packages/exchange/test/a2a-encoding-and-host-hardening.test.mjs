import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExchangeAgentCard,
  readExchangeOfferRef,
} from '../dist/index.js';

const VALID_OFFER_ID = `sha256-${'a'.repeat(64)}`;

test('a2a URL validation rejects encoded traversal, control bytes, bad percent-encodings, invisible host chars, and non-canonical IPv4', () => {
  const rejectedUrls = [
    'https://agent.example/a/%2e%2e%2fsecret',
    'https://agent.example/a/%2f..%2fsecret',
    'https://agent.example/a/..%2fb',
    'https://agent.example/a/%5c..%5csecret',
    'https://agent.example/a/%00/b',
    'https://agent.example/a/%0d%0aX:1',
    'https://agent.example/%ZZ',
    'https://agent.example/%2',
    'https://agent.example/%ED%A0%80',
    'https://agent%2eexample/a2a',
    'https://agent.example\u200b/a2a',
    'https://a\u00adgent.example/a2a',
    'https://0x7f000001/a2a',
    'https://2130706433/a2a',
    'https://0177.0.0.1/a2a',
    'https://127.1/a2a',
  ];

  for (const url of rejectedUrls) {
    assert.throws(
      () => buildExchangeAgentCard({ url, offerId: VALID_OFFER_ID }),
      /https/,
      `expected rejected URL: ${url}`
    );
  }

  // Valid canonical URLs remain accepted.
  for (const okUrl of [
    'https://agent.example',
    'https://agent.example:8443/a2a',
    'https://[::1]:8443/a2a',
    'https://127.0.0.1/a2a',
    'https://agent.example/team@1/a2a/\u{1F680}',
  ]) {
    const card = buildExchangeAgentCard({ url: okUrl, offerId: VALID_OFFER_ID });
    assert.equal(readExchangeOfferRef(card).url, okUrl);
  }
});

test('buildExchangeAgentCard and readExchangeOfferRef reject non-plain built-in objects', () => {
  const validInput = { url: 'https://agent.example/a2a', offerId: VALID_OFFER_ID };
  const validCard = buildExchangeAgentCard(validInput);

  for (const badInput of [
    Object.assign(new Date(), validInput),
    Object.assign(new Map(), validInput),
    Object.assign(new Set(), validInput),
  ]) {
    assert.throws(() => buildExchangeAgentCard(badInput), /must be an object/);
  }

  for (const badCard of [
    Object.assign(new Date(), validCard),
    {
      url: validCard.url,
      capabilities: Object.assign(new Date(), validCard.capabilities),
    },
    {
      url: validCard.url,
      capabilities: {
        'knolo.exchange/offer': Object.assign(new Date(), { offerId: VALID_OFFER_ID }),
      },
    },
  ]) {
    assert.throws(() => readExchangeOfferRef(badCard), /must be an object|has no offer/);
  }
});
