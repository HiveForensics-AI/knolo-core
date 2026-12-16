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

export function describeRegistryListPages(collection) {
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

export async function collectRegistryList({
  registry,
  segments,
  searchParams = {},
  itemKey,
  fetchImpl,
  pageSize = REGISTRY_LIST_PAGE_SIZE,
  maxPages = REGISTRY_LIST_MAX_PAGES,
  invalidMessage,
}) {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error(
      'Registry list page size must be an integer from 1 to 100.'
    );
  }
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw new Error('Registry list page cap must be a positive integer.');
  }

  const items = [];
  let firstBody;
  let url;
  let cursor;
  const seenCursors = new Set();

  for (let page = 0; page < maxPages; page += 1) {
    const params = { ...searchParams, limit: pageSize };
    delete params.cursor;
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

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
