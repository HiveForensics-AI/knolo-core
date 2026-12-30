import { types as nodeUtilTypes } from 'node:util';
import {
  RegistryError,
  RegistryNetworkError,
  registryErrorMessage,
} from './errors.mjs';

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const MAX_HEADER_ENTRIES = 1024;
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_BUFFER_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function isMapLike(value) {
  if (!value || typeof value !== 'object') return false;
  if (MAP_SIZE_GET) {
    try {
      return typeof Reflect.apply(MAP_SIZE_GET, value, []) === 'number';
    } catch {
      return false;
    }
  }
  try {
    return value instanceof Map;
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
  if (nodeUtilTypes.isNativeError(value)) return true;
  if (nodeUtilTypes.isPromise(value)) return true;
  if (nodeUtilTypes.isArgumentsObject(value)) return true;
  if (nodeUtilTypes.isModuleNamespaceObject(value)) return true;
  if (ArrayBuffer.isView(value)) return true;
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  for (const [fn, args] of [
    [DATE_GET_TIME, []],
    [WEAKMAP_HAS, [SENTINEL_OBJ]],
    [WEAKSET_HAS, [SENTINEL_OBJ]],
    [STRING_VALUE_OF, []],
    [NUMBER_VALUE_OF, []],
    [BOOLEAN_VALUE_OF, []],
    [SYMBOL_VALUE_OF, []],
    ...(BIGINT_VALUE_OF ? [[BIGINT_VALUE_OF, []]] : []),
  ]) {
    try {
      Reflect.apply(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE_GET,
    MAP_SIZE_GET,
    SET_SIZE_GET,
    ARRAY_BUFFER_LEN,
    SHARED_ARRAY_BUFFER_LEN,
    URL_HREF_GET,
  ]) {
    if (!getter) continue;
    try {
      Reflect.apply(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function safeUrlString(url) {
  if (typeof url === 'string') return url;
  try {
    if (url instanceof URL) return url.href;
    return String(url);
  } catch {
    return '[invalid url]';
  }
}

function formatUrlLabel(url) {
  try {
    return new URL(safeUrlString(url)).origin;
  } catch {
    return safeUrlString(url);
  }
}

function getHeadersEntriesIterator(value) {
  try {
    if (typeof Headers === 'function' && value instanceof Headers) {
      return value.entries();
    }
    if (isMapLike(value)) return null;
    const entriesFn = value.entries;
    const getFn = value.get;
    const appendFn = value.append;
    if (
      typeof entriesFn === 'function' &&
      typeof getFn === 'function' &&
      typeof appendFn === 'function'
    ) {
      return entriesFn.call(value);
    }
  } catch {
    return null;
  }
  return null;
}

function headerEntries(incoming) {
  if (!incoming || typeof incoming !== 'object') return [];
  let isArr = false;
  try {
    isArr = Array.isArray(incoming);
  } catch {
    return [];
  }
  if (isArr) {
    let len;
    try {
      len = incoming.length;
    } catch {
      throw new TypeError('Invalid HTTP headers.');
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > MAX_HEADER_ENTRIES
    ) {
      throw new TypeError('Invalid HTTP headers.');
    }
    const pairs = [];
    for (let i = 0; i < len; i += 1) {
      try {
        if (!Reflect.apply(HAS_OWN, incoming, [i])) continue;
        const entry = incoming[i];
        if (!Array.isArray(entry)) continue;
        const entryLen = entry.length;
        if (
          typeof entryLen !== 'number' ||
          !Number.isSafeInteger(entryLen) ||
          Object.is(entryLen, -0) ||
          entryLen < 2
        ) {
          continue;
        }
        pairs.push([entry[0], entry[1]]);
      } catch {
        throw new TypeError('Invalid HTTP headers.');
      }
    }
    return pairs;
  }
  const iter = getHeadersEntriesIterator(incoming);
  if (iter !== null) {
    return iter;
  }
  if (!isPlainRecord(incoming)) {
    return [];
  }
  try {
    return Object.entries(incoming);
  } catch {
    return [];
  }
}

function validateHeaderPart(value, label) {
  let text;
  try {
    text = typeof value === 'string' ? value : String(value);
  } catch {
    throw new TypeError(`Invalid HTTP header ${label}.`);
  }
  if (/[\r\n\0]/.test(text)) {
    throw new TypeError(
      `HTTP header ${label} must not contain CR, LF, or NUL.`
    );
  }
  return text;
}

function mergeHeaders(defaults, incoming) {
  const byLower = new Map();
  for (const [key, value] of Object.entries(defaults)) {
    byLower.set(key.toLowerCase(), [key, value]);
  }
  for (const [rawKey, value] of headerEntries(incoming)) {
    if (value === undefined) continue;
    const key = validateHeaderPart(rawKey, 'name');
    if (
      !key ||
      !HEADER_NAME_PATTERN.test(key) ||
      key.toLowerCase() === '__proto__'
    ) {
      throw new TypeError('Invalid HTTP header name.');
    }
    const normalizedValue = validateHeaderPart(value, 'value');
    byLower.set(key.toLowerCase(), [key, normalizedValue]);
  }
  const merged = Object.create(null);
  for (const [key, value] of byLower.values()) {
    merged[key] = value;
  }
  return Object.assign({}, merged);
}

function ownString(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  try {
    if (Array.isArray(obj)) return undefined;
    if (!Reflect.apply(HAS_OWN, obj, [key])) return undefined;
    const value = obj[key];
    return typeof value === 'string' && value ? value : undefined;
  } catch {
    return undefined;
  }
}

function normalizeOptions(options) {
  if (!isPlainRecord(options)) {
    return {
      fetchImpl: globalThis.fetch,
      headers: {},
    };
  }
  let rawFetch;
  let rawHeaders;
  try {
    rawFetch = Reflect.apply(HAS_OWN, options, ['fetchImpl'])
      ? options.fetchImpl
      : undefined;
    rawHeaders = Reflect.apply(HAS_OWN, options, ['headers'])
      ? options.headers
      : undefined;
  } catch {
    return {
      fetchImpl: globalThis.fetch,
      headers: {},
    };
  }
  return {
    fetchImpl: rawFetch !== undefined ? rawFetch : globalThis.fetch,
    headers: rawHeaders !== undefined ? rawHeaders : {},
  };
}

export async function getJson(url, options = {}) {
  const { fetchImpl, headers } = normalizeOptions(options);
  return requestJson(url, { fetchImpl, headers, method: 'GET' });
}

export async function postJson(url, body, options = {}) {
  const { fetchImpl, headers } = normalizeOptions(options);
  return requestJson(url, { fetchImpl, headers, method: 'POST', body });
}

export async function putBytes(url, bytes, options = {}) {
  const { fetchImpl, headers } = normalizeOptions(options);
  if (typeof fetchImpl !== 'function')
    throw new Error('This Node runtime does not provide fetch.');

  const urlText = safeUrlString(url);
  const mergedHeaders = mergeHeaders(
    { 'content-type': 'application/octet-stream' },
    headers
  );

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'PUT',
      redirect: 'follow',
      headers: mergedHeaders,
      body: bytes,
    });
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not upload artifact to ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  const text = await readResponseText(response, url);
  let parsed;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  let ok;
  let status;
  try {
    ok = Boolean(response.ok);
    status = response.status;
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  if (!ok) {
    const errorObj =
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Object.hasOwn(parsed, 'error')
        ? parsed.error
        : undefined;
    const detail =
      ownString(errorObj, 'message') ||
      ownString(parsed, 'error') ||
      ownString(parsed, 'message') ||
      (text ? text.slice(0, 240) : '');
    throw new RegistryError(
      `Blob upload failed with HTTP ${status}${detail ? `: ${detail}` : '.'}`,
      {
        status,
        url: urlText,
        body: parsed ?? text,
      }
    );
  }

  let rawResponseUrl;
  try {
    rawResponseUrl = response.url;
  } catch {
    rawResponseUrl = '';
  }
  const responseUrl =
    typeof rawResponseUrl === 'string' && rawResponseUrl ? rawResponseUrl : '';
  const publicUrl = ownString(parsed, 'url') || responseUrl || urlText;
  return {
    status,
    url: publicUrl,
    pathname: ownString(parsed, 'pathname'),
    body: parsed,
  };
}

async function requestJson(
  url,
  {
    fetchImpl = globalThis.fetch,
    headers = {},
    method = 'GET',
    body: requestBody,
  } = {}
) {
  if (typeof fetchImpl !== 'function')
    throw new Error('This Node runtime does not provide fetch.');

  const urlText = safeUrlString(url);
  const mergedHeaders = mergeHeaders(
    {
      accept: 'application/json',
      ...(requestBody !== undefined
        ? { 'content-type': 'application/json' }
        : {}),
    },
    headers
  );
  let serializedBody;
  if (requestBody !== undefined) {
    serializedBody = JSON.stringify(requestBody);
    if (typeof serializedBody !== 'string') {
      throw new TypeError('Request body is not JSON-serializable.');
    }
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method,
      redirect: 'follow',
      headers: mergedHeaders,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
    });
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not reach registry at ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  const text = await readResponseText(response, url);
  let ok;
  let status;
  try {
    ok = Boolean(response.ok);
    status = response.status;
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  let body;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (!ok) {
        throw new RegistryError(
          `Registry returned HTTP ${status} with a non-JSON response.`,
          {
            status,
            url: urlText,
            body: text.slice(0, 240),
          }
        );
      }
      throw new RegistryError('Registry returned invalid JSON.', {
        status,
        code: 'invalid_response',
        url: urlText,
        body: text.slice(0, 240),
      });
    }
  }

  if (!ok) {
    const code = ownString(body, 'code');
    throw new RegistryError(
      registryErrorMessage({
        status,
        code,
        body,
        url: urlText,
      }),
      {
        status,
        code,
        url: urlText,
        body,
      }
    );
  }

  return body;
}

async function readResponseText(response, url) {
  const urlText = safeUrlString(url);
  let textFn;
  let hasOwnText = false;
  let declared;
  let responseBody;
  try {
    if (!response || typeof response !== 'object') {
      throw new TypeError('Invalid response object.');
    }
    textFn = response.text;
    if (typeof textFn !== 'function') {
      throw new TypeError('Response does not provide text().');
    }
    hasOwnText = Reflect.apply(HAS_OWN, response, ['text']);
    const responseHeaders = response.headers;
    const getHeader =
      responseHeaders && typeof responseHeaders.get === 'function'
        ? responseHeaders.get
        : undefined;
    declared = getHeader
      ? getHeader.call(responseHeaders, 'content-length')
      : undefined;
    responseBody = response.body;
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  if (typeof declared === 'string' && /^\d+$/.test(declared.trim())) {
    if (Number(declared.trim()) > MAX_RESPONSE_BYTES) {
      try {
        await responseBody?.cancel?.();
      } catch {}
      throw new RegistryNetworkError(
        `Registry response from ${formatUrlLabel(urlText)} exceeds maximum size.`,
        { url: urlText }
      );
    }
  }

  let getReaderFn;
  try {
    getReaderFn =
      responseBody &&
      typeof responseBody.getReader === 'function' &&
      !hasOwnText
        ? responseBody.getReader
        : undefined;
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }

  if (getReaderFn) {
    let reader;
    try {
      reader = getReaderFn.call(responseBody);
    } catch (error) {
      throw new RegistryNetworkError(
        `Could not read registry response from ${formatUrlLabel(urlText)}.`,
        { url: urlText, cause: error }
      );
    }
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value === undefined || value === null) continue;
        let chunk;
        if (typeof value === 'string') {
          chunk = Buffer.from(value, 'utf8');
        } else if (value instanceof Uint8Array) {
          chunk = Buffer.from(value);
        } else {
          throw new TypeError(
            'Response stream chunk must be a Uint8Array or string.'
          );
        }
        total += chunk.byteLength;
        if (total > MAX_RESPONSE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new RegistryNetworkError(
            `Registry response from ${formatUrlLabel(urlText)} exceeds maximum size.`,
            { url: urlText }
          );
        }
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, total).toString('utf8');
    } catch (error) {
      if (error instanceof RegistryNetworkError) throw error;
      throw new RegistryNetworkError(
        `Could not read registry response from ${formatUrlLabel(urlText)}.`,
        { url: urlText, cause: error }
      );
    } finally {
      try {
        reader.releaseLock?.();
      } catch {}
    }
  }
  try {
    const text = await textFn.call(response);
    if (typeof text !== 'string') {
      throw new TypeError('Response text is not a string.');
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw new RegistryNetworkError(
        `Registry response from ${formatUrlLabel(urlText)} exceeds maximum size.`,
        { url: urlText }
      );
    }
    return text;
  } catch (error) {
    if (error instanceof RegistryNetworkError) throw error;
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(urlText)}.`,
      { url: urlText, cause: error }
    );
  }
}
