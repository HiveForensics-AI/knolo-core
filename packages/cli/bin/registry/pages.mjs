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
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const MAX_CURSOR_LENGTH = 4096;

function ownProp(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export function describeRegistryListPages(collection) {
  if (
    typeof collection !== 'string' ||
    collection.trim().length === 0 ||
    collection === '.' ||
    collection === '..' ||
    INVALID_SEGMENT_CHARS.test(collection)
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
    const pageLen = pageItems.length;
    for (let idx = 0; idx < pageLen; idx += 1) {
      if (!Object.prototype.hasOwnProperty.call(pageItems, idx)) {
        throw new Error(
          invalidMessage || `Registry returned an invalid ${itemKey} response.`
        );
      }
      items.push(pageItems[idx]);
    }

    const next = Object.prototype.hasOwnProperty.call(body, 'nextCursor')
      ? body.nextCursor
      : undefined;
    if (next === undefined || next === null || next === '') {
      return { items, firstBody, url, pages: page + 1 };
    }
    if (
      typeof next !== 'string' ||
      next.length > MAX_CURSOR_LENGTH ||
      CONTROL_CHAR_PATTERN.test(next)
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
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isInvalidCursor(error) {
  if (!(error instanceof RegistryError)) return false;
  try {
    if (error.status !== 400) return false;
    if (error.code === 'invalid_cursor') return true;
    const body = error.body;
    if (!isRecord(body)) return false;
    const bodyCode = ownProp(body, 'code');
    if (bodyCode === 'invalid_cursor') {
      return true;
    }
    const errField = ownProp(body, 'error');
    if (errField === 'invalid_cursor') return true;
    return isRecord(errField) && ownProp(errField, 'code') === 'invalid_cursor';
  } catch {
    return false;
  }
}
