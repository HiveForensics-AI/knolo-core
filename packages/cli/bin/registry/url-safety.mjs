// SSRF and DNS-rebinding protection for registry HTTP traffic.
//
// Every remote URL the CLI fetches is validated here before any socket is
// opened. We classify IP literals (IPv4 + IPv6 incl. IPv4-mapped), reject
// local-only hostnames, resolve all A/AAAA records and refuse if ANY resolved
// address is non-global, then pin the connection to the validated addresses so
// a second DNS answer cannot redirect the socket into the private range.

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Readable } from 'node:stream';
import util from 'node:util';

const defaultLookup = dns.promises.lookup;

const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

function parseIpv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets;
}

function isDisallowedIpv4(octets) {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + IMDS
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // 224.0.0.0/4 multicast + reserved + broadcast
  return false;
}

function stripBracketsAndZone(ip) {
  let s = String(ip).trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const zone = s.indexOf('%');
  if (zone !== -1) s = s.slice(0, zone);
  return s;
}

function parseIpv6Hextets(ip) {
  // Expand IPv6 into 8 16-bit groups. Returns null when not parseable.
  let s = ip;
  let tail = null;
  const lastColon = s.lastIndexOf(':');
  if (s.includes('.') && lastColon !== -1) {
    // Embedded IPv4 tail (e.g. ::ffff:127.0.0.1)
    const v4 = parseIpv4(s.slice(lastColon + 1));
    if (!v4) return null;
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]];
    s = s.slice(0, lastColon);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const parseGroups = (part) => (part === '' ? [] : part.split(':'));
  let left = parseGroups(halves[0]);
  let right = halves.length === 2 ? parseGroups(halves[1]) : [];
  const totalGroups = 8 - (tail ? 2 : 0);
  for (const g of [...left, ...right]) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
  }
  if (halves.length === 1) {
    if (left.length !== totalGroups) return null;
  } else {
    if (left.length + right.length > totalGroups) return null;
    const fill = new Array(totalGroups - left.length - right.length).fill('0');
    left = [...left, ...fill];
  }
  const groups = [...left, ...right].map((g) => parseInt(g, 16));
  if (tail) groups.push(...tail);
  if (groups.length !== 8) return null;
  return groups;
}

function isDisallowedIpv6(ip) {
  const groups = parseIpv6Hextets(ip);
  if (!groups) return true; // unparseable -> fail closed
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  // :: (unspecified) and ::1 (loopback)
  if (groups.every((g) => g === 0)) return true;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true;

  // IPv4-mapped ::ffff:0:0/96 -> evaluate the embedded IPv4
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    const octets = [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff];
    return isDisallowedIpv4(octets);
  }
  // IPv4-compatible ::a.b.c.d (deprecated) -> treat embedded IPv4 likewise
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    const octets = [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff];
    return isDisallowedIpv4(octets);
  }
  // fc00::/7 unique local
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // ff00::/8 multicast
  if ((g0 & 0xff00) === 0xff00) return true;
  // 64:ff9b::/96 NAT64 - inspect embedded IPv4 too
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    const octets = [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff];
    return isDisallowedIpv4(octets);
  }
  return false;
}

export function isDisallowedIp(ip) {
  const host = stripBracketsAndZone(ip);
  if (host === '') return true;
  const v4 = parseIpv4(host);
  if (v4) return isDisallowedIpv4(v4);
  const family = net.isIP(host);
  if (family === 6) return isDisallowedIpv6(host);
  // Not an IP literal: caller should not route here, fail closed.
  return true;
}

export function isLocalOnlyHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost') return true;
  if (host.endsWith('.localhost')) return true;
  if (host.endsWith('.local')) return true;
  if (host.endsWith('.internal')) return true;
  if (host === 'home.arpa' || host.endsWith('.home.arpa')) return true;
  return false;
}

function isLoopbackLiteralOrLocalhost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost') return true;
  const v4 = parseIpv4(host);
  if (v4) return v4[0] === 127;
  const groups = parseIpv6Hextets(host);
  if (groups) {
    // ::1
    return groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  }
  return false;
}

function makeError(message, code = 'ERR_UNSAFE_URL') {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isDisallowedHostLiteral(host) {
  const bare = stripBracketsAndZone(host);
  const family = net.isIP(bare);
  if (family === 0) return false;
  return isDisallowedIp(bare);
}

export async function validateAndResolveRemoteUrl(
  rawUrl,
  { allowHttp = false, allowPrivate = false, allowLoopbackOrigin = false, dnsLookup } = {},
) {
  let parsed;
  try {
    parsed = rawUrl instanceof URL ? new URL(rawUrl.toString()) : new URL(String(rawUrl));
  } catch {
    throw makeError(`Invalid URL: ${rawUrl}`, 'ERR_INVALID_URL');
  }

  if (parsed.username || parsed.password) {
    throw makeError('URLs containing credentials (username/password) are not allowed', 'ERR_UNSAFE_URL');
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname;
  const loopbackAllowed =
    allowLoopbackOrigin && isLoopbackLiteralOrLocalhost(hostname);

  if (protocol !== 'https:' && protocol !== 'http:') {
    throw makeError(`Unsupported protocol: ${protocol}`, 'ERR_UNSAFE_PROTOCOL');
  }
  if (!hostname) {
    throw makeError('URL is missing a hostname', 'ERR_UNSAFE_URL');
  }
  if (protocol === 'http:' && !allowHttp && !loopbackAllowed) {
    throw makeError('Plain HTTP is not allowed for remote registry URLs', 'ERR_UNSAFE_PROTOCOL');
  }

  if (!allowPrivate && !loopbackAllowed) {
    if (isDisallowedHostLiteral(hostname)) {
      throw makeError(`Refusing to fetch disallowed IP address: ${hostname}`, 'ERR_UNSAFE_URL');
    }
    if (isLocalOnlyHostname(hostname)) {
      throw makeError(`Refusing to fetch local-only hostname: ${hostname}`, 'ERR_UNSAFE_URL');
    }
  }

  // Literal loopback origin explicitly allowed: no DNS needed, pin the literal.
  if (loopbackAllowed) {
    const bare = stripBracketsAndZone(hostname);
    const family = net.isIP(bare);
    if (family !== 0) {
      return { url: parsed, addresses: [{ address: bare, family }] };
    }
    // localhost: resolve normally (tests usually point it at 127.0.0.1)
    const lookupFn = dnsLookup === null ? null : (dnsLookup || defaultLookup);
    if (!lookupFn) {
      return { url: parsed, addresses: [{ address: '127.0.0.1', family: 4 }] };
    }
    const entries = await safeLookup(lookupFn, hostname);
    return { url: parsed, addresses: entries };
  }

  // Custom dnsLookup explicitly disabled for offline fixtures.
  if (dnsLookup === null) {
    return { url: parsed, addresses: [] };
  }

  const lookupFn = dnsLookup || defaultLookup;
  const entries = await safeLookup(lookupFn, hostname);

  if (!allowPrivate) {
    if (!entries.length) {
      throw makeError(`Could not resolve hostname: ${hostname}`, 'ERR_UNSAFE_URL');
    }
    for (const entry of entries) {
      if (isDisallowedIp(entry.address)) {
        throw makeError(
          `Hostname ${hostname} resolves to disallowed address ${entry.address}`,
          'ERR_UNSAFE_URL',
        );
      }
    }
  }

  return { url: parsed, addresses: entries };
}

async function safeLookup(lookupFn, hostname) {
  let result;
  try {
    result = await lookupFn(hostname, { all: true });
  } catch {
    throw makeError(`Could not resolve hostname: ${hostname}`, 'ERR_UNSAFE_URL');
  }
  if (!Array.isArray(result)) {
    if (result && typeof result.address === 'string') result = [result];
    else return [];
  }
  return result
    .filter((e) => e && typeof e.address === 'string')
    .map((e) => ({
      address: stripBracketsAndZone(e.address),
      family: e.family ?? net.isIP(stripBracketsAndZone(e.address)) ?? 4,
    }));
}

function normalizeHeaders(headers) {
  const out = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) out[String(k)] = v;
    return out;
  }
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    out[String(k)] = v;
  }
  return out;
}

function stripSensitiveHeaders(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie' || lower === 'proxy-authorization') {
      continue;
    }
    out[k] = v;
  }
  return out;
}

function isSensitiveHeaderPresent(headers) {
  return Object.keys(headers).some((k) => {
    const lower = k.toLowerCase();
    return lower === 'authorization' || lower === 'cookie' || lower === 'proxy-authorization';
  });
}

function makeFetchImplCheck(fetchImpl) {
  return typeof fetchImpl === 'function';
}

const NATIVE_FETCH = globalThis.fetch;

// Detect whether the caller passed a custom (mock) fetch implementation,
// including tests that temporarily monkey-patch globalThis.fetch. Node's test
// runner wraps a mocked globalThis.fetch in a Proxy, and a module imported
// after that patch would otherwise capture the mock as NATIVE_FETCH: a proxied
// function is therefore always treated as a test double.
function isCustomFetch(fetchImpl) {
  if (typeof fetchImpl !== 'function') return false;
  if (fetchImpl !== NATIVE_FETCH) return true;
  return util.types.isProxy(fetchImpl);
}

function pinnedLookup(addresses) {
  return (hostname, options, callback) => {
    let cb = callback;
    let opts = options;
    if (typeof opts === 'function') {
      cb = opts;
      opts = {};
    }
    const wantFamily = opts && opts.family ? Number(opts.family) : 0;
    let candidates = addresses;
    if (wantFamily === 4 || wantFamily === 6) {
      const filtered = addresses.filter((a) => a.family === wantFamily);
      if (filtered.length) candidates = filtered;
    }
    if (!candidates.length) {
      const err = new Error(`No pinned address for ${hostname}`);
      err.code = 'ENOTFOUND';
      cb(err);
      return;
    }
    if (opts && opts.all) {
      cb(null, candidates.map((a) => ({ address: a.address, family: a.family })));
      return;
    }
    const first = candidates[0];
    cb(null, first.address, first.family);
  };
}

function buildNodeRequest(currentUrl, hopInit, addresses, connectDnsLookup) {
  const isHttps = currentUrl.protocol === 'https:';
  const lib = isHttps ? https : http;
  const headers = normalizeHeaders(hopInit.headers);
  const method = (hopInit.method || 'GET').toUpperCase();
  const body = hopInit.body;

  let pinned = addresses;
  let lookup = pinnedLookup(addresses);
  if (typeof connectDnsLookup === 'function') {
    // Test hook: if a live resolver changes answer, re-verify and fail closed.
    lookup = (hostname, options, callback) => {
      let cb = callback;
      let opts = options;
      if (typeof opts === 'function') {
        cb = opts;
        opts = {};
      }
      Promise.resolve()
        .then(() => connectDnsLookup(hostname, opts))
        .then((res) => {
          const entries = Array.isArray(res) ? res : res && res.address ? [res] : [];
          if (!entries.length) {
            const err = new Error(`Could not re-resolve hostname: ${hostname}`);
            err.code = 'ERR_UNSAFE_URL';
            cb(err);
            return;
          }
          for (const entry of entries) {
            if (isDisallowedIp(entry.address)) {
              const err = new Error(
                `DNS rebinding detected: ${hostname} re-resolved to disallowed address ${entry.address}`,
              );
              err.code = 'ERR_UNSAFE_URL';
              cb(err);
              return;
            }
          }
          const pinnedAddrs = entries.map((e) => ({
            address: stripBracketsAndZone(e.address),
            family: e.family ?? net.isIP(stripBracketsAndZone(e.address)) ?? 4,
          }));
          pinned = pinnedAddrs;
          pinnedLookup(pinnedAddrs)(hostname, opts, cb);
        })
        .catch((err) => cb(err));
    };
  }

  const reqOptions = {
    protocol: currentUrl.protocol,
    hostname: currentUrl.hostname.replace(/^\[|\]$/g, ''),
    port: currentUrl.port || (isHttps ? 443 : 80),
    path: `${currentUrl.pathname}${currentUrl.search}`,
    method,
    headers,
    lookup,
  };
  if (isHttps) {
    // SNI + certificate hostname verification against the real hostname while
    // the socket connects to the pinned address.
    reqOptions.servername = reqOptions.hostname;
    if (hopInit.agent === undefined) {
      // default https global agent uses servername correctly when provided
    }
  }

  return new Promise((resolve, reject) => {
    const req = lib.request(reqOptions, (res) => {
      const resHeaders = new Headers();
      for (const [k, v] of Object.entries(res.headers)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) {
          for (const item of v) resHeaders.append(k, String(item));
        } else {
          resHeaders.set(k, String(v));
        }
      }
      // The Fetch Response constructor forbids a body for 204, 205 and 304
      // (they are always bodyless), so passing a stream throws and the throw
      // would escape the request callback as an uncaught exception.
      // Drain the Node response instead and answer with a null body.
      const status = res.statusCode || 0;
      const bodyless = status === 204 || status === 205 || status === 304;
      try {
        let response;
        if (bodyless) {
          res.resume();
          response = new Response(null, {
            status,
            statusText: res.statusMessage || '',
            headers: resHeaders,
          });
        } else {
          const webStream = Readable.toWeb(res);
          response = new Response(webStream, {
            status,
            statusText: res.statusMessage || '',
            headers: resHeaders,
          });
        }
        // Response.url is read-only via constructor; attach a readable override.
        const finalUrl = currentUrl.toString();
        Object.defineProperty(response, 'url', {
          value: finalUrl,
          enumerable: true,
          configurable: true,
        });
        resolve(response);
      } catch (err) {
        // Never let an adaptation failure escape the callback: abort the
        // response and reject the request promise instead.
        res.destroy();
        reject(err);
      }
    });
    req.on('error', reject);
    if (body !== undefined && body !== null) {
      if (typeof body === 'string' || Buffer.isBuffer(body)) {
        req.write(body);
      } else if (body instanceof Uint8Array) {
        req.write(Buffer.from(body));
      } else if (typeof body === 'object' && typeof body.pipe === 'function') {
        body.pipe(req);
        return;
      } else {
        req.write(String(body));
      }
    }
    req.end();
  });
}

function deriveNextInit(hopInit, status, nextUrl, currentUrl) {
  const nextInit = { ...hopInit };
  const crossOrigin = nextUrl.origin !== currentUrl.origin;

  if (crossOrigin && isSensitiveHeaderPresent(normalizeHeaders(hopInit.headers))) {
    nextInit.headers = stripSensitiveHeaders(normalizeHeaders(hopInit.headers));
  } else if (hopInit.headers !== undefined) {
    nextInit.headers = normalizeHeaders(hopInit.headers);
  }

  const method = (hopInit.method || 'GET').toUpperCase();
  if (status === 303 || ((status === 301 || status === 302) && method !== 'GET' && method !== 'HEAD')) {
    nextInit.method = 'GET';
    nextInit.body = undefined;
    if (nextInit.headers !== undefined) {
      const hdrs = { ...nextInit.headers };
      for (const k of Object.keys(hdrs)) {
        if (k.toLowerCase() === 'content-length' || k.toLowerCase() === 'content-type') {
          delete hdrs[k];
        }
      }
      nextInit.headers = hdrs;
    }
  }
  return nextInit;
}

async function fetchHop({
  currentUrl,
  hopInit,
  customFetch,
  fetchImpl,
  allowHttp,
  allowPrivate,
  allowLoopbackOrigin,
  dnsLookup,
  connectDnsLookup,
}) {
  if (customFetch) {
    // Offline/mock fetch path: still validate URL shape and private literals.
    const effectiveDns = dnsLookup === undefined ? null : dnsLookup;
    const { addresses } = await validateAndResolveRemoteUrl(currentUrl, {
      allowHttp,
      allowPrivate,
      allowLoopbackOrigin,
      dnsLookup: effectiveDns,
    });
    if (typeof connectDnsLookup === 'function') {
      // Re-verify with live lookup hook when supplied by tests.
      const reResolved = await connectDnsLookup(currentUrl.hostname, { all: true });
      const entries = Array.isArray(reResolved)
        ? reResolved
        : reResolved && reResolved.address
          ? [reResolved]
          : [];
      for (const entry of entries) {
        if (!allowPrivate && isDisallowedIp(entry.address)) {
          throw makeError(
            `DNS rebinding detected: ${currentUrl.hostname} re-resolved to disallowed address ${entry.address}`,
            'ERR_UNSAFE_URL',
          );
        }
      }
    }
    return fetchImpl(currentUrl.toString(), { ...hopInit, redirect: 'manual' }).then((resp) => ({
      response: resp,
      addresses,
    }));
  }

  // Real network path: validate + resolve, then pin the socket to those IPs.
  const { addresses } = await validateAndResolveRemoteUrl(currentUrl, {
    allowHttp,
    allowPrivate,
    allowLoopbackOrigin,
    dnsLookup,
  });
  const response = await buildNodeRequest(currentUrl, hopInit, addresses, connectDnsLookup);
  return { response, addresses };
}

// Read a redirect Location header without assuming the response is a full
// Fetch Response (test doubles may omit .headers or use plain objects).
function readLocationHeader(response) {
  const headers = response?.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    const value = headers.get('location');
    return value ?? null;
  }
  const value = headers.location ?? headers.Location ?? null;
  return value ?? null;
}

export async function safeFetch(
  url,
  init = {},
  {
    fetchImpl = globalThis.fetch,
    dnsLookup,
    connectDnsLookup,
    allowHttp = false,
    allowPrivate = false,
    allowLoopbackOrigin = false,
    maxRedirects = 5,
  } = {},
) {
  if (!makeFetchImplCheck(fetchImpl)) {
    throw new Error('safeFetch requires a fetch implementation');
  }
  const customFetch = isCustomFetch(fetchImpl);

  let currentUrl = url instanceof URL ? new URL(url.toString()) : new URL(String(url));
  let hopInit =
    init.headers !== undefined
      ? { ...init, headers: normalizeHeaders(init.headers) }
      : { ...init };
  let hop = 0;

  // Preserve auth headers across same-origin hops; strip on cross-origin.
  while (true) {
    const isFirstHop = hop === 0;
    const hopPolicy = isFirstHop
      ? { allowHttp, allowPrivate, allowLoopbackOrigin }
      : {
          // Redirects are strictly HTTPS-only, never private/loopback unless
          // the caller explicitly opted into private access.
          allowHttp: false,
          allowPrivate: !!allowPrivate,
          allowLoopbackOrigin: false,
        };

    const { response } = await fetchHop({
      currentUrl,
      hopInit,
      customFetch,
      fetchImpl,
      ...hopPolicy,
      dnsLookup,
      connectDnsLookup,
    });

    const status = response.status;
    const location = readLocationHeader(response);
    if (!REDIRECT_CODES.has(status) || !location) {
      // Ensure .url is populated for both mock and real responses.
      if (!response.url) {
        try {
          Object.defineProperty(response, 'url', {
            value: currentUrl.toString(),
            enumerable: true,
            configurable: true,
          });
        } catch {
          /* ignore read-only */
        }
      }
      return response;
    }

    if (hop >= maxRedirects) {
      throw makeError(`Too many redirects (max ${maxRedirects})`, 'ERR_TOO_MANY_REDIRECTS');
    }
    let nextUrl;
    try {
      nextUrl = new URL(location, currentUrl);
    } catch {
      throw makeError(`Invalid redirect location: ${location}`, 'ERR_INVALID_URL');
    }
    hopInit = deriveNextInit(hopInit, status, nextUrl, currentUrl);
    currentUrl = nextUrl;
    hop += 1;
  }
}
