// Pure-JS OpenInference / Arize Phoenix RETRIEVER span mapper for Knolo MCP
// search payloads. Records pinned stateRoot, objectId, and qr_ receiptId on
// retrieval spans without touching network sockets or model APIs.
import { types } from 'node:util';

export const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const MAX_ARRAY_ITEMS = 1000;
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;

function hasExoticBrand(value) {
  if (types.isNativeError(value) || types.isPromise(value)) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBrand(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    return OBJ_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function rejectOwnProto(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) {
    throw new TypeError('Input contains a circular reference.');
  }
  seen.add(value);
  let hasProto = false;
  let keys;
  try {
    hasProto = HAS_OWN(value, '__proto__');
    if (!hasProto) keys = Object.keys(value);
  } catch {
    seen.delete(value);
    throw new TypeError('Input object cannot be safely inspected.');
  }
  if (hasProto) {
    seen.delete(value);
    throw new TypeError('Input must not contain own __proto__ keys.');
  }
  for (const key of keys) {
    let child;
    try {
      child = value[key];
    } catch {
      seen.delete(value);
      throw new TypeError('Input property getter threw during inspection.');
    }
    rejectOwnProto(child, seen);
  }
  seen.delete(value);
}

function readOwn(obj, key) {
  try {
    return HAS_OWN(obj, key) ? obj[key] : undefined;
  } catch {
    throw new TypeError(`Cannot safely read property ${key}.`);
  }
}

function readDenseArray(value, label) {
  let isArr = false;
  let len;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) {
      len = value.length;
    }
  } catch {
    throw new TypeError(`${label} must be a readable array.`);
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > MAX_ARRAY_ITEMS
  ) {
    throw new TypeError(`${label} must be a bounded dense array.`);
  }
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let entry;
    try {
      present = HAS_OWN(value, i);
      if (present) {
        entry = value[i];
      }
    } catch {
      throw new TypeError(`${label}[${i}] cannot be safely read.`);
    }
    if (!present) {
      throw new TypeError(`${label} must not contain sparse holes.`);
    }
    items.push(entry);
  }
  return items;
}

function validateMaxDocs(value) {
  if (value === undefined) return 20;
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_ARRAY_ITEMS
  ) {
    throw new TypeError(
      'options.maxDocuments must be a positive safe integer.'
    );
  }
  return value;
}

export function buildPhoenixRetrieverSpan(searchPayload, options = {}) {
  if (!isPlainRecord(searchPayload)) {
    throw new TypeError('searchPayload must be a plain object.');
  }
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object.');
  }
  rejectOwnProto(searchPayload);
  rejectOwnProto(options);

  const queryRaw = readOwn(options, 'query');
  if (
    queryRaw !== undefined &&
    (typeof queryRaw !== 'string' || queryRaw.includes('\0'))
  ) {
    throw new TypeError('options.query must be a string without NUL bytes.');
  }
  const maxDocuments = validateMaxDocs(readOwn(options, 'maxDocuments'));

  const hits = readDenseArray(readOwn(searchPayload, 'hits'), 'hits');
  const receipts = readDenseArray(
    readOwn(searchPayload, 'receipts'),
    'receipts'
  );
  if (receipts.length === 0) {
    throw new TypeError(
      'searchPayload.receipts must contain at least one receipt.'
    );
  }

  const normalizedReceipts = receipts.map((row, idx) => {
    if (!isPlainRecord(row)) {
      throw new TypeError(`receipts[${idx}] must be a plain object.`);
    }
    const receiptId = readOwn(row, 'receiptId');
    const stateRoot = readOwn(row, 'stateRoot');
    const imageId = readOwn(row, 'imageId');
    if (typeof receiptId !== 'string' || !RECEIPT_ID_RE.test(receiptId)) {
      throw new TypeError(`receipts[${idx}].receiptId must match qr_<24-hex>.`);
    }
    if (typeof stateRoot !== 'string' || !STATE_ROOT_RE.test(stateRoot)) {
      throw new TypeError(
        `receipts[${idx}].stateRoot must be a sha256 digest.`
      );
    }
    if (imageId !== undefined && (typeof imageId !== 'string' || !imageId)) {
      throw new TypeError(
        `receipts[${idx}].imageId must be a non-empty string.`
      );
    }
    return {
      receiptId,
      stateRoot,
      ...(imageId ? { imageId } : {}),
    };
  });

  const primaryReceipt = normalizedReceipts[0];
  const documents = hits.slice(0, maxDocuments).map((hit, idx) => {
    if (!isPlainRecord(hit)) {
      throw new TypeError(`hits[${idx}] must be a plain object.`);
    }
    const objectId = readOwn(hit, 'objectId');
    const stateRoot = readOwn(hit, 'stateRoot');
    const excerpt = readOwn(hit, 'excerpt');
    const imageId = readOwn(hit, 'imageId');
    const score = readOwn(hit, 'score');
    if (typeof objectId !== 'string' || !objectId.trim()) {
      throw new TypeError(`hits[${idx}].objectId must be a non-empty string.`);
    }
    if (typeof stateRoot !== 'string' || !STATE_ROOT_RE.test(stateRoot)) {
      throw new TypeError(`hits[${idx}].stateRoot must be a sha256 digest.`);
    }
    if (typeof excerpt !== 'string') {
      throw new TypeError(`hits[${idx}].excerpt must be a string.`);
    }
    if (
      score !== undefined &&
      (typeof score !== 'number' ||
        !Number.isFinite(score) ||
        Object.is(score, -0))
    ) {
      throw new TypeError(`hits[${idx}].score must be a finite number.`);
    }
    return {
      'document.id': objectId,
      'document.content': excerpt,
      ...(score !== undefined ? { 'document.score': score } : {}),
      'document.metadata': {
        'knolo.object_id': objectId,
        'knolo.state_root': stateRoot,
        'knolo.receipt_id': primaryReceipt.receiptId,
        ...(typeof imageId === 'string' && imageId
          ? { 'knolo.image_id': imageId }
          : {}),
      },
    };
  });

  const attributes = {
    'openinference.span.kind': 'RETRIEVER',
    'knolo.receipt_id': primaryReceipt.receiptId,
    'knolo.state_root': primaryReceipt.stateRoot,
    'knolo.receipt_count': normalizedReceipts.length,
    'knolo.hit_count': documents.length,
    'knolo.receipt_disclaimer': RECEIPT_DISCLAIMER,
    'retrieval.documents': documents,
  };
  if (primaryReceipt.imageId) {
    attributes['knolo.image_id'] = primaryReceipt.imageId;
  }
  if (queryRaw !== undefined) {
    attributes['input.value'] = queryRaw;
  }

  return {
    name: 'knolo.retrieve',
    kind: 'INTERNAL',
    attributes,
    receipts: normalizedReceipts,
  };
}
