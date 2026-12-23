import {
  RegistryError,
  RegistryNetworkError,
  registryErrorMessage,
} from './errors.mjs';

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function hasExoticBrand(value) {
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
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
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
  if (url instanceof URL) return url.href;
  try {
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

function isHeadersLike(value) {
  if (typeof Headers === 'function' && value instanceof Headers) return true;
  return (
    typeof value.entries === 'function' &&
    typeof value.get === 'function' &&
    typeof value.append === 'function' &&
    !(value instanceof Map)
  );
}

function headerEntries(incoming) {
  if (!incoming || typeof incoming !== 'object') return [];
  if (Array.isArray(incoming)) {
    return incoming.filter(
      (entry) => Array.isArray(entry) && entry.length >= 2
    );
  }
  if (isHeadersLike(incoming)) {
    return incoming.entries();
  }
  if (
    incoming instanceof Set ||
    incoming instanceof Map ||
    ArrayBuffer.isView(incoming)
  ) {
    return [];
  }
  return Object.entries(incoming);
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
    if (!Object.hasOwn(obj, key)) return undefined;
    const value = obj[key];
    return typeof value === 'string' && value ? value : undefined;
  } catch {
    return undefined;
  }
}

function normalizeOptions(options) {
  const opts = isPlainRecord(options) ? options : Object.create(null);
  const rawFetch = Object.hasOwn(opts, 'fetchImpl') ? opts.fetchImpl : undefined;
  const rawHeaders = Object.hasOwn(opts, 'headers') ? opts.headers : undefined;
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
      `Could not upload artifact to ${formatUrlLabel(url)}.`,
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

  if (!response.ok) {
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
      `Blob upload failed with HTTP ${response.status}${detail ? `: ${detail}` : '.'}`,
      {
        status: response.status,
        url: urlText,
        body: parsed ?? text,
      }
    );
  }

  const rawResponseUrl = response.url;
  const responseUrl =
    typeof rawResponseUrl === 'string' && rawResponseUrl ? rawResponseUrl : '';
  const publicUrl = ownString(parsed, 'url') || responseUrl || urlText;
  return {
    status: response.status,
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
      `Could not reach registry at ${formatUrlLabel(url)}.`,
      { url: urlText, cause: error }
    );
  }

  const text = await readResponseText(response, url);
  let body;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new RegistryError(
          `Registry returned HTTP ${response.status} with a non-JSON response.`,
          {
            status: response.status,
            url: urlText,
            body: text.slice(0, 240),
          }
        );
      }
      throw new RegistryError('Registry returned invalid JSON.', {
        status: response.status,
        code: 'invalid_response',
        url: urlText,
        body: text.slice(0, 240),
      });
    }
  }

  if (!response.ok) {
    const code = ownString(body, 'code');
    throw new RegistryError(
      registryErrorMessage({
        status: response.status,
        code,
        body,
        url: urlText,
      }),
      {
        status: response.status,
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
  if (!response || typeof response.text !== 'function') {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(url)}.`,
      { url: urlText }
    );
  }
  const declared = response.headers?.get?.('content-length');
  if (typeof declared === 'string' && /^\d+$/.test(declared.trim())) {
    if (Number(declared.trim()) > MAX_RESPONSE_BYTES) {
      try {
        await response.body?.cancel?.();
      } catch {}
      throw new RegistryNetworkError(
        `Registry response from ${formatUrlLabel(url)} exceeds maximum size.`,
        { url: urlText }
      );
    }
  }
  if (
    response.body &&
    typeof response.body.getReader === 'function' &&
    !Object.hasOwn(response, 'text')
  ) {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        total += chunk.byteLength;
        if (total > MAX_RESPONSE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new RegistryNetworkError(
            `Registry response from ${formatUrlLabel(url)} exceeds maximum size.`,
            { url: urlText }
          );
        }
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, total).toString('utf8');
    } catch (error) {
      if (error instanceof RegistryNetworkError) throw error;
      throw new RegistryNetworkError(
        `Could not read registry response from ${formatUrlLabel(url)}.`,
        { url: urlText, cause: error }
      );
    } finally {
      try {
        reader.releaseLock?.();
      } catch {}
    }
  }
  try {
    const text = await response.text();
    if (typeof text !== 'string') {
      throw new TypeError('Response text is not a string.');
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw new RegistryNetworkError(
        `Registry response from ${formatUrlLabel(url)} exceeds maximum size.`,
        { url: urlText }
      );
    }
    return text;
  } catch (error) {
    if (error instanceof RegistryNetworkError) throw error;
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(url)}.`,
      { url: urlText, cause: error }
    );
  }
}
