import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/index.js';

const VALID_OFFER_ID = 'sha256-' + 'a'.repeat(64);

test('buildExchangeAgentCard and readExchangeOfferRef reject prototype-stripped and cross-realm exotic built-ins', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.url = 'https://example.com/offer';
  strippedDate.offerId = VALID_OFFER_ID;
  assert.throws(
    () => buildExchangeAgentCard(strippedDate),
    /agent card must be an object/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  Object.defineProperty(crossRealmMap, Symbol.toStringTag, { value: 'Object' });
  crossRealmMap['knolo.exchange/offer'] = { offerId: VALID_OFFER_ID };
  assert.throws(
    () =>
      readExchangeOfferRef({
        url: 'https://example.com/offer',
        capabilities: crossRealmMap,
      }),
    /has no offer/i
  );

  const strippedRegExp = /abc/;
  Object.setPrototypeOf(strippedRegExp, Object.prototype);
  strippedRegExp.offerId = VALID_OFFER_ID;
  assert.throws(
    () =>
      readExchangeOfferRef({
        url: 'https://example.com/offer',
        capabilities: { 'knolo.exchange/offer': strippedRegExp },
      }),
    /has no offer/i
  );
});
