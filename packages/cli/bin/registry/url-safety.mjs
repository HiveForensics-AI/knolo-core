import { isIP } from 'node:net';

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
  const normalized = String(hostname || '')
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
  return (
    LOCAL_ONLY_HOSTNAMES.has(normalized) ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.home.arpa')
  );
}

function isPrivateIpv4(value) {
  const octets = String(value).split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  )
    return false;
  const [first, second] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && (second === 0 || second === 168)) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  );
}

function parseIpv6Section(section) {
  if (!section) return [];
  const words = [];
  for (const part of String(section).split(':')) {
    if (part.includes('.')) {
      const octets = part.split('.').map(Number);
      if (
        octets.length !== 4 ||
        octets.some(
          (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255
        )
      )
        return undefined;
      words.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
    } else {
      if (!/^[0-9a-f]{1,4}$/i.test(part)) return undefined;
      words.push(Number.parseInt(part, 16));
    }
  }
  return words;
}

function parseIpv6Words(value) {
  const sections = String(value).toLowerCase().split('::');
  if (sections.length > 2) return undefined;
  const left = parseIpv6Section(sections[0]);
  const right = sections.length === 2 ? parseIpv6Section(sections[1]) : [];
  if (!left || !right) return undefined;
  const zeroCount = sections.length === 2 ? 8 - left.length - right.length : 0;
  if (
    zeroCount < (sections.length === 2 ? 1 : 0) ||
    left.length + right.length + zeroCount !== 8
  )
    return undefined;
  return [...left, ...new Array(zeroCount).fill(0), ...right];
}

export function isPrivateOrLocalIp(hostname) {
  const normalized = String(hostname || '').replace(/^\[|\]$/g, '');
  const version = isIP(normalized);
  if (version === 4) return isPrivateIpv4(normalized);
  if (version !== 6) return false;

  const words = parseIpv6Words(normalized);
  if (!words) return false;
  const first = words[0];
  const allZero = words.every((word) => word === 0);
  const loopback =
    words.slice(0, 7).every((word) => word === 0) && words[7] === 1;
  const uniqueLocal = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const mappedIpv4 =
    words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff;
  const mappedAddress = mappedIpv4
    ? `${words[6] >> 8}.${words[6] & 0xff}.${words[7] >> 8}.${words[7] & 0xff}`
    : undefined;
  return (
    allZero ||
    loopback ||
    uniqueLocal ||
    linkLocal ||
    (mappedAddress ? isPrivateIpv4(mappedAddress) : false)
  );
}

function isPrivateOrLocalHost(hostname) {
  return isPrivateOrLocalIp(hostname) || isLocalOnlyHostname(hostname);
}

/**
 * Validate a URL is safe to fetch (SSRF mitigation):
 * - must be https
 * - hostname must not be localhost/local/internal or private/reserved IP ranges
 */
export function assertSafeRemoteUrl(value, label = 'URL') {
  let url;
  try {
    url = value instanceof URL ? value : new URL(value);
  } catch {
    throw new Error(`${label} is invalid.`);
  }
  if (url.protocol !== 'https:') {
    throw new Error(`${label} must use HTTPS.`);
  }
  if (isPrivateOrLocalHost(url.hostname)) {
    throw new Error(`${label} must not point to a private or local address.`);
  }
  return url;
}

/**
 * Validate a redirect target while preserving local/HTTP registry support:
 * - target must stay HTTP(S)
 * - an HTTPS URL must not downgrade to HTTP
 * - a redirect may only target a private/local host if the original URL
 *   itself already pointed at a private/local host (e.g. local dev registry)
 */
export function assertSafeRedirectTarget(currentUrl, location, { initialUrl } = {}) {
  let current;
  let next;
  let initial;
  try {
    current = currentUrl instanceof URL ? currentUrl : new URL(currentUrl);
    next = new URL(location, current);
    initial =
      initialUrl instanceof URL
        ? initialUrl
        : initialUrl !== undefined
          ? new URL(initialUrl)
          : current;
  } catch {
    throw new Error('Redirect URL is invalid.');
  }
  if (!['http:', 'https:'].includes(next.protocol)) {
    throw new Error('Redirect target must use HTTP or HTTPS.');
  }
  if (initial.protocol === 'https:' && next.protocol !== 'https:') {
    throw new Error('Redirect target must remain HTTPS.');
  }
  if (
    isPrivateOrLocalHost(next.hostname) &&
    (!isPrivateOrLocalHost(initial.hostname) || next.origin !== initial.origin)
  ) {
    throw new Error('Redirect target must not point to a private or local address.');
  }
  return next;
}
