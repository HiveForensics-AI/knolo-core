// Helper for pairing Mem0 conversational memory with pinned Knolo evidence.
// Extracts verified citation metadata (imageId, objectId, stateRoot, receiptId)
// from a Knolo search hit + on-disk receipt so Mem0 stores auditable references
// instead of ungrounded prose. Does not call Mem0 APIs or any LLM.
// A receipt is an integrity check. It does not mean a claim is proven.
import { types } from 'node:util';

function hasExoticBrand(value) {
  try {
    if (
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isAsyncFunction(value) ||
      types.isBooleanObject(value) ||
      types.isBoxedPrimitive(value) ||
      types.isDate(value) ||
      types.isGeneratorFunction(value) ||
      types.isGeneratorObject(value) ||
      types.isMap(value) ||
      types.isMapIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isNativeError(value) ||
      types.isNumberObject(value) ||
      types.isPromise(value) ||
      types.isProxy(value) ||
      types.isRegExp(value) ||
      types.isSet(value) ||
      types.isSetIterator(value) ||
      types.isStringObject(value) ||
      types.isSymbolObject(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value)
    ) {
      return true;
    }
    try {
      WeakRef.prototype.deref.call(value);
      return true;
    } catch {
      // Not a WeakRef.
    }
    try {
      FinalizationRegistry.prototype.unregister.call(value, {});
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
    if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
      return true;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function isPlainRecord(value) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check. It does not mean a claim is proven.';

function safeOwnString(record, key) {
  try {
    if (!isPlainRecord(record)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(record, key)) return undefined;
    const val = record[key];
    return typeof val === 'string' && val.trim().length > 0
      ? val.trim()
      : undefined;
  } catch {
    throw new Error(`Invalid input: failed to read property "${key}".`);
  }
}

export function formatKnoloMemoryNote(input) {
  if (!isPlainRecord(input)) {
    throw new Error('Invalid input: expected a plain object.');
  }
  const userId = safeOwnString(input, 'userId');
  const query = safeOwnString(input, 'query');
  if (!userId) {
    throw new Error('Invalid input: userId must be a non-empty string.');
  }
  if (!query) {
    throw new Error('Invalid input: query must be a non-empty string.');
  }

  let hit;
  let receipt;
  try {
    hit = Object.prototype.hasOwnProperty.call(input, 'hit')
      ? input.hit
      : undefined;
    receipt = Object.prototype.hasOwnProperty.call(input, 'receipt')
      ? input.receipt
      : undefined;
  } catch {
    throw new Error('Invalid input: failed to read hit or receipt.');
  }
  if (!isPlainRecord(hit) || !isPlainRecord(receipt)) {
    throw new Error('Invalid input: hit and receipt must be plain objects.');
  }

  const imageId = safeOwnString(hit, 'imageId');
  const objectId = safeOwnString(hit, 'objectId');
  const stateRoot = safeOwnString(hit, 'stateRoot');
  const receiptId = safeOwnString(hit, 'receiptId');
  const excerpt = safeOwnString(hit, 'excerpt');
  const receiptVersion = safeOwnString(receipt, 'version');
  const receiptDigest = safeOwnString(receipt, 'recordDigest');
  const receiptStateRoot = safeOwnString(receipt, 'stateRoot');
  const receiptHitId = safeOwnString(receipt, 'receiptId');

  if (!imageId || !objectId || !stateRoot || !receiptId || !excerpt) {
    throw new Error(
      'Invalid hit: missing imageId, objectId, stateRoot, receiptId, or excerpt.'
    );
  }
  if (!/^qr_[a-f0-9]{24}$/.test(receiptId)) {
    throw new Error('Invalid hit: receiptId must match qr_<24 hex>.');
  }
  if (!/^sha256-[a-f0-9]{64}$/.test(stateRoot)) {
    throw new Error('Invalid hit: stateRoot must match sha256-<64 hex>.');
  }
  if (receiptVersion !== 'openclaw-knolo-query-v1') {
    throw new Error(
      'Invalid receipt: expected version openclaw-knolo-query-v1.'
    );
  }
  if (receiptHitId !== receiptId || receiptStateRoot !== stateRoot) {
    throw new Error(
      'Receipt mismatch: receiptId or stateRoot does not match hit.'
    );
  }
  if (!receiptDigest || !/^sha256-[a-f0-9]{64}$/.test(receiptDigest)) {
    throw new Error('Invalid receipt: missing valid sha256 recordDigest.');
  }

  return {
    user_id: userId,
    messages: [
      {
        role: 'assistant',
        content: `Cited ${imageId} object ${objectId} (receipt ${receiptId}): ${excerpt}`,
      },
    ],
    metadata: {
      source: 'knolo-mcp',
      knolo_image_id: imageId,
      knolo_object_id: objectId,
      knolo_state_root: stateRoot,
      knolo_receipt_id: receiptId,
      knolo_record_digest: receiptDigest,
      knolo_query: query,
      integrity_note: RECEIPT_DISCLAIMER,
    },
  };
}
