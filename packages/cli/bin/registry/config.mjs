export const DEFAULT_PRODUCTION_REGISTRY = 'https://hub.knolo.dev';
export const DEFAULT_DEVELOPMENT_REGISTRY = 'http://localhost:3000';

const CONTROL_OR_BACKSLASH_PATTERN = /[\u0000-\u001f\u007f\\]/;
const INVALID_SEGMENT_PATTERN = /[\\/?#\u0000-\u001f\u007f]/;
const ENCODED_DOT_SEGMENT_PATTERN = /^%2e(?:%2e)?$/i;

function ownString(record, key) {
  return record &&
    typeof record === 'object' &&
    !Array.isArray(record) &&
    Object.hasOwn(record, key)
    ? record[key]
    : undefined;
}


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
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function resolveRegistryUrl({ value, env = process.env } = {}) {
  const hasValue = value !== undefined && value !== null && value !== '';
  const configured = hasValue ? value : ownString(env, 'KNOLO_HUB_URL');
  if (configured !== undefined && configured !== null && configured !== '') {
    return normalizeRegistryUrl(configured);
  }

  const development =
    ownString(env, 'NODE_ENV') === 'development' ||
    ownString(env, 'KNOLO_ENV') === 'development';
  return normalizeRegistryUrl(
    development ? DEFAULT_DEVELOPMENT_REGISTRY : DEFAULT_PRODUCTION_REGISTRY
  );
}

export function normalizeRegistryUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Registry URL must be a non-empty HTTP(S) URL.');
  }
  if (CONTROL_OR_BACKSLASH_PATTERN.test(value)) {
    throw new Error('Registry URL must not contain control characters or backslashes.');
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`Invalid registry URL: ${value}`);
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`Registry URL must use http or https: ${value}`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Registry URL must be an origin without credentials, query parameters, or fragments.');
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error('Registry URL must be an origin without a path.');
  }

  return url.origin;
}

export function registryApiUrl(registry, segments, searchParams) {
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new Error('Registry API path segments must be a non-empty array.');
  }
  const encodedSegments = [];
  for (let i = 0; i < segments.length; i += 1) {
    if (!Object.hasOwn(segments, i)) {
      throw new Error('Registry API path segments must not be sparse.');
    }
    const segment = segments[i];
    if (
      typeof segment !== 'string' ||
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      ENCODED_DOT_SEGMENT_PATTERN.test(segment) ||
      INVALID_SEGMENT_PATTERN.test(segment)
    ) {
      throw new Error('Registry API path segment is invalid.');
    }
    encodedSegments.push(encodeURIComponent(segment));
  }
  const url = new URL(normalizeRegistryUrl(registry));
  url.pathname = `/api/v1/${encodedSegments.join('/')}`;
  if (!url.pathname.startsWith('/api/v1/')) {
    throw new Error('Registry API path segment is invalid.');
  }
  if (searchParams !== undefined && searchParams !== null) {
    if (!isPlainRecord(searchParams) || Object.hasOwn(searchParams, '__proto__')) {
      throw new Error('Registry API searchParams must be a plain object.');
    }
    for (const key of Object.keys(searchParams)) {
      const value = searchParams[key];
      if (value === undefined || value === null || value === '') continue;
      if (
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        !(typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0))
      ) {
        throw new Error(`Registry API search parameter "${key}" must be a primitive value.`);
      }
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}
