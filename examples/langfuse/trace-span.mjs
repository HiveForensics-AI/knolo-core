// Helper for recording Knolo MCP tool calls as Langfuse TOOL observations
// (or OpenTelemetry span attributes exported via @langfuse/otel).
// Captures pinned stateRoot, cited objectId, qr_ receiptId, and recordDigest
// without calling Langfuse Cloud or any LLM API.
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

function safeOwn(record, key) {
  try {
    if (!isPlainRecord(record)) return { present: false, value: undefined };
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return { present: false, value: undefined };
    }
    return { present: true, value: record[key] };
  } catch {
    throw new Error(`Invalid input: failed to read property "${key}".`);
  }
}

function requireOwnString(record, key, label) {
  const prop = safeOwn(record, key);
  if (typeof prop.value !== 'string' || prop.value.trim().length === 0) {
    throw new Error(`Invalid ${label}: ${key} must be a non-empty string.`);
  }
  return prop.value.trim();
}

export function buildKnoloToolObservation(input) {
  if (!isPlainRecord(input)) {
    throw new Error('Invalid input: expected a plain object.');
  }

  const traceId = requireOwnString(input, 'traceId', 'input');
  const toolName = requireOwnString(input, 'toolName', 'input');
  const query = requireOwnString(input, 'query', 'input');

  const durationProp = safeOwn(input, 'durationMs');
  const durationMs = durationProp.value;
  if (
    typeof durationMs !== 'number' ||
    Object.is(durationMs, -0) ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    throw new Error(
      'Invalid input: durationMs must be a non-negative finite number.'
    );
  }

  const hitProp = safeOwn(input, 'hit');
  const receiptProp = safeOwn(input, 'receipt');
  if (!isPlainRecord(hitProp.value) || !isPlainRecord(receiptProp.value)) {
    throw new Error('Invalid input: hit and receipt must be plain objects.');
  }

  const hit = hitProp.value;
  const receipt = receiptProp.value;

  const imageId = requireOwnString(hit, 'imageId', 'hit');
  const objectId = requireOwnString(hit, 'objectId', 'hit');
  const stateRoot = requireOwnString(hit, 'stateRoot', 'hit');
  const receiptId = requireOwnString(hit, 'receiptId', 'hit');

  const receiptVersion = requireOwnString(receipt, 'version', 'receipt');
  const receiptRecordId = requireOwnString(receipt, 'receiptId', 'receipt');
  const receiptStateRoot = requireOwnString(receipt, 'stateRoot', 'receipt');
  const recordDigest = requireOwnString(receipt, 'recordDigest', 'receipt');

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
  if (receiptRecordId !== receiptId || receiptStateRoot !== stateRoot) {
    throw new Error(
      'Receipt mismatch: receiptId or stateRoot does not match hit.'
    );
  }
  if (!/^sha256-[a-f0-9]{64}$/.test(recordDigest)) {
    throw new Error(
      'Invalid receipt: recordDigest must match sha256-<64 hex>.'
    );
  }

  return {
    type: 'TOOL',
    traceId,
    name: toolName,
    input: { query, imageId },
    output: {
      objectId,
      stateRoot,
      receiptId,
      recordDigest,
    },
    durationMs,
    otelAttributes: {
      'langfuse.observation.type': 'tool',
      'mcp.tool.name': toolName,
      'knolo.image_id': imageId,
      'knolo.object_id': objectId,
      'knolo.state_root': stateRoot,
      'knolo.receipt_id': receiptId,
      'knolo.record_digest': recordDigest,
      'knolo.model_called': false,
    },
    metadata: {
      integrity_note: RECEIPT_DISCLAIMER,
    },
  };
}
