import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/a2a.js';

const OFFER_ID = `sha256-${'a'.repeat(64)}`;

test('a2a URL validation rejects double-encoded traversal, encoded separators, trailing-dot hosts, BiDi path chars, and oversized URLs', () => {
  const rejected = [
    'https://agent.example/%2e%2e%252fsecret',
    'https://agent.example/%252e%252e/secret',
    'https://agent.example/a%2fb',
    'https://agent.example/a%5cb',
    'https://agent.example./a2a',
    'https://agent.example/a2a/\u202eoffer',
    'https://agent.example/a2a/%e2%80%aeoffer',
    `https://agent.example/${'a'.repeat(2048)}`,
  ];

  for (const badUrl of rejected) {
    assert.throws(
      () => buildExchangeAgentCard({ url: badUrl, offerId: OFFER_ID }),
      /url must be https/,
      `expected buildExchangeAgentCard to reject ${badUrl.slice(0, 80)}`
    );
    assert.throws(
      () =>
        readExchangeOfferRef({
          url: badUrl,
          capabilities: { 'knolo.exchange/offer': { offerId: OFFER_ID } },
        }),
      /url must be https/,
      `expected readExchangeOfferRef to reject ${badUrl.slice(0, 80)}`
    );
  }
});

test('a2a rejects prototype-stripped Errors, tag-spoofed Errors, arguments, and boxed primitives without invoking getters', () => {
  const valid = { url: 'https://agent.example/a2a', offerId: OFFER_ID };
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const protoTagError = Object.setPrototypeOf(
    new Error('z'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })(1, 2);

  for (const bad of [
    Object.assign(strippedError, valid),
    Object.assign(tagSpoofedError, valid),
    Object.assign(protoTagError, valid),
    Object.assign(argsObj, valid),
    Object.assign(new Number(1), valid),
    Object.assign(new WeakMap(), valid),
  ]) {
    assert.throws(
      () => buildExchangeAgentCard(bad),
      /must be an object/
    );
  }

  let urlReads = 0;
  const singleReadInput = { offerId: OFFER_ID };
  Object.defineProperty(singleReadInput, 'url', {
    enumerable: true,
    get() {
      urlReads += 1;
      return 'https://agent.example/a2a';
    },
  });
  const card = buildExchangeAgentCard(singleReadInput);
  assert.equal(card.url, 'https://agent.example/a2a');
  assert.equal(urlReads, 1);
});
