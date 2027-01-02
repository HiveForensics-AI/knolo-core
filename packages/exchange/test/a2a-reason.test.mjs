import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/a2a.js';

const VALID_OFFER_ID = `sha256-${'a'.repeat(64)}`;

test('buildExchangeAgentCard and readExchangeOfferRef say which field or URL rule failed', () => {
  assert.throws(
    () => readExchangeOfferRef({ url: 'https://peer.example' }),
    /V5 exchange agent card has no offer\. capabilities must be an object\./
  );
  assert.throws(
    () =>
      readExchangeOfferRef({
        url: 'https://peer.example',
        capabilities: {},
      }),
    /V5 exchange agent card has no offer\. capabilities\["knolo\.exchange\/offer"\] must be an object\./
  );

  assert.throws(
    () => buildExchangeAgentCard({ url: 123, offerId: VALID_OFFER_ID }),
    /V5 exchange agent card url must be https\. url must be a string\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'http://peer.example',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url must start with "https:\/\/"\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example/a b',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url must not contain whitespace or control characters\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example/a?x=1',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url must not contain "\\", "\?", or "#"\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://user@peer.example',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url authority must not contain userinfo\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example:99999',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url port must be between 1 and 65535\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example/a/../b',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url path must not contain "\." or "\.\." segments\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example/%ZZ',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url path contains invalid percent-encoding\./
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example/%5csecret',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. decoded url path must not contain/
  );
  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://127.1',
        offerId: VALID_OFFER_ID,
      }),
    /V5 exchange agent card url must be https\. url hostname must use canonical dotted-quad IPv4\./
  );

  assert.throws(
    () =>
      buildExchangeAgentCard({
        url: 'https://peer.example',
        offerId: 'not-a-digest',
      }),
    /V5 exchange agent card offer id is malformed\. offerId must be a sha256 digest\./
  );
  assert.throws(
    () =>
      readExchangeOfferRef({
        url: 'https://peer.example',
        capabilities: { 'knolo.exchange/offer': { offerId: 'bad' } },
      }),
    /V5 exchange agent card offer id is malformed\. capabilities\["knolo\.exchange\/offer"\]\.offerId must be a sha256 digest\./
  );
});
