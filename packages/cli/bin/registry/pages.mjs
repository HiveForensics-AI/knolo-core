/**
 * Follow a registry list until nextCursor is absent.
 * The same filters are sent on every page. limit stays 100.
 */
import { registryApiUrl } from './config.mjs';
import { RegistryError } from './errors.mjs';
import { getJson } from './http.mjs';

export const REGISTRY_LIST_PAGE_SIZE = 100;
export const REGISTRY_LIST_MAX_PAGES = 100;

const PARTIAL_REFUSAL = 'Refusing to return a partial list.';
const INVALID_SEGMENT_CHARS = /[\\/?#\u0000-\u001f\u007f]/;

function ownProp(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export function describeRegistryListPages(collection) {
  if (
    typeof collection !== 'string' ||
    collection.trim().length === 0 ||
    /[\r\n\0]/.test(collection)
  ) {
    throw new Error('Registry list collection must be a non-empty string.');
  }
  return [
    `Reads GET /api/v1/${collection} one page at a time.`,
    `Each request sends limit=${REGISTRY_LIST_PAGE_SIZE} and the same filters.`,
    'When the response includes nextCursor, the next request sends that value as cursor.',
    'The command stops when nextCursor is absent, null, or empty.',
    'A registry that omits nextCursor returns that single response.',
    `At most ${REGISTRY_LIST_MAX_PAGES} pages are read.`,
    'A longer catalog exits with an error and does not print a partial list.',
    'A 400 invalid_cursor does the same.',
    'Retry the command.',
    'A cursor is only valid with the same filters and sort as the request that produced it.',
  ].join(' ');
}

export async function collectRegistryList(options) {
  if (!isRecord(options)) {
    throw new Error('Registry list options must be an object.');
  }
  const registry = ownProp(options, 'registry');
  const rawSegments = ownProp(options, 'segments');
  const rawSearchParams = ownProp(options, 'searchParams');
  const itemKey = ownProp(options, 'itemKey');
  const fetchImpl = ownProp(options, 'fetchImpl');
  const rawPageSize = ownProp(options, 'pageSize');
  const pageSize =
    rawPageSize === undefined ? REGISTRY_LIST_PAGE_SIZE : rawPageSize;
  const rawMaxPages = ownProp(options, 'maxPages');
  const maxPages =
    rawMaxPages === undefined ? REGISTRY_LIST_MAX_PAGES : rawMaxPages;
  const invalidMessage = ownProp(options, 'invalidMessage');

  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    throw new Error('Registry list segments must be a non-empty array.');
  }
  const segments = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawSegments, i)) {
      throw new Error('Registry list segments must not be sparse.');
    }
    const seg = rawSegments[i];
    if (
      typeof seg !== 'string' ||
      seg.trim().length === 0 ||
      seg === '.' ||
      seg === '..' ||
      INVALID_SEGMENT_CHARS.test(seg)
    ) {
      throw new Error('Registry list path segment is invalid.');
    }
    segments.push(seg);
  }
  if (typeof itemKey !== 'string' || itemKey.trim().length === 0) {
    throw new Error('Registry list itemKey must be a non-empty string.');
  }
  if (
    invalidMessage !== undefined &&
    (typeof invalidMessage !== 'string' || invalidMessage.length === 0)
  ) {
    throw new Error('Registry list invalidMessage must be a non-empty string.');
  }
  if (rawSearchParams !== undefined && !isRecord(rawSearchParams)) {
    throw new Error('Registry list searchParams must be an object.');
  }
  const baseParams = {};
  if (rawSearchParams !== undefined) {
    if (Object.prototype.hasOwnProperty.call(rawSearchParams, '__proto__')) {
      throw new Error('Registry list searchParams must not contain __proto__.');
    }
    const filterKeys = Object.keys(rawSearchParams)
      .filter((key) => key !== 'cursor' && key !== 'limit')
      .sort();
    for (const key of filterKeys) {
      const value = rawSearchParams[key];
      if (value === undefined || value === null || value === '') continue;
      baseParams[key] = value;
    }
  }
  if (
    typeof pageSize !== 'number' ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    throw new Error(
      'Registry list page size must be an integer from 1 to 100.'
    );
  }
  if (
    typeof maxPages !== 'number' ||
    !Number.isSafeInteger(maxPages) ||
    maxPages < 1
  ) {
    throw new Error('Registry list page cap must be a positive integer.');
  }

  baseParams.limit = pageSize;
  const canonicalBaseUrl = registryApiUrl(registry, segments, baseParams);

  const items = [];
  let firstBody;
  let url;
  let cursor;
  const seenCursors = new Set();

  for (let page = 0; page < maxPages; page += 1) {
    const pageUrl = new URL(canonicalBaseUrl.href);
    if (cursor !== undefined) pageUrl.searchParams.set('cursor', cursor);
    let body;
    try {
      body = await getJson(pageUrl, { fetchImpl });
    } catch (error) {
      if (isInvalidCursor(error)) {
        throw new Error(
          `Registry rejected the list cursor (invalid_cursor). ${PARTIAL_REFUSAL} Retry the command. A cursor is only valid with the same filters and sort as the request that produced it.`,
          { cause: error }
        );
      }
      throw error;
    }

    const pageItems =
      isRecord(body) && Object.prototype.hasOwnProperty.call(body, itemKey)
        ? body[itemKey]
        : undefined;
    if (!Array.isArray(pageItems)) {
      throw new Error(
        invalidMessage || `Registry returned an invalid ${itemKey} response.`
      );
    }

    if (page === 0) {
      firstBody = body;
      url = String(pageUrl);
    }
    for (const item of pageItems) items.push(item);

    const next = Object.prototype.hasOwnProperty.call(body, 'nextCursor')
      ? body.nextCursor
      : undefined;
    if (next === undefined || next === null || next === '') {
      return { items, firstBody, url, pages: page + 1 };
    }
    if (typeof next !== 'string') {
      throw new Error(
        `Registry returned an invalid list cursor. ${PARTIAL_REFUSAL}`
      );
    }
    if (seenCursors.has(next)) {
      throw new Error(`Registry repeated a list cursor. ${PARTIAL_REFUSAL}`);
    }
    seenCursors.add(next);
    cursor = next;
  }

  throw new Error(
    `Registry list did not finish within ${maxPages} pages. ${PARTIAL_REFUSAL}`
  );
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

function isRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isInvalidCursor(error) {
  if (!(error instanceof RegistryError) || error.status !== 400) return false;
  if (error.code === 'invalid_cursor') return true;
  const body = error.body;
  if (!isRecord(body)) return false;
  if (
    Object.prototype.hasOwnProperty.call(body, 'code') &&
    body.code === 'invalid_cursor'
  ) {
    return true;
  }
  const errField = Object.prototype.hasOwnProperty.call(body, 'error')
    ? body.error
    : undefined;
  if (errField === 'invalid_cursor') return true;
  return (
    isRecord(errField) &&
    Object.prototype.hasOwnProperty.call(errField, 'code') &&
    errField.code === 'invalid_cursor'
  );
}
