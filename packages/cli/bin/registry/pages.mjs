/**
 * Follow a registry list until nextCursor is absent.
 * The same filters are sent on every page. limit stays 100.
 */
import { types as utilTypes } from 'node:util';
import { registryApiUrl } from './config.mjs';
import { RegistryError } from './errors.mjs';
import { getJson } from './http.mjs';

export const REGISTRY_LIST_PAGE_SIZE = 100;
export const REGISTRY_LIST_MAX_PAGES = 100;

const PARTIAL_REFUSAL = 'Refusing to return a partial list.';
const INVALID_SEGMENT_CHARS = /[\\/?#\u0000-\u001f\u007f]/;
const ENCODED_DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

function ownProp(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isInvalidSegment(segment) {
  return (
    typeof segment !== 'string' ||
    segment.trim().length === 0 ||
    segment === '.' ||
    segment === '..' ||
    ENCODED_DOT_SEGMENT.test(segment) ||
    INVALID_SEGMENT_CHARS.test(segment)
  );
}

export function describeRegistryListPages(collection) {
  if (isInvalidSegment(collection)) {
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
  const segLen = rawSegments.length;
  const segments = [];
  for (let i = 0; i < segLen; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawSegments, i)) {
      throw new Error('Registry list segments must not be sparse.');
    }
    const seg = rawSegments[i];
    if (isInvalidSegment(seg)) {
      throw new Error('Registry list path segment is invalid.');
    }
    segments.push(seg);
  }
  if (rawSegments.length !== segLen) {
    throw new Error(
      'Registry list segments must not change length while iterating.'
    );
  }
  if (typeof itemKey !== 'string' || itemKey.trim().length === 0) {
    throw new Error('Registry list itemKey must be a non-empty string.');
  }
  if (fetchImpl !== undefined && typeof fetchImpl !== 'function') {
    throw new Error('Registry list fetchImpl must be a function.');
  }
  if (
    invalidMessage !== undefined &&
    (typeof invalidMessage !== 'string' || invalidMessage.trim().length === 0)
  ) {
    throw new Error('Registry list invalidMessage must be a non-empty string.');
  }
  if (rawSearchParams !== undefined && !isPlainRecord(rawSearchParams)) {
    throw new Error('Registry list searchParams must be an object.');
  }
  const baseParams = {};
  if (rawSearchParams !== undefined) {
    if (Object.prototype.hasOwnProperty.call(rawSearchParams, '__proto__')) {
      throw new Error('Registry list searchParams must not contain __proto__.');
    }
    for (const [key, value] of Object.entries(rawSearchParams)) {
      if (key === 'cursor' || key === 'limit') continue;
      Object.defineProperty(baseParams, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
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

  const items = [];
  let firstBody;
  let url;
  let cursor;
  const seenCursors = new Set();

  for (let page = 0; page < maxPages; page += 1) {
    const params = { ...baseParams, limit: pageSize };
    if (cursor !== undefined) params.cursor = cursor;
    const pageUrl = registryApiUrl(registry, segments, params);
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

const OBJECT_PROTO = Object.prototype;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const REGEXP_SOURCE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const URL_HREF_GETTER =
  typeof URL === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const WEAK_PROBE = {};
const NOOP = () => {};

const BUILTIN_PROTOTYPES = new Set([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof URL === 'function' ? [URL.prototype] : []),
  ...(typeof URLSearchParams === 'function' ? [URLSearchParams.prototype] : []),
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  ...(typeof BigInt === 'function' ? [BigInt.prototype] : []),
  Symbol.prototype,
]);

const INTERNAL_SLOT_PROBES = [
  DATE_GET_TIME,
  MAP_SIZE_GETTER,
  SET_SIZE_GETTER,
  REGEXP_SOURCE_GETTER,
  ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  URL_HREF_GETTER,
  URL_SEARCH_PARAMS_TO_STRING,
  WEAK_REF_DEREF,
  BOOLEAN_VALUE_OF,
  NUMBER_VALUE_OF,
  STRING_VALUE_OF,
  BIGINT_VALUE_OF,
  SYMBOL_VALUE_OF,
];

function hasBuiltinBrand(value) {
  for (const probe of INTERNAL_SLOT_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    return !ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== null && BUILTIN_PROTOTYPES.has(proto)) return false;
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) {
      return false;
    }
    if (
      utilTypes.isNativeError(value) ||
      (ERROR_IS_ERROR !== undefined &&
        REFLECT_APPLY(ERROR_IS_ERROR, ERROR_CTOR, [value])) ||
      value instanceof ERROR_CTOR
    ) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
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
