
const NOOP = () => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = Error.isError;

function hasExoticBrand(value) {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch {}
  try { MAP_HAS.call(value, undefined); return true; } catch {}
  try { SET_HAS.call(value, undefined); return true; } catch {}
  try { WEAK_MAP_HAS.call(value, value); return true; } catch {}
  try { WEAK_SET_HAS.call(value, value); return true; } catch {}
  try { REGEXP_EXEC.call(value, ''); return true; } catch {}
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch {}
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch {}
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch {}
  try { NUMBER_VALUE_OF.call(value); return true; } catch {}
  try { STRING_VALUE_OF.call(value); return true; } catch {}
  try { SYMBOL_VALUE_OF.call(value); return true; } catch {}
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch {}
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(record, key) {
  return isPlainRecord(record) && Object.hasOwn(record, key)
    ? record[key]
    : undefined;
}

export class RegistryError extends Error {
  constructor(message, options = {}) {
    const status = ownField(options, 'status');
    const code = ownField(options, 'code');
    const url = ownField(options, 'url');
    const body = ownField(options, 'body');
    const cause = ownField(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryError';
    this.status = status;
    this.code = code;
    this.url = url;
    this.body = body;
  }
}

export class RegistryNetworkError extends Error {
  constructor(message, options = {}) {
    const url = ownField(options, 'url');
    const cause = ownField(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryNetworkError';
    this.url = url;
  }
}

export function registryErrorMessage(details = {}) {
  const status = ownField(details, 'status');
  const code = ownField(details, 'code');
  const body = ownField(details, 'body');
  const url = ownField(details, 'url');
  if (status === 401 || code === 'unauthenticated') {
    return 'Hub authentication failed. Use Authorization: Bearer kno_…; a revoked token can also return 401. GitHub sign-in is only required to mint tokens.';
  }
  const bodyError = ownField(body, 'error');
  if (typeof bodyError === 'string' && bodyError.trim()) {
    return bodyError.trim();
  }
  if (status === 404 || code === 'not_found') return 'Registry resource not found.';
  if (status === 410 || code === 'yanked') return 'Registry version is yanked.';
  if (status === 413 || code === 'too_large') return 'Registry artifact is too large.';
  if (status === 503 || code === 'unconfigured') return 'Registry is not configured.';
  return `Registry request failed${status ? ` with HTTP ${status}` : ''}${url ? `: ${url}` : '.'}`;
}
