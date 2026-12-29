// Braintrust trace span and offline scorer helpers for @knolo/mcp@0.2.7.
// Targets braintrust@4.4.0 (initLogger / traced / Eval scorers).
// Importing this module does not contact Braintrust, read BRAINTRUST_API_KEY,
// spawn a subprocess, or call a model.
import { types } from 'node:util';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.7';
export const BRAINTRUST_SDK_VERSION = '4.4.0';
export const INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

const MAX_ARRAY_SCAN = 256;
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;

const objectToString = Object.prototype.toString;
const hasOwn = Object.prototype.hasOwnProperty;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isPlainObjectSafe(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value)
    ) {
      return false;
    }
    if (hasOwn.call(value, Symbol.toStringTag)) return false;
    if (objectToString.call(value) !== '[object Object]') return false;
    if (weakRefDeref) {
      try {
        weakRefDeref.call(value);
        return false;
      } catch {
        // Not a WeakRef.
      }
    }
    if (finalizationUnregister) {
      try {
        finalizationUnregister.call(value, {});
        return false;
      } catch {
        // Not a FinalizationRegistry.
      }
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwnSafe(target, key) {
  try {
    return hasOwn.call(target, key) ? target[key] : undefined;
  } catch {
    throw new TypeError(`Cannot read property "${key}".`);
  }
}

function readDenseArray(raw, label) {
  let isArr;
  try {
    isArr = Array.isArray(raw);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let length;
  try {
    length = raw.length;
  } catch {
    throw new TypeError(`${label} must have a readable length.`);
  }
  if (
    typeof length !== 'number' ||
    Object.is(length, -0) ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_ARRAY_SCAN
  ) {
    throw new TypeError(`${label} length must be a bounded integer.`);
  }
  const out = [];
  for (let i = 0; i < length; i += 1) {
    let present;
    let item;
    try {
      present = hasOwn.call(raw, i);
      item = present ? raw[i] : undefined;
    } catch {
      throw new TypeError(`${label} entries must be readable.`);
    }
    if (!present) {
      throw new TypeError(`${label} must not contain sparse holes.`);
    }
    out.push(item);
  }
  return out;
}

export function buildBraintrustRetrievalSpan(
  query,
  searchPayload,
  verifyPayload,
  options = {}
) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new TypeError('query must be a non-empty string.');
  }
  if (!isPlainObjectSafe(searchPayload)) {
    throw new TypeError('searchPayload must be a plain object.');
  }
  if (!isPlainObjectSafe(verifyPayload)) {
    throw new TypeError('verifyPayload must be a plain object.');
  }
  if (!isPlainObjectSafe(options)) {
    throw new TypeError('options must be a plain object.');
  }

  const rawLimit = readOwnSafe(options, 'limit');
  const limit = rawLimit === undefined ? 4 : rawLimit;
  if (
    typeof limit !== 'number' ||
    Object.is(limit, -0) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_ARRAY_SCAN
  ) {
    throw new RangeError(
      `limit must be a positive safe integer up to ${MAX_ARRAY_SCAN}.`
    );
  }

  const hits = readDenseArray(readOwnSafe(searchPayload, 'hits'), 'hits');
  const receipts = readDenseArray(
    readOwnSafe(searchPayload, 'receipts'),
    'receipts'
  );
  const verifyResults = readDenseArray(
    readOwnSafe(verifyPayload, 'results'),
    'results'
  );

  const topHit = hits.length > 0 && isPlainObjectSafe(hits[0]) ? hits[0] : null;
  const topReceipt =
    receipts.length > 0 && isPlainObjectSafe(receipts[0]) ? receipts[0] : null;
  const topVerify =
    verifyResults.length > 0 && isPlainObjectSafe(verifyResults[0])
      ? verifyResults[0]
      : null;

  const receiptId = topReceipt ? readOwnSafe(topReceipt, 'receiptId') : null;
  const stateRoot = topHit ? readOwnSafe(topHit, 'stateRoot') : null;
  const objectId = topHit ? readOwnSafe(topHit, 'objectId') : null;
  const excerpt = topHit ? readOwnSafe(topHit, 'excerpt') : null;
  const verified = topVerify ? readOwnSafe(topVerify, 'valid') === true : false;

  return {
    name: 'knolo_mcp_retrieval',
    type: 'tool',
    input: { query: query.trim(), limit },
    output: {
      excerpt: typeof excerpt === 'string' ? excerpt : '',
      objectId: typeof objectId === 'string' ? objectId : null,
      receiptId: typeof receiptId === 'string' ? receiptId : null,
      stateRoot: typeof stateRoot === 'string' ? stateRoot : null,
      verified,
    },
    metadata: {
      knoloMcpPackage: PUBLISHED_PACKAGE,
      braintrustSdkVersion: BRAINTRUST_SDK_VERSION,
      integrityNote: INTEGRITY_DISCLAIMER,
    },
  };
}

export function scoreKnoloReceiptGrounding(spanRecord) {
  if (!isPlainObjectSafe(spanRecord)) {
    throw new TypeError('spanRecord must be a plain object.');
  }
  const output = readOwnSafe(spanRecord, 'output');
  if (!isPlainObjectSafe(output)) {
    return {
      name: 'knolo_receipt_integrity',
      score: 0,
      metadata: { reason: 'missing output object', note: INTEGRITY_DISCLAIMER },
    };
  }
  const receiptId = readOwnSafe(output, 'receiptId');
  const stateRoot = readOwnSafe(output, 'stateRoot');
  const verified = readOwnSafe(output, 'verified');
  const ok =
    typeof receiptId === 'string' &&
    RECEIPT_ID_RE.test(receiptId) &&
    typeof stateRoot === 'string' &&
    STATE_ROOT_RE.test(stateRoot) &&
    verified === true;
  return {
    name: 'knolo_receipt_integrity',
    score: ok ? 1 : 0,
    metadata: {
      receiptId: typeof receiptId === 'string' ? receiptId : null,
      stateRoot: typeof stateRoot === 'string' ? stateRoot : null,
      verified: verified === true,
      note: INTEGRITY_DISCLAIMER,
    },
  };
}
