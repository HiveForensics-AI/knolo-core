import { types } from 'node:util';

export const DEFAULT_PRODUCTION_REGISTRY = 'https://hub.knolo.dev';
export const DEFAULT_DEVELOPMENT_REGISTRY = 'http://localhost:3000';

const CONTROL_OR_BACKSLASH_PATTERN = /[\u0000-\u001f\u007f\\]/;
const INVALID_SEGMENT_PATTERN = /[\\/?#\u0000-\u001f\u007f]/;
const ENCODED_DOT_SEGMENT_PATTERN = /^(?:\.|%2e){1,2}$/i;
const ENCODED_INVALID_SEGMENT_PATTERN =
  /(?:%2f|%5c|%3f|%23|%0[0-9a-f]|%1[0-9a-f]|%7f)/i;

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(record, key) {
  try {
    return Object.hasOwn(record, key);
  } catch {
    return false;
  }
}

function ownKeysSafe(record) {
  try {
    return Object.keys(record);
  } catch {
    return null;
  }
}

function ownPropSafe(record, key) {
  try {
    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      !Object.hasOwn(record, key)
    ) {
      return undefined;
    }
    return record[key];
  } catch {
    return undefined;
  }
}

function ownString(record, key) {
  return ownPropSafe(record, key);
}

const MAX_API_SEGMENTS = 1024;

function isExoticBuiltIn(value) {
  try {
    return (
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isArrayBufferView(value) ||
      types.isAnyArrayBuffer(value)
    );
  } catch {
    return true;
  }
}

function isPlainRecord(value) {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return false;
    if (isExoticBuiltIn(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function hasUnsafeDecodedSegment(segment) {
  let current = segment;
  for (let pass = 0; pass < 2; pass += 1) {
    let decoded;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return false;
    }
    if (decoded === current) return false;
    if (
      decoded === '.' ||
      decoded === '..' ||
      ENCODED_DOT_SEGMENT_PATTERN.test(decoded) ||
      INVALID_SEGMENT_PATTERN.test(decoded) ||
      ENCODED_INVALID_SEGMENT_PATTERN.test(decoded)
    ) {
      return true;
    }
    current = decoded;
  }
  return false;
}

export function resolveRegistryUrl(options = {}) {
  if (options === null || options === undefined) {
    options = {};
  }
  if (!isPlainRecord(options)) {
    throw new Error('Registry URL options must be a plain object.');
  }
  const value = ownPropSafe(options, 'value');
  const rawEnv = ownPropSafe(options, 'env');
  const env = rawEnv === undefined ? process.env : rawEnv;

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
    throw new Error(
      'Registry URL must not contain control characters or backslashes.'
    );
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
    throw new Error(
      'Registry URL must be an origin without credentials, query parameters, or fragments.'
    );
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error('Registry URL must be an origin without a path.');
  }

  return url.origin;
}

export function registryApiUrl(registry, segments, searchParams) {
  let segmentCount = 0;
  if (!isArraySafe(segments)) {
    throw new Error('Registry API path segments must be a non-empty array.');
  }
  try {
    segmentCount = segments.length;
  } catch {
    throw new Error('Registry API path segments must be a non-empty array.');
  }
  if (
    typeof segmentCount !== 'number' ||
    Object.is(segmentCount, -0) ||
    !Number.isSafeInteger(segmentCount) ||
    segmentCount < 1 ||
    segmentCount > MAX_API_SEGMENTS
  ) {
    throw new Error('Registry API path segments must be a non-empty array.');
  }
  const encodedSegments = [];
  for (let i = 0; i < segmentCount; i += 1) {
    if (!hasOwnSafe(segments, i)) {
      throw new Error('Registry API path segments must not be sparse.');
    }
    let segment;
    try {
      segment = segments[i];
    } catch {
      throw new Error('Registry API path segment is invalid.');
    }
    if (
      typeof segment !== 'string' ||
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      ENCODED_DOT_SEGMENT_PATTERN.test(segment) ||
      INVALID_SEGMENT_PATTERN.test(segment) ||
      ENCODED_INVALID_SEGMENT_PATTERN.test(segment) ||
      hasUnsafeDecodedSegment(segment)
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
    if (!isPlainRecord(searchParams) || hasOwnSafe(searchParams, '__proto__')) {
      throw new Error('Registry API searchParams must be a plain object.');
    }
    const keys = ownKeysSafe(searchParams);
    if (!keys) {
      throw new Error('Registry API searchParams must be a plain object.');
    }
    for (const key of keys) {
      let value;
      try {
        value = searchParams[key];
      } catch {
        throw new Error(
          `Registry API search parameter "${key}" must be a primitive value.`
        );
      }
      if (value === undefined || value === null || value === '') continue;
      if (
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        !(typeof value === 'number' && Number.isFinite(value))
      ) {
        throw new Error(
          `Registry API search parameter "${key}" must be a primitive value.`
        );
      }
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}
