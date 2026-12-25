import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExchangeAgentCard as build,
  readExchangeOfferRef as read,
} from '../dist/index.js';

const ID = `sha256-${'ab'.repeat(32)}`;
const URL = 'https://agent.example/team@1/a2a';
const inherit = (proto, own = {}) => Object.assign(Object.create(proto), own);

test('agent cards require strict https:// URLs without whitespace, control chars, or userinfo', () => {
  const valid = build({ url: URL, offerId: ID });
  assert.deepEqual(read(valid), { url: URL, offerId: ID });

  const caps = { 'knolo.exchange/offer': { offerId: ID } };
  for (const url of [
    'https://user:pass@agent.example/a2a',
    'https://@agent.example/a2a',
    'https:@agent.example/a2a',
    'https:/@agent.example/a2a',
    'https:///@agent.example/a2a',
    'https:agent.example/a2a',
    'https:/agent.example/a2a',
    'https:///agent.example/a2a',
    ' https://agent.example/a2a',
    'https://agent.example/a b',
    'https://agent.example/a\u00A0b',
    'https://agent.example/a2a\r\nX-Injected: 1',
    'https://agent.example/\ta2a',
    'https://agent.example\\@evil.example/a2a',
  ]) {
    assert.throws(() => build({ url, offerId: ID }), /url must be https/);
    assert.throws(() => read({ url, capabilities: caps }), /url must be https/);
  }
});

test('buildExchangeAgentCard and readExchangeOfferRef require own properties', () => {
  const offer = { offerId: ID };
  const caps = { 'knolo.exchange/offer': offer };
  assert.throws(() => build(null), /must be an object/);
  assert.throws(() => build([]), /must be an object/);
  assert.throws(() => build(inherit({ url: URL, offerId: ID })), /https/);
  assert.throws(() => build(inherit({ offerId: ID }, { url: URL })), /offer/);
  assert.throws(() => read(inherit({ url: URL, capabilities: caps })), /offer/);
  assert.throws(() => read({ url: URL, capabilities: inherit(caps) }), /offer/);
  assert.throws(
    () =>
      read({
        url: URL,
        capabilities: { 'knolo.exchange/offer': inherit(offer) },
      }),
    /offer id/
  );
  assert.throws(
    () => read(inherit({ url: URL }, { capabilities: caps })),
    /https/
  );
});
