// Provenance bridge pairing Zep Graphiti temporal episodes with pinned Knolo
// query receipts from @knolo/mcp@0.2.7.
// Importing this module does not open a network connection, connect to Neo4j
// or FalkorDB, or call any model.
import { types } from 'node:util';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.7';
export const GRAPHITI_CORE_VERSION = '1.0.1';
export const INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

const MAX_EXCERPT_CHARS = 4096;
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

export function buildGraphitiEpisodeProvenance(searchPayload, options = {}) {
  if (!isPlainObjectSafe(searchPayload)) {
    throw new TypeError('searchPayload must be a plain object.');
  }
  if (!isPlainObjectSafe(options)) {
    throw new TypeError('options must be a plain object.');
  }

  const rawMaxChars = readOwnSafe(options, 'maxExcerptChars');
  const maxExcerptChars = rawMaxChars === undefined ? 512 : rawMaxChars;
  if (
    typeof maxExcerptChars !== 'number' ||
    Object.is(maxExcerptChars, -0) ||
    !Number.isSafeInteger(maxExcerptChars) ||
    maxExcerptChars < 1 ||
    maxExcerptChars > MAX_EXCERPT_CHARS
  ) {
    throw new RangeError(
      `maxExcerptChars must be a positive safe integer up to ${MAX_EXCERPT_CHARS}.`
    );
  }

  const rawGroupId = readOwnSafe(options, 'groupId');
  const groupId = rawGroupId === undefined ? 'knolo-grounded' : rawGroupId;
  if (typeof groupId !== 'string' || !groupId.trim()) {
    throw new TypeError('groupId must be a non-empty string.');
  }

  const hits = readDenseArray(readOwnSafe(searchPayload, 'hits'), 'hits');
  const receipts = readDenseArray(
    readOwnSafe(searchPayload, 'receipts'),
    'receipts'
  );
  if (hits.length === 0 || receipts.length === 0) {
    throw new Error('searchPayload must include at least one hit and receipt.');
  }

  const firstHit = hits[0];
  const firstReceipt = receipts[0];
  if (!isPlainObjectSafe(firstHit) || !isPlainObjectSafe(firstReceipt)) {
    throw new TypeError('Hit and receipt entries must be plain objects.');
  }

  const objectId = readOwnSafe(firstHit, 'objectId');
  const stateRoot = readOwnSafe(firstHit, 'stateRoot');
  const excerpt = readOwnSafe(firstHit, 'excerpt');
  const receiptId = readOwnSafe(firstReceipt, 'receiptId');
  const receiptStateRoot = readOwnSafe(firstReceipt, 'stateRoot');

  if (typeof objectId !== 'string' || !objectId.trim()) {
    throw new TypeError('hit.objectId must be a non-empty string.');
  }
  if (typeof stateRoot !== 'string' || !STATE_ROOT_RE.test(stateRoot)) {
    throw new TypeError('hit.stateRoot must be a sha256- V5 state root.');
  }
  if (typeof receiptId !== 'string' || !RECEIPT_ID_RE.test(receiptId)) {
    throw new TypeError('receipt.receiptId must be a valid qr_ receipt id.');
  }
  if (receiptStateRoot !== stateRoot) {
    throw new Error('receipt.stateRoot must match hit.stateRoot.');
  }
  if (typeof excerpt !== 'string' || !excerpt.trim()) {
    throw new TypeError('hit.excerpt must be a non-empty string.');
  }

  return {
    group_id: groupId.trim(),
    source: 'knolo_mcp',
    source_description: `Knolo pinned Knowledge Image (${PUBLISHED_PACKAGE})`,
    episode_body: excerpt.trim().slice(0, maxExcerptChars),
    provenance: {
      receiptId,
      objectId: objectId.trim(),
      stateRoot,
      integrityNote: INTEGRITY_DISCLAIMER,
    },
  };
}
