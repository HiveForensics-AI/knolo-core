import * as path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { MAX_EXCHANGE_URL_LENGTH } from '../dist/a2a.js';
import { buildExchangeAgentCard, readExchangeOfferRef } from '../dist/index.js';
import {
  MAX_EXCHANGE_PATH_LENGTH,
  contentCachePath,
  endpointPath,
  knoloHome,
  offerClaimPath,
  partialPath,
  receiptPath,
} from '../dist/paths.js';

const OFFER_ID = `sha256-${'ab'.repeat(32)}`;
const HEX64 = 'ab'.repeat(32);
const URL_VALID = 'https://agent.example/a2a';

function spoofToStringTag(obj) {
  Object.defineProperty(obj, Symbol.toStringTag, {
    configurable: true,
    value: 'Object',
  });
  return obj;
}

function makeRevokedProxy(target = {}) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

class CustomRecord {
  constructor() {
    this.url = URL_VALID;
    this.offerId = OFFER_ID;
    this.capabilities = { 'knolo.exchange/offer': { offerId: OFFER_ID } };
    this.KNOLO_HOME = '/tmp/custom';
  }
}

test('a2a rejects Symbol.toStringTag-spoofed built-ins, Proxies of built-ins, URL/DOMException/WeakRef/custom classes, and revoked Proxies without invoking toStringTag getters', () => {
  const crossDate = vm.runInNewContext('new Date()');
  const crossMap = vm.runInNewContext('new Map()');
  const forged = [
    spoofToStringTag(crossDate),
    spoofToStringTag(crossMap),
    spoofToStringTag(new Promise(() => {})),
    spoofToStringTag(new WeakMap()),
    spoofToStringTag(new WeakSet()),
    spoofToStringTag(new String('x')),
    spoofToStringTag(new Number(1)),
    spoofToStringTag(new SharedArrayBuffer(8)),
    new Proxy(new Date(), {}),
    new Proxy(new Map(), {}),
    new Proxy(new Set(), {}),
    new URL('https://agent.example/a2a'),
    new URLSearchParams('a=1'),
    new DOMException('boom'),
    new WeakRef({}),
    new CustomRecord(),
    Math,
    JSON,
  ];
  for (const item of forged) {
    if (item !== Math && item !== JSON) {
      Object.assign(item, {
        url: URL_VALID,
        offerId: OFFER_ID,
        capabilities: { 'knolo.exchange/offer': { offerId: OFFER_ID } },
      });
    }
    assert.throws(() => buildExchangeAgentCard(item), /must be an object/);
    assert.throws(() => readExchangeOfferRef(item), /must be an object/);
  }

  // Revoked Proxy must map to domain error (never raw V8 TypeError).
  assert.throws(
    () => buildExchangeAgentCard(makeRevokedProxy()),
    /must be an object/
  );
  assert.throws(
    () => readExchangeOfferRef(makeRevokedProxy()),
    /must be an object/
  );

  // Positive control: plain object with throwing Symbol.toStringTag getter is NOT invoked.
  let tagReads = 0;
  const card = {
    url: URL_VALID,
    offerId: OFFER_ID,
    get [Symbol.toStringTag]() {
      tagReads += 1;
      throw new Error('toStringTag must not be read');
    },
  };
  const built = buildExchangeAgentCard(card);
  assert.equal(tagReads, 0);
  assert.deepEqual(readExchangeOfferRef(built), {
    url: URL_VALID,
    offerId: OFFER_ID,
  });

  // Positive control: cross-realm plain objects and Object.create(null) are accepted.
  const crossInput = vm.runInNewContext(
    '({ url: "https://agent.example/a2a", offerId })',
    { offerId: OFFER_ID }
  );
  assert.deepEqual(buildExchangeAgentCard(crossInput), built);

  const nullProto = Object.assign(Object.create(null), {
    url: URL_VALID,
    offerId: OFFER_ID,
  });
  assert.deepEqual(buildExchangeAgentCard(nullProto), built);
});

test('a2a rejects getter accessors, non-enumerable properties, throwing Proxy traps, and resists Object.prototype.get/set pollution', () => {
  let getterCalls = 0;
  const withUrlGetter = {
    offerId: OFFER_ID,
    get url() {
      getterCalls += 1;
      return URL_VALID;
    },
  };
  assert.throws(
    () => buildExchangeAgentCard(withUrlGetter),
    /url must be https/
  );
  assert.equal(getterCalls, 0);

  const withNonEnumOfferId = { url: URL_VALID };
  Object.defineProperty(withNonEnumOfferId, 'offerId', {
    value: OFFER_ID,
    enumerable: false,
  });
  assert.throws(
    () => buildExchangeAgentCard(withNonEnumOfferId),
    /offer id is malformed/
  );

  const throwingProxy = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('raw proxy trap');
      },
    }
  );
  assert.throws(
    () => buildExchangeAgentCard(throwingProxy),
    /url must be https/
  );
  assert.throws(() => readExchangeOfferRef(throwingProxy), /has no offer/);

  // Polluting Object.prototype.get / Object.prototype.set must NOT break valid data properties.
  Object.prototype.get = () => 'polluted';
  Object.prototype.set = () => {};
  try {
    const built = buildExchangeAgentCard({ url: URL_VALID, offerId: OFFER_ID });
    assert.deepEqual(readExchangeOfferRef(built), {
      url: URL_VALID,
      offerId: OFFER_ID,
    });
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
  }
});

test('a2a enforces exported MAX_EXCHANGE_URL_LENGTH boundary fail-closed', () => {
  assert.equal(MAX_EXCHANGE_URL_LENGTH, 2_048);
  const prefix = 'https://agent.example/';
  const atLimit = prefix + 'a'.repeat(MAX_EXCHANGE_URL_LENGTH - prefix.length);
  assert.equal(atLimit.length, MAX_EXCHANGE_URL_LENGTH);
  const built = buildExchangeAgentCard({ url: atLimit, offerId: OFFER_ID });
  assert.equal(readExchangeOfferRef(built).url, atLimit);

  const overLimit = atLimit + 'a';
  assert.equal(overLimit.length, MAX_EXCHANGE_URL_LENGTH + 1);
  assert.throws(
    () => buildExchangeAgentCard({ url: overLimit, offerId: OFFER_ID }),
    /url must be https/
  );
  assert.throws(
    () =>
      readExchangeOfferRef({
        url: overLimit,
        capabilities: { 'knolo.exchange/offer': { offerId: OFFER_ID } },
      }),
    /url must be https/
  );
});

test('paths knoloHome rejects spoofed/proxied built-ins, URL/DOMException/custom classes, revoked Proxy, getter/non-enum KNOLO_HOME, and resists Object.prototype.get/set', () => {
  for (const badEnv of [
    spoofToStringTag(vm.runInNewContext('new Date()')),
    spoofToStringTag(new Promise(() => {})),
    spoofToStringTag(new WeakMap()),
    spoofToStringTag(new String('env')),
    new Proxy(new Date(), {}),
    new URL('https://agent.example'),
    new DOMException('boom'),
    new WeakRef({}),
    new CustomRecord(),
    Math,
    JSON,
  ]) {
    if (
      badEnv !== Math &&
      badEnv !== JSON &&
      !(badEnv instanceof CustomRecord)
    ) {
      badEnv.KNOLO_HOME = '/tmp/evil';
    }
    assert.throws(
      () => knoloHome(badEnv, '/tmp/home'),
      /Malformed V5 exchange env/
    );
  }
  assert.throws(
    () => knoloHome(makeRevokedProxy(), '/tmp/home'),
    /Malformed V5 exchange env/
  );

  let getterCalls = 0;
  const getterEnv = {
    get KNOLO_HOME() {
      getterCalls += 1;
      return '/tmp/evil';
    },
  };
  assert.throws(
    () => knoloHome(getterEnv, '/tmp/home'),
    /Malformed V5 exchange KNOLO_HOME/
  );
  assert.equal(getterCalls, 0);

  const nonEnumEnv = {};
  Object.defineProperty(nonEnumEnv, 'KNOLO_HOME', {
    value: '/tmp/evil',
    enumerable: false,
  });
  assert.throws(
    () => knoloHome(nonEnumEnv, '/tmp/home'),
    /Malformed V5 exchange KNOLO_HOME/
  );

  const trapEnv = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('raw proxy trap');
      },
    }
  );
  assert.throws(
    () => knoloHome(trapEnv, '/tmp/home'),
    /Malformed V5 exchange KNOLO_HOME/
  );

  // Polluting Object.prototype.get / Object.prototype.set must NOT break valid KNOLO_HOME.
  const pollutedCfg = path.resolve('polluted-ok');
  const fallbackHome = path.resolve('home-fallback');
  Object.prototype.get = () => 'polluted';
  Object.prototype.set = () => {};
  try {
    assert.equal(
      knoloHome({ KNOLO_HOME: pollutedCfg }, fallbackHome),
      path.resolve(pollutedCfg)
    );
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
  }

  // Positive controls: cross-realm env, Object.create(null) env, and real process.env with KNOLO_HOME set.
  const crossTarget = path.resolve('cross-knolo');
  const crossEnv = vm.runInNewContext(
    `({ KNOLO_HOME: ${JSON.stringify(crossTarget)} })`
  );
  assert.equal(knoloHome(crossEnv, fallbackHome), path.resolve(crossTarget));
  const nullTarget = path.resolve('null-knolo');
  const nullEnv = Object.assign(Object.create(null), {
    KNOLO_HOME: nullTarget,
  });
  assert.equal(knoloHome(nullEnv, fallbackHome), path.resolve(nullTarget));

  const hadKnoloHome = Object.prototype.hasOwnProperty.call(
    process.env,
    'KNOLO_HOME'
  );
  const prevKnoloHome = process.env.KNOLO_HOME;
  const realEnvTarget = path.resolve('real-process-env-knolo');
  process.env.KNOLO_HOME = realEnvTarget;
  try {
    assert.equal(knoloHome(), path.resolve(realEnvTarget));
  } finally {
    if (hadKnoloHome) {
      process.env.KNOLO_HOME = prevKnoloHome;
    } else {
      delete process.env.KNOLO_HOME;
    }
  }
});

test('paths enforce exported MAX_EXCHANGE_PATH_LENGTH boundary on KNOLO_HOME and base directories (platform-portable + resolved output)', () => {
  assert.equal(MAX_EXCHANGE_PATH_LENGTH, 4_096);
  const nativeRoot = path.parse(path.resolve('.')).root;
  const fallbackHome = path.resolve('home-fallback');
  const atLimit =
    nativeRoot + 'a'.repeat(MAX_EXCHANGE_PATH_LENGTH - nativeRoot.length);
  assert.equal(atLimit.length, MAX_EXCHANGE_PATH_LENGTH);
  const resolvedAtLimit = knoloHome({ KNOLO_HOME: atLimit }, fallbackHome);
  assert.equal(resolvedAtLimit, path.resolve(atLimit));
  assert.equal(
    contentCachePath(resolvedAtLimit, HEX64),
    path.join(resolvedAtLimit, 'cache', 'sha256', `${HEX64}.knolo`)
  );
  assert.equal(
    receiptPath(resolvedAtLimit, OFFER_ID),
    path.join(resolvedAtLimit, 'exchange', 'receipts', `${OFFER_ID}.cbor`)
  );
  assert.equal(endpointPath(atLimit), path.join(atLimit, 'endpoint.json'));

  // Fallback home + '.knolo' must stay within MAX_EXCHANGE_PATH_LENGTH so downstream path helpers accept it
  const sampleFallback = path.join(nativeRoot + 'x', '.knolo');
  const suffixLen = sampleFallback.length - (nativeRoot.length + 1);
  const fallbackAtLimit =
    nativeRoot +
    'b'.repeat(MAX_EXCHANGE_PATH_LENGTH - nativeRoot.length - suffixLen);
  const resolvedFallbackAtLimit = knoloHome({}, fallbackAtLimit);
  assert.equal(resolvedFallbackAtLimit.length, MAX_EXCHANGE_PATH_LENGTH);
  assert.equal(
    contentCachePath(resolvedFallbackAtLimit, HEX64),
    path.join(resolvedFallbackAtLimit, 'cache', 'sha256', `${HEX64}.knolo`)
  );
  assert.equal(
    receiptPath(resolvedFallbackAtLimit, OFFER_ID),
    path.join(
      resolvedFallbackAtLimit,
      'exchange',
      'receipts',
      `${OFFER_ID}.cbor`
    )
  );
  const fallbackOverAfterJoin = fallbackAtLimit + 'b';
  assert.throws(
    () => knoloHome({}, fallbackOverAfterJoin),
    /Malformed V5 exchange home directory/
  );

  // Relative KNOLO_HOME that grows past MAX_EXCHANGE_PATH_LENGTH upon path.resolve() must be rejected
  const cwdPrefixLen = path.resolve('z').length - 1;
  const relAtLimitLen = MAX_EXCHANGE_PATH_LENGTH - cwdPrefixLen;
  if (relAtLimitLen > 0) {
    const relAtLimit = 'r'.repeat(relAtLimitLen);
    const resolvedRel = knoloHome({ KNOLO_HOME: relAtLimit }, fallbackHome);
    assert.equal(resolvedRel.length, MAX_EXCHANGE_PATH_LENGTH);
    assert.equal(
      contentCachePath(resolvedRel, HEX64),
      path.join(resolvedRel, 'cache', 'sha256', `${HEX64}.knolo`)
    );
    assert.throws(
      () => knoloHome({ KNOLO_HOME: relAtLimit + 'r' }, fallbackHome),
      /Malformed V5 exchange KNOLO_HOME/
    );
  }

  const overLimit =
    nativeRoot + 'a'.repeat(MAX_EXCHANGE_PATH_LENGTH - nativeRoot.length + 1);
  assert.equal(overLimit.length, MAX_EXCHANGE_PATH_LENGTH + 1);
  assert.throws(
    () => knoloHome({ KNOLO_HOME: overLimit }, '/tmp/home'),
    /Malformed V5 exchange KNOLO_HOME/
  );
  assert.throws(
    () => knoloHome({}, overLimit),
    /Malformed V5 exchange home directory/
  );
  assert.throws(
    () => contentCachePath(overLimit, HEX64),
    /Malformed V5 exchange home directory/
  );
  assert.throws(
    () => receiptPath(overLimit, OFFER_ID),
    /Malformed V5 exchange home directory/
  );
  assert.throws(
    () => partialPath(overLimit, OFFER_ID),
    /Malformed V5 exchange home directory/
  );
  assert.throws(
    () => offerClaimPath(overLimit, OFFER_ID),
    /Malformed V5 exchange home directory/
  );
  assert.throws(
    () => endpointPath(overLimit),
    /Malformed V5 exchange store directory/
  );
});
