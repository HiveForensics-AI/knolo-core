import { isIP } from 'node:net';

export const MAX_BLOB_REDIRECTS = 5;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const LOCAL_ONLY_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'broadcasthost',
  'local',
  'internal',
]);

export function isLocalOnlyHostname(hostname) {
  const normalized = String(hostname ?? '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!normalized) return true;
  return (
    LOCAL_ONLY_HOSTNAMES.has(normalized) ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.home.arpa')
  );
}

export function isPrivateOrLocalIp(hostname) {
  const normalized = String(hostname ?? '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
  if (!normalized) return true;
  if (normalized.includes('%')) return true;
  const version = isIP(normalized);
  if (version === 4) return isPrivateIpv4(normalized);
  if (version !== 6) return false;

  const words = parseIpv6Words(normalized);
  if (!words) return true;
  const [first, second, third] = words;

  // ::/96 covers :: (unspecified), ::1 (loopback), and deprecated IPv4-compatible ::w.x.y.z.
  if (words.slice(0, 6).every((word) => word === 0)) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6).
  if (words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff) {
    return isPrivateIpv4(ipv4FromWords(words[6], words[7]));
  }

  // ::ffff:0:0:0/96 (IPv4-translated IPv6, RFC 2765) is non-global and blocked fail-closed.
  if (
    words.slice(0, 4).every((word) => word === 0) &&
    words[4] === 0xffff &&
    words[5] === 0
  ) {
    return true;
  }

  // 64:ff9b::/96 (NAT64 well-known prefix, RFC 6052) and
  // 64:ff9b:1::/48 (NAT64 local-use prefix, RFC 8215) are non-global transition prefixes;
  // block unconditionally regardless of the embedded IPv4 address.
  if (
    first === 0x0064 &&
    second === 0xff9b &&
    (third === 0x0001 || words.slice(2, 6).every((word) => word === 0))
  ) {
    return true;
  }

  // 100::/64 (Discard-Only, RFC 6666).
  if (first === 0x0100 && words.slice(1, 4).every((word) => word === 0)) {
    return true;
  }

  // 2001::/32 (Teredo, RFC 4380) and 2001:db8::/32 (Documentation, RFC 3849).
  if (first === 0x2001 && (second === 0x0000 || second === 0x0db8)) {
    return true;
  }

  // 2002::/16 (6to4, RFC 3056) is blocked fail-closed regardless of the embedded IPv4 address.
  if (first === 0x2002) {
    return true;
  }

  const uniqueLocal = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const siteLocal = (first & 0xffc0) === 0xfec0;
  const multicast = (first & 0xff00) === 0xff00;
  return uniqueLocal || linkLocal || siteLocal || multicast;
}

export function isDisallowedRemoteHost(hostname) {
  return isPrivateOrLocalIp(hostname) || isLocalOnlyHostname(hostname);
}

export function isRedirectResponse(response) {
  return (
    response?.type === 'opaqueredirect' ||
    REDIRECT_STATUSES.has(response?.status)
  );
}

export function readLocationHeader(response) {
  const value =
    response?.headers?.get?.('location') ??
    response?.headers?.location ??
    response?.headers?.Location;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function cancelResponseBody(response) {
  try {
    // A custom body may never settle cancellation; still report the failure.
    void Promise.resolve(response?.body?.cancel?.()).catch(() => {});
  } catch {
    // Preserve the original validation or redirect error.
  }
}

export async function fetchWithValidatedRedirects(
  initialUrl,
  {
    fetchImpl = globalThis.fetch,
    method = 'GET',
    headers,
    maxRedirects = MAX_BLOB_REDIRECTS,
    validateUrl,
    onFetchError,
    missingLocationMessage = 'Redirect response is missing a Location header.',
    tooManyRedirectsMessage = 'Request exceeded maximum redirects.',
  } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('This Node runtime does not provide fetch.');
  }

  let currentUrl = validateUrl(initialUrl, { isRedirect: false });
  for (let hop = 0; ; hop += 1) {
    const init = {
      method,
      redirect: 'manual',
      ...(headers !== undefined ? { headers } : {}),
    };
    let response;
    try {
      response = await fetchImpl(currentUrl, init);
    } catch (error) {
      if (typeof onFetchError === 'function') {
        throw onFetchError(error, currentUrl);
      }
      throw error;
    }

    if (isRedirectResponse(response)) {
      cancelResponseBody(response);
      const location = readLocationHeader(response);
      if (!location) {
        throw new Error(missingLocationMessage);
      }
      if (hop >= maxRedirects) {
        throw new Error(tooManyRedirectsMessage);
      }
      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new Error('Redirect target URL is invalid.');
      }
      currentUrl = validateUrl(nextUrl, { isRedirect: true });
      continue;
    }

    if (response?.url) {
      try {
        validateUrl(response.url, {
          isRedirect: String(response.url) !== String(currentUrl),
        });
      } catch (error) {
        cancelResponseBody(response);
        throw error;
      }
    }

    return response;
  }
}

export function sanitizeBlobPutHeaders(headers, length) {
  const next = { 'content-type': 'application/octet-stream' };
  if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'authorization') continue;
      if (typeof value === 'string') next[key.toLowerCase()] = value;
    }
  }
  next['content-length'] = String(length);
  return next;
}

function ipv4FromWords(high, low) {
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

function isPrivateIpv4(value) {
  const octets = value.split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }
  const [first, second, third] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && (third === 0 || third === 2)) ||
    (first === 192 && second === 88 && third === 99) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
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
  return [...left, ...new Array(zeroCount).fill(0), ...right];
}

function parseIpv6Section(section) {
  if (!section) return [];
  const words = [];
  for (const part of section.split(':')) {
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
    } else {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return undefined;
      words.push(Number.parseInt(part, 16));
    }
  }
  return words;
}
