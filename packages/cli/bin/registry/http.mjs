import {
  RegistryError,
  RegistryNetworkError,
  registryErrorMessage,
} from './errors.mjs';
import { assertSafeRedirectTarget } from './url-safety.mjs';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function readRedirectLocation(response) {
  return (
    response.headers?.get?.('location') ??
    response.headers?.get?.('Location') ??
    response.headers?.location
  );
}

function cancelResponseBody(response) {
  try {
    void Promise.resolve(response.body?.cancel?.()).catch(() => {});
  } catch {}
}

function formatUrlLabel(url) {
  try {
    return new URL(url).origin;
  } catch {
    return String(url);
  }
}

function headerEntries(incoming) {
  if (!incoming || typeof incoming !== 'object') return [];
  if (Array.isArray(incoming)) {
    return incoming.filter(
      (entry) => Array.isArray(entry) && entry.length >= 2
    );
  }
  if (typeof incoming.entries === 'function') {
    return incoming.entries();
  }
  return Object.entries(incoming);
}

function mergeHeaders(defaults, incoming) {
  const byLower = new Map();
  for (const [key, value] of Object.entries(defaults)) {
    byLower.set(key.toLowerCase(), [key, value]);
  }
  for (const [rawKey, value] of headerEntries(incoming)) {
    if (value === undefined) continue;
    const key = String(rawKey);
    byLower.set(key.toLowerCase(), [key, value]);
  }
  return Object.fromEntries(byLower.values());
}

function ownString(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  if (!Object.hasOwn(obj, key)) return undefined;
  return typeof obj[key] === 'string' && obj[key] ? obj[key] : undefined;
}

function normalizeOptions(options) {
  const opts = options && typeof options === 'object' ? options : {};
  return {
    fetchImpl:
      Object.hasOwn(opts, 'fetchImpl') && opts.fetchImpl !== undefined
        ? opts.fetchImpl
        : globalThis.fetch,
    headers:
      Object.hasOwn(opts, 'headers') && opts.headers !== undefined
        ? opts.headers
        : {},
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

  let response;
  let currentUrl = url;
  let method = 'PUT';
  let body = bytes;
  const maxRedirects = 5;
  try {
    for (let redirects = 0; ; redirects += 1) {
      response = await fetchImpl(currentUrl, {
        method,
        redirect: 'manual',
        headers: mergeHeaders(
          body !== undefined
            ? { 'content-type': 'application/octet-stream' }
            : {},
          headers
        ),
        ...(body !== undefined ? { body } : {}),
      });
      if (!REDIRECT_STATUSES.has(response.status)) break;
      cancelResponseBody(response);
      if (redirects >= maxRedirects) {
        throw new Error('Too many redirects during upload.');
      }
      const location = readRedirectLocation(response);
      if (!location || typeof location !== 'string') {
        throw new Error('Upload redirect missing Location header.');
      }
      const next = assertSafeRedirectTarget(currentUrl, location, {
        initialUrl: url,
      });
      if (response.status === 303) {
        method = 'GET';
        body = undefined;
      }
      currentUrl = next;
    }
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not upload artifact to ${formatUrlLabel(url)}.`,
      { url: String(url), cause: error }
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
        url: String(url),
        body: parsed ?? text,
      }
    );
  }

  const publicUrl = ownString(parsed, 'url') || response.url || String(url);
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

  let response;
  let currentUrl = url;
  let currentMethod = method;
  let currentBody =
    requestBody !== undefined ? JSON.stringify(requestBody) : undefined;
  const maxRedirects = 5;
  try {
    for (let redirects = 0; ; redirects += 1) {
      response = await fetchImpl(currentUrl, {
        method: currentMethod,
        redirect: 'manual',
        headers: mergeHeaders(
          {
            accept: 'application/json',
            ...(currentBody !== undefined
              ? { 'content-type': 'application/json' }
              : {}),
          },
          headers
        ),
        ...(currentBody !== undefined ? { body: currentBody } : {}),
      });
      if (!REDIRECT_STATUSES.has(response.status)) break;
      cancelResponseBody(response);
      if (redirects >= maxRedirects) {
        throw new Error('Too many redirects while contacting registry.');
      }
      const location = readRedirectLocation(response);
      if (!location || typeof location !== 'string') {
        throw new Error('Registry redirect missing Location header.');
      }
      const next = assertSafeRedirectTarget(currentUrl, location, {
        initialUrl: url,
      });
      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) &&
          currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      currentUrl = next;
    }
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not reach registry at ${formatUrlLabel(url)}.`,
      { url: String(url), cause: error }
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
            url: String(url),
            body: text.slice(0, 240),
          }
        );
      }
      throw new RegistryError('Registry returned invalid JSON.', {
        status: response.status,
        code: 'invalid_response',
        url: String(url),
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
        url: String(url),
      }),
      {
        status: response.status,
        code,
        url: String(url),
        body,
      }
    );
  }

  return body;
}

async function readResponseText(response, url) {
  try {
    return await response.text();
  } catch (error) {
    throw new RegistryNetworkError(
      `Could not read registry response from ${formatUrlLabel(url)}.`,
      { url: String(url), cause: error }
    );
  }
}
