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

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
        !(typeof value === 'number' && Number.isFinite(value))
      ) {
        throw new Error(`Registry API search parameter "${key}" must be a primitive value.`);
      }
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}
