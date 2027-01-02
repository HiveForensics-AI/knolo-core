import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { types as UTIL_TYPES } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferWithEd25519,
  canonicalCbor,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeReceiptV1,
  exchangeOfferRootV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeDecisionWithEd25519,
  verifyKnowledgeExchangeReceiptWithEd25519,
} from '../../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DUMMY_TOKEN = {};
const MAX_JSON_DEPTH = 64;
const MAX_ARRAY_LEN = 10_000;
const MAX_OBJECT_KEYS = 10_000;

function getterOf(ctor, prop) {
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

function symbolGettersOf(ctor) {
  if (typeof ctor !== 'function' || !ctor.prototype) return [];
  return OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)
    .map((sym) => Object.getOwnPropertyDescriptor(ctor.prototype, sym)?.get)
    .filter((fn) => typeof fn === 'function');
}

const ZERO_ARG_BRAND_PROBES = [
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined,
  getterOf(typeof URL === 'function' ? URL : undefined, 'href'),
  getterOf(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    'aborted'
  ),
  getterOf(
    typeof AbortController === 'function' ? AbortController : undefined,
    'signal'
  ),
  getterOf(typeof Blob === 'function' ? Blob : undefined, 'size'),
  getterOf(typeof Request === 'function' ? Request : undefined, 'url'),
  getterOf(typeof Response === 'function' ? Response : undefined, 'status'),
  getterOf(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof DOMException === 'function' ? DOMException : undefined,
    'name'
  ),
  getterOf(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    'readable'
  ),
  getterOf(typeof Event === 'function' ? Event : undefined, 'type'),
  getterOf(
    typeof MessageChannel === 'function' ? MessageChannel : undefined,
    'port1'
  ),
  getterOf(
    typeof BroadcastChannel === 'function' ? BroadcastChannel : undefined,
    'name'
  ),
  ...symbolGettersOf(typeof Headers === 'function' ? Headers : undefined),
  OBJ_GET_PROTO([][Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''[Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''.matchAll(/a/g))?.next,
  typeof Intl?.Collator === 'function'
    ? Intl.Collator.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DateTimeFormat === 'function'
    ? Intl.DateTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DisplayNames === 'function'
    ? Intl.DisplayNames.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DurationFormat === 'function'
    ? Intl.DurationFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.ListFormat === 'function'
    ? Intl.ListFormat.prototype.resolvedOptions
    : undefined,
  getterOf(
    typeof Intl?.Locale === 'function' ? Intl.Locale : undefined,
    'baseName'
  ),
  typeof Intl?.NumberFormat === 'function'
    ? Intl.NumberFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.PluralRules === 'function'
    ? Intl.PluralRules.prototype.resolvedOptions
    : undefined,
  typeof Intl?.RelativeTimeFormat === 'function'
    ? Intl.RelativeTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.Segmenter === 'function'
    ? Intl.Segmenter.prototype.resolvedOptions
    : undefined,
].filter((fn) => typeof fn === 'function');

const FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_SP_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const HEADERS_HAS =
  typeof Headers === 'function' ? Headers.prototype.has : undefined;
const FORMDATA_HAS =
  typeof FormData === 'function' ? FormData.prototype.has : undefined;

function hasExoticBrand(value) {
  try {
    if (
      UTIL_TYPES.isNativeError(value) ||
      UTIL_TYPES.isDate(value) ||
      UTIL_TYPES.isRegExp(value) ||
      UTIL_TYPES.isMap(value) ||
      UTIL_TYPES.isSet(value) ||
      UTIL_TYPES.isWeakMap(value) ||
      UTIL_TYPES.isWeakSet(value) ||
      UTIL_TYPES.isPromise(value) ||
      UTIL_TYPES.isAnyArrayBuffer(value) ||
      UTIL_TYPES.isArrayBufferView(value) ||
      UTIL_TYPES.isBoxedPrimitive(value) ||
      UTIL_TYPES.isArgumentsObject(value) ||
      UTIL_TYPES.isGeneratorObject(value) ||
      UTIL_TYPES.isAsyncFunction(value) ||
      UTIL_TYPES.isMapIterator(value) ||
      UTIL_TYPES.isSetIterator(value) ||
      UTIL_TYPES.isModuleNamespaceObject(value) ||
      UTIL_TYPES.isExternal(value) ||
      (typeof UTIL_TYPES.isCryptoKey === 'function' &&
        UTIL_TYPES.isCryptoKey(value)) ||
      (typeof UTIL_TYPES.isKeyObject === 'function' &&
        UTIL_TYPES.isKeyObject(value))
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (let i = 0; i < ZERO_ARG_BRAND_PROBES.length; i += 1) {
    try {
      REFLECT_APPLY(ZERO_ARG_BRAND_PROBES[i], value, []);
      return true;
    } catch {}
  }
  if (FINAL_REG_UNREG !== undefined) {
    try {
      REFLECT_APPLY(FINAL_REG_UNREG, value, [DUMMY_TOKEN]);
      return true;
    } catch {}
  }
  if (URL_SP_HAS !== undefined) {
    try {
      REFLECT_APPLY(URL_SP_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (HEADERS_HAS !== undefined) {
    try {
      REFLECT_APPLY(HEADERS_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (FORMDATA_HAS !== undefined) {
    try {
      REFLECT_APPLY(FORMDATA_HAS, value, ['a']);
      return true;
    } catch {}
  }
  try {
    if (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function safeHasOwn(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    throw new TypeError('failed to inspect object property');
  }
}

function readOwnProp(obj, key) {
  if (!safeHasOwn(obj, key)) return undefined;
  try {
    return obj[key];
  } catch {
    throw new TypeError(`failed to read property ${String(key)}`);
  }
}

function snapshotDenseArray(value, label, maxLen = MAX_ARRAY_LEN) {
  let isArr = false;
  let len;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) len = value.length;
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen
  ) {
    throw new Error(`${label} length is invalid or exceeds bound`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!safeHasOwn(value, i)) {
      throw new Error(`${label} must not be sparse at index ${i}`);
    }
    try {
      out.push(value[i]);
    } catch {
      throw new TypeError(`${label}[${i}] threw during read`);
    }
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length read failed`);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(`${label} length mutated during read`);
  }
  return out;
}

function snapshotJsonTree(value, seen = new Set(), depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('expected JSON exceeds maximum nesting depth');
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new TypeError('expected JSON numbers must be finite and not -0');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new TypeError('expected JSON contains unsupported value type');
  }
  if (seen.has(value)) {
    throw new Error('circular reference in expected JSON');
  }
  seen.add(value);
  try {
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new TypeError('expected JSON contains invalid object');
    }
    if (isArr) {
      const items = snapshotDenseArray(value, 'expected JSON array');
      const snappedArr = [];
      for (let i = 0; i < items.length; i += 1) {
        snappedArr.push(snapshotJsonTree(items[i], seen, depth + 1));
      }
      return snappedArr;
    }
    if (!isPlainRecord(value)) {
      throw new TypeError('expected JSON objects must be plain records');
    }
    if (safeHasOwn(value, '__proto__')) {
      throw new Error('expected JSON must not contain own __proto__ key');
    }
    let keys;
    try {
      keys = OBJ_KEYS(value);
    } catch {
      throw new TypeError('failed to enumerate expected JSON object keys');
    }
    if (keys.length > MAX_OBJECT_KEYS) {
      throw new Error('expected JSON object exceeds key bound');
    }
    const snappedObj = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const child = snapshotJsonTree(readOwnProp(value, key), seen, depth + 1);
      OBJ_DEFINE_PROPERTY(snappedObj, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return snappedObj;
  } finally {
    seen.delete(value);
  }
}

function cmpCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function readAcceptOption(options, defaultValue) {
  if (options === undefined) return defaultValue;
  if (!isPlainRecord(options)) {
    throw new TypeError('conformance options must be a plain object');
  }
  if (!safeHasOwn(options, 'accept')) return defaultValue;
  const accept = readOwnProp(options, 'accept');
  if (accept === undefined) return defaultValue;
  if (typeof accept !== 'boolean') {
    throw new TypeError('conformance option accept must be a boolean');
  }
  return accept;
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(selfPath);
  } catch {
    return path.resolve(process.argv[1]) === selfPath;
  }
}

const keyringRoot = `sha256-${'ab'.repeat(32)}`;
const otherRoot = `sha256-${'cd'.repeat(32)}`;

export function validateExchangeExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('exchange expected.json must be a plain object');
  }
  const snapped = snapshotJsonTree(expected);
  if (!safeHasOwn(snapped, 'cases') || !ARRAY_IS_ARRAY(snapped.cases)) {
    throw new Error(
      'exchange expected.json must contain a non-empty cases array'
    );
  }
  const entries = snapped.cases;
  if (entries.length === 0) {
    throw new Error(
      'exchange expected.json must contain a non-empty cases array'
    );
  }
  const seen = new Set();
  const cases = [];
  for (let i = 0; i < entries.length; i += 1) {
    const name = entries[i];
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new Error(
        `exchange expected.cases[${i}] must be a non-empty string`
      );
    }
    if (seen.has(name)) {
      throw new Error(
        `duplicate exchange conformance case in expected.json: ${name}`
      );
    }
    seen.add(name);
    cases.push(name);
  }
  return cases;
}

async function makeKey() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  return {
    pair,
    publicKey: new Uint8Array(
      await webcrypto.subtle.exportKey('raw', pair.publicKey)
    ),
  };
}

function imageBytes() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('exchange-offer'),
        meta: {},
      },
    ],
  }).bytes;
}

function offerDraft(bytes, recipient, overrides = {}) {
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  return {
    sender: 'agent-a',
    recipient,
    artifactKind: 'knowledge-image',
    sha256: described.sha256,
    stateRoot: described.stateRoot,
    sizeBytes: described.sizeBytes,
    algorithm: 'Ed25519',
    keyId: 'agent-a-1',
    keyringRoot,
    nonce: Uint8Array.from([7, 7, 7, 7]),
    issuedAt: 100,
    expiresAt: 300,
    ...overrides,
  };
}

function keyringFor(sender, recipient, senderKey, options = {}) {
  return {
    keyringRoot,
    keys: [
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: sender.publicKey,
        ...senderKey,
      },
      {
        principal: 'agent-b',
        keyId: 'agent-b-1',
        publicKey: recipient.publicKey,
        ...(options.recipientKey ?? {}),
      },
    ],
  };
}

async function signedOffer(sender, bytes, recipient, overrides) {
  const draft = createKnowledgeExchangeOfferV1(
    offerDraft(bytes, recipient, overrides)
  );
  return signKnowledgeExchangeOfferWithEd25519(
    draft,
    sender.pair.privateKey,
    webcrypto
  );
}

export async function runExchangeConformance() {
  const done = new Set();
  const finish = (name) => {
    if (done.has(name)) {
      throw new Error(`duplicate executed conformance case: ${name}`);
    }
    done.add(name);
  };
  const sender = await makeKey();
  const recipient = await makeKey();
  const bytes = imageBytes();
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const offer = await signedOffer(sender, bytes, 'agent-b');
  const peers = keyringFor(sender, recipient);

  const cache = new KnowledgeSyncReplayCacheV1();
  const accepted = await acceptKnowledgeExchangeTransferWithEd25519(
    offer,
    bytes,
    peers,
    cache,
    150,
    webcrypto,
    'agent-b'
  );
  assert.equal(accepted.stateRoot, described.stateRoot);
  assert.equal(cache.size, 1);
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot,
      nonce: Uint8Array.from([8, 8, 8, 8]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    recipient.pair.privateKey,
    webcrypto
  );
  await verifyKnowledgeExchangeDecisionWithEd25519(
    offer,
    decision,
    peers,
    150,
    webcrypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer,
      role: 'recipient',
      decision: 'accept',
      verification: 'verified',
      policy: 'receive',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot,
      nonce: Uint8Array.from([9, 9, 9, 9]),
      issuedAt: 130,
      expiresAt: 300,
    }),
    recipient.pair.privateKey,
    webcrypto
  );
  await verifyKnowledgeExchangeReceiptWithEd25519(
    offer,
    receipt,
    peers,
    150,
    webcrypto
  );
  assert.equal(
    decodeKnowledgeExchangeReceiptV1(encodeKnowledgeExchangeReceiptV1(receipt))
      .receiptId,
    receipt.receiptId
  );
  finish('valid-offer');

  const wire = encodeKnowledgeExchangeOfferV1(offer);
  const decoded = decodeKnowledgeExchangeOfferV1(wire);
  assert.equal(decoded.offerId, offer.offerId);
  assert.deepEqual([...encodeKnowledgeExchangeOfferV1(decoded)], [...wire]);
  assert.match(exchangeOfferRootV1(decoded), /^sha256-[0-9a-f]{64}$/);
  const decisionWire = encodeKnowledgeExchangeDecisionV1(decision);
  assert.equal(
    decodeKnowledgeExchangeDecisionV1(decisionWire).decision,
    'accept'
  );
  finish('wire-roundtrip');

  const flipped = bytes.slice();
  flipped[flipped.length - 1] ^= 0xff;
  const tamperCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        offer,
        flipped,
        peers,
        tamperCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /artifact digest mismatch/
  );
  assert.equal(tamperCache.size, 0);
  finish('tampered-digest');

  const lied = await signedOffer(sender, bytes, 'agent-b', {
    stateRoot: otherRoot,
    nonce: Uint8Array.from([1, 1, 1, 1]),
  });
  const rootCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        lied,
        bytes,
        peers,
        rootCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /state root mismatch/
  );
  assert.equal(rootCache.size, 0);
  finish('state-root-mismatch');

  const foreign = await signedOffer(sender, bytes, 'agent-c', {
    nonce: Uint8Array.from([2, 2, 2, 2]),
  });
  const foreignCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        foreign,
        bytes,
        peers,
        foreignCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /recipient mismatch/
  );
  assert.equal(foreignCache.size, 0);
  finish('unauthorized-recipient');

  const expiredCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        offer,
        bytes,
        peers,
        expiredCache,
        300,
        webcrypto,
        'agent-b'
      ),
    /validity window/
  );
  assert.equal(expiredCache.size, 0);
  finish('expired-offer');

  const replayCache = new KnowledgeSyncReplayCacheV1();
  await acceptKnowledgeExchangeTransferWithEd25519(
    offer,
    bytes,
    peers,
    replayCache,
    150,
    webcrypto,
    'agent-b'
  );
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        offer,
        bytes,
        peers,
        replayCache,
        160,
        webcrypto,
        'agent-b'
      ),
    /replay/
  );
  assert.equal(replayCache.size, 1);
  finish('replayed-offer');

  const revoked = keyringFor(sender, recipient, { revokedAt: 100 });
  const revokedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        offer,
        bytes,
        revoked,
        revokedCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /revoked/
  );
  assert.equal(revokedCache.size, 0);
  finish('revoked-key');

  const inactive = keyringFor(sender, recipient, { notBefore: 200 });
  const inactiveCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        offer,
        bytes,
        inactive,
        inactiveCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /validity window/
  );
  assert.equal(inactiveCache.size, 0);
  finish('inactive-key');

  const wrongDecision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot,
      nonce: Uint8Array.from([3, 3, 3, 3]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    sender.pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionWithEd25519(
        offer,
        wrongDecision,
        peers,
        150,
        webcrypto
      ),
    /signature verification failed/
  );
  finish('decision-wrong-signer');

  assert.throws(
    () =>
      createKnowledgeExchangeReceiptV1({
        offer,
        role: 'recipient',
        decision: 'reject',
        verification: 'verified',
        policy: 'denied',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot,
        nonce: Uint8Array.from([4, 4, 4, 4]),
        issuedAt: 120,
        expiresAt: 300,
      }),
    /verified rejection/
  );
  finish('reject-cannot-verify');

  const junk = new TextEncoder().encode('not-a-knowledge-image');
  const junkOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: createHash('sha256').update(junk).digest('hex'),
      stateRoot: otherRoot,
      sizeBytes: junk.length,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot,
      nonce: Uint8Array.from([5, 5, 5, 5]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    sender.pair.privateKey,
    webcrypto
  );
  const junkCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        junkOffer,
        junk,
        peers,
        junkCache,
        150,
        webcrypto,
        'agent-b'
      ),
    /failed to mount/
  );
  assert.equal(junkCache.size, 0);
  finish('mount-failed');

  const record = decodeCanonicalCbor(wire);
  record.unexpected = true;
  assert.throws(
    () => decodeKnowledgeExchangeOfferV1(canonicalCbor(record)),
    /wire fields/
  );
  finish('extra-wire-field');

  const expectedCases = validateExchangeExpected(
    JSON.parse(
      UTF8_FATAL.decode(readFileSync(path.join(here, 'expected.json')))
    )
  );
  assert.deepEqual(
    [...done].sort(cmpCodeUnit),
    [...expectedCases].sort(cmpCodeUnit)
  );
  return [...done].sort(cmpCodeUnit);
}

if (isDirectEntrypoint()) {
  runExchangeConformance().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
