import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';

const MAX_REDIRECTS = 10;
const BODYLESS_STATUS = new Set([204, 205, 304]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);
const STRIP_ON_CROSS_ORIGIN = new Set([
  'authorization',
  'cookie',
  'cookie2',
  'proxy-authorization',
]);

function isPlatformFetch(fetchImpl) {
  try {
    return Function.prototype.toString
      .call(fetchImpl)
      .includes('internal/deps/undici');
  } catch {
    return false;
  }
}

export function resolveRegistryFetch(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl === 'function' && !isPlatformFetch(fetchImpl)) {
    return fetchImpl;
  }
  return safeRegistryFetch;
}

export function hostnameOf(url) {
  return String(url.hostname || '')
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
}

export function isConfiguredPrivateHost(hostname) {
  const host = String(hostname || '')
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  const version = isIP(host);
  if (version === 4) return !isGlobalIpv4(host);
  if (version === 6) return !isGlobalIpv6(host);
  return false;
}

export function isGlobalAddress(address) {
  const host = String(address || '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
  const version = isIP(host);
  if (version === 4) return isGlobalIpv4(host);
  if (version === 6) return isGlobalIpv6(host);
  return false;
}

export async function safeRegistryFetch(url, init = {}, options = {}) {
  const lookup = options.lookup ?? defaultLookup;
  let current = parseHttpUrl(url);
  const allowPrivate = isConfiguredPrivateHost(hostnameOf(current));
  let method = String(init.method || 'GET').toUpperCase();
  let headers = normalizeHeaderMap(init.headers);
  let body = init.body;
  let redirects = 0;

  while (true) {
    const pinned = await resolvePinnedAddress(current, {
      allowPrivate,
      lookup,
    });
    const response = await requestPinned(current, pinned, {
      method,
      headers,
      body,
    });
    if (!REDIRECT_STATUS.has(response.status)) return response;

    const location = response.headers.get('location');
    await discardBody(response);
    if (!location) return response;
    redirects += 1;
    if (redirects > MAX_REDIRECTS) {
      throw new Error('Registry redirect limit exceeded.');
    }
    const next = parseHttpUrl(new URL(location, current));
    if (next.origin !== current.origin) {
      headers = stripCrossOriginHeaders(headers);
    }
    if (
      response.status === 303 ||
      ((response.status === 301 || response.status === 302) &&
        method !== 'GET' &&
        method !== 'HEAD')
    ) {
      method = 'GET';
      body = undefined;
      headers.delete('content-type');
      headers.delete('content-length');
    }
    current = next;
  }
}

export async function resolvePinnedAddress(url, { allowPrivate, lookup }) {
  const host = hostnameOf(url);
  if (!host) throw new Error('Registry URL is missing a hostname.');
  const records = await lookup(host);
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`Could not resolve registry host ${host}.`);
  }
  for (const record of records) {
    const address = record && record.address ? record.address : record;
    if (typeof address !== 'string' || !isIP(address.replace(/^\[|\]$/g, ''))) {
      throw new Error(`Registry host ${host} resolved to an invalid address.`);
    }
    const bare = address.replace(/^\[|\]$/g, '');
    if (!allowPrivate && !isGlobalAddress(bare)) {
      throw new Error(
        `Registry host ${host} resolved to non-global address ${bare}.`
      );
    }
    if (
      allowPrivate &&
      !isGlobalAddress(bare) &&
      !isAllowedPrivateAddress(bare)
    ) {
      throw new Error(
        `Registry host ${host} resolved to disallowed address ${bare}.`
      );
    }
  }
  const first = records[0];
  const address = (first && first.address ? first.address : first).replace(
    /^\[|\]$/g,
    ''
  );
  return { address, family: isIP(address) };
}

async function defaultLookup(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '');
  const version = isIP(host);
  if (version) return [{ address: host, family: version }];
  return dns.lookup(host, { all: true, verbatim: true });
}

function requestPinned(url, pinned, { method, headers, body }) {
  const transport = url.protocol === 'https:' ? https : http;
  const headerObject = Object.fromEntries(headers.entries());
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    let request;
    try {
      request = transport.request(
        {
          protocol: url.protocol,
          hostname: hostnameOf(url),
          servername: url.protocol === 'https:' ? hostnameOf(url) : undefined,
          port,
          path: `${url.pathname}${url.search}`,
          method,
          headers: headerObject,
          lookup: pinnedLookup(pinned.address, pinned.family),
        },
        (incoming) => {
          try {
            resolve(toFetchResponse(incoming, url, method));
            settled = true;
          } catch (error) {
            incoming.resume();
            fail(error);
          }
        }
      );
    } catch (error) {
      fail(error);
      return;
    }
    request.on('error', fail);
    writeRequestBody(request, body).then(() => request.end(), fail);
  });
}

function toFetchResponse(incoming, url, method) {
  const status = incoming.statusCode || 0;
  const headers = new Headers();
  for (const [key, value] of Object.entries(incoming.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  const bodyless = BODYLESS_STATUS.has(status) || method === 'HEAD';
  if (bodyless) incoming.resume();
  const response = new Response(bodyless ? null : Readable.toWeb(incoming), {
    status,
    statusText: incoming.statusMessage || '',
    headers,
  });
  Object.defineProperty(response, 'url', { value: url.href });
  return response;
}

function pinnedLookup(address, family) {
  return function lookup(_hostname, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (options && options.all) {
      callback(null, [{ address, family }]);
      return;
    }
    callback(null, address, family);
  };
}

async function writeRequestBody(request, body) {
  if (body === undefined || body === null) return;
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    request.write(body);
    return;
  }
  if (body instanceof Uint8Array) {
    request.write(Buffer.from(body));
    return;
  }
  if (body instanceof ArrayBuffer) {
    request.write(Buffer.from(body));
    return;
  }
  if (typeof body.arrayBuffer === 'function') {
    request.write(Buffer.from(await body.arrayBuffer()));
    return;
  }
  throw new TypeError('Registry request body type is not supported.');
}

function parseHttpUrl(value) {
  const url = value instanceof URL ? value : new URL(String(value));
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Registry URL must use http or https.');
  }
  if (url.username || url.password) {
    throw new Error('Registry URL must not include credentials.');
  }
  return url;
}

function normalizeHeaderMap(incoming) {
  const headers = new Headers();
  if (!incoming) return headers;
  const source =
    incoming instanceof Headers ? incoming.entries() : Object.entries(incoming);
  for (const [key, value] of source) {
    if (value === undefined) continue;
    headers.set(key, String(value));
  }
  return headers;
}

function stripCrossOriginHeaders(headers) {
  const next = new Headers(headers);
  for (const key of [...next.keys()]) {
    if (STRIP_ON_CROSS_ORIGIN.has(key.toLowerCase())) next.delete(key);
  }
  return next;
}

async function discardBody(response) {
  try {
    await response.arrayBuffer();
  } catch {
    // Redirect bodies are unused.
  }
}

function isAllowedPrivateAddress(address) {
  return isConfiguredPrivateHost(address);
}

function isGlobalIpv4(value) {
  const octets = value.split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return false;
  }
  const [first, second, third] = octets;
  if (first === 0 || first === 10 || first === 127) return false;
  if (first === 100 && second >= 64 && second <= 127) return false;
  if (first === 169 && second === 254) return false;
  if (first === 172 && second >= 16 && second <= 31) return false;
  if (first === 192 && second === 168) return false;
  if (first === 192 && second === 0 && (third === 0 || third === 2))
    return false;
  if (first === 198 && (second === 18 || second === 19)) return false;
  if (first === 198 && second === 51 && third === 100) return false;
  if (first === 203 && second === 0 && third === 113) return false;
  if (first >= 224) return false;
  return true;
}

function isGlobalIpv6(value) {
  const words = parseIpv6Words(value);
  if (!words) return false;
  const first = words[0];
  if (words.every((word) => word === 0)) return false;
  if (words.slice(0, 7).every((word) => word === 0) && words[7] === 1) {
    return false;
  }
  if ((first & 0xfe00) === 0xfc00) return false;
  if ((first & 0xffc0) === 0xfe80) return false;
  if ((first & 0xff00) === 0xff00) return false;
  if (first === 0x2001 && words[1] === 0x0db8) return false;
  const mapped =
    words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff;
  if (mapped) {
    const ipv4 = `${words[6] >> 8}.${words[6] & 0xff}.${words[7] >> 8}.${words[7] & 0xff}`;
    return isGlobalIpv4(ipv4);
  }
  return true;
}

function parseIpv6Words(value) {
  const sections = value.toLowerCase().split('::');
  if (sections.length > 2) return undefined;
  const left = parseIpv6Section(sections[0]);
  const right = sections.length === 2 ? parseIpv6Section(sections[1]) : [];
  if (!left || !right) return undefined;
  const zeroCount = sections.length === 2 ? 8 - left.length - right.length : 0;
  if (
    zeroCount < (sections.length === 2 ? 1 : 0) ||
    left.length + right.length + zeroCount !== 8
  ) {
    return undefined;
  }
  return [...left, ...Array(zeroCount).fill(0), ...right];
}

function parseIpv6Section(section) {
  if (!section) return [];
  const parts = section.split(':');
  const words = [];
  for (const part of parts) {
    if (part.includes('.')) {
      const octets = part.split('.').map(Number);
      if (
        octets.length !== 4 ||
        octets.some(
          (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255
        )
      ) {
        return undefined;
      }
      words.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/u.test(part)) return undefined;
    words.push(Number.parseInt(part, 16));
  }
  return words;
}
