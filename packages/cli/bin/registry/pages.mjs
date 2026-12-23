/**
 * Follow a registry list until nextCursor is absent.
 * The same filters are sent on every page. limit stays 100.
 */
import { registryApiUrl } from './config.mjs';
import { RegistryError } from './errors.mjs';
import { types as utilTypes } from 'node:util';
import { getJson } from './http.mjs';

export const REGISTRY_LIST_PAGE_SIZE = 100;
export const REGISTRY_LIST_MAX_PAGES = 100;

const PARTIAL_REFUSAL = 'Refusing to return a partial list.';
const INVALID_SEGMENT_CHARS = /[\\/?#\u0000-\u001f\u007f]/;
const INVALID_CURSOR_CHARS = /[\u0000-\u001f\u007f]/;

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
  if (rawSearchParams !== undefined && !isPlainRecord(rawSearchParams)) {
    throw new Error('Registry list searchParams must be an object.');
  }
  const baseParams = Object.create(null);
  const canonicalKeys = [];
  if (rawSearchParams !== undefined) {
    if (Object.prototype.hasOwnProperty.call(rawSearchParams, '__proto__')) {
      throw new Error('Registry list searchParams must not contain __proto__.');
    }
    const sortedKeys = Object.keys(rawSearchParams).sort();
    for (const key of sortedKeys) {
      if (key === 'cursor' || key === 'limit') continue;
      const value = rawSearchParams[key];
      if (value === undefined || value === null || value === '') continue;
      if (
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        !(typeof value === 'number' && Number.isFinite(value))
      ) {
        throw new Error(
          `Registry list search parameter "${key}" must be a primitive value.`
        );
      }
      baseParams[key] = value;
      canonicalKeys.push(key);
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
    const params = Object.create(null);
    for (const key of canonicalKeys) {
      params[key] = baseParams[key];
    }
    params.limit = pageSize;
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
    if (
      typeof next !== 'string' ||
      next.trim().length === 0 ||
      INVALID_CURSOR_CHARS.test(next)
    ) {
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

function isRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

const BRAND_TOKEN = {};

function hasInternalBrand(check) {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value) {
  if (!isRecord(value)) return false;
  let proto;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  try {
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return false;
    }
  } catch {
    return false;
  }
  if (
    utilTypes.isDate(value) ||
    utilTypes.isRegExp(value) ||
    utilTypes.isMap(value) ||
    utilTypes.isSet(value) ||
    utilTypes.isWeakMap(value) ||
    utilTypes.isWeakSet(value) ||
    utilTypes.isPromise(value) ||
    utilTypes.isAnyArrayBuffer(value) ||
    utilTypes.isArrayBufferView(value) ||
    utilTypes.isBoxedPrimitive(value) ||
    utilTypes.isNativeError(value) ||
    utilTypes.isArgumentsObject(value) ||
    utilTypes.isModuleNamespaceObject(value) ||
    utilTypes.isGeneratorObject(value)
  ) {
    return false;
  }
  if (
    typeof WeakRef === 'function' &&
    hasInternalBrand(() => WeakRef.prototype.deref.call(value))
  ) {
    return false;
  }
  if (
    typeof FinalizationRegistry === 'function' &&
    hasInternalBrand(() =>
      FinalizationRegistry.prototype.unregister.call(value, BRAND_TOKEN)
    )
  ) {
    return false;
  }
  return true;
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
