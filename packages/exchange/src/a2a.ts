const OFFER_ID = /^sha256-[0-9a-f]{64}$/;

export type ExchangeAgentCard = {
  url: string;
  capabilities: {
    'knolo.exchange/offer': { offerId: string };
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  if (
    value instanceof Date ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof RegExp ||
    value instanceof Error ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  return true;
}

export function buildExchangeAgentCard(input: {
  url: string;
  offerId: string;
}): ExchangeAgentCard {
  if (!isRecord(input))
    throw new Error('V5 exchange agent card must be an object.');
  return {
    url: requireHttps(ownProp(input, 'url')),
    capabilities: {
      'knolo.exchange/offer': {
        offerId: requireOfferId(ownProp(input, 'offerId'), 'offerId'),
      },
    },
  };
}

export function readExchangeOfferRef(card: unknown): {
  url: string;
  offerId: string;
} {
  if (!isRecord(card))
    throw new Error('V5 exchange agent card must be an object.');
  const capabilities = ownProp(card, 'capabilities');
  if (!isRecord(capabilities)) {
    throw new Error(
      'V5 exchange agent card has no offer. capabilities must be an object.'
    );
  }
  const offer = ownProp(capabilities, 'knolo.exchange/offer');
  if (!isRecord(offer)) {
    throw new Error(
      'V5 exchange agent card has no offer. capabilities["knolo.exchange/offer"] must be an object.'
    );
  }
  return {
    url: requireHttps(ownProp(card, 'url')),
    offerId: requireOfferId(
      ownProp(offer, 'offerId'),
      'capabilities["knolo.exchange/offer"].offerId'
    ),
  };
}

function ownProp(record: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

const VALID_PORT = /^[1-9]\d{0,4}$/;

function hasValidPort(authority: string): boolean {
  let portPart: string | undefined;
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']');
    if (close < 0) return false;
    const tail = authority.slice(close + 1);
    if (tail === '') return true;
    if (!tail.startsWith(':')) return false;
    portPart = tail.slice(1);
  } else {
    const colon = authority.indexOf(':');
    if (colon < 0) return true;
    portPart = authority.slice(colon + 1);
  }
  if (!VALID_PORT.test(portPart)) return false;
  const port = Number(portPart);
  return port >= 1 && port <= 65535;
}

const IPV4_CANONICAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function extractRawHost(authority: string): string {
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']');
    return close < 0 ? authority : authority.slice(0, close + 1);
  }
  const colon = authority.indexOf(':');
  return colon < 0 ? authority : authority.slice(0, colon);
}

function hasDotSegment(rawPath: string): boolean {
  if (!rawPath) return false;
  for (const segment of rawPath.split('/')) {
    const normalized = segment.replace(/%2e/gi, '.');
    if (normalized === '.' || normalized === '..') return true;
  }
  return false;
}

function badCardUrl(reason: string): Error {
  return new Error(`V5 exchange agent card url must be https. ${reason}`);
}

function requireHttps(value: unknown): string {
  if (typeof value !== 'string') {
    throw badCardUrl('url must be a string.');
  }
  if (!/^https:\/\/(?!\/)/i.test(value)) {
    throw badCardUrl('url must start with "https://".');
  }
  if (/[\u0000-\u0020\u007F-\u009F]|\s/.test(value)) {
    throw badCardUrl(
      'url must not contain whitespace or control characters.'
    );
  }
  if (LONE_SURROGATE.test(value)) {
    throw badCardUrl('url must not contain lone UTF-16 surrogates.');
  }
  if (value.includes('\\') || value.includes('?') || value.includes('#')) {
    throw badCardUrl('url must not contain "\\", "?", or "#".');
  }
  const afterScheme = value.slice('https://'.length);
  const slashAt = afterScheme.indexOf('/');
  const authority = slashAt === -1 ? afterScheme : afterScheme.slice(0, slashAt);
  const rawPath = slashAt === -1 ? '' : afterScheme.slice(slashAt);
  if (authority.includes('@')) {
    throw badCardUrl('url authority must not contain userinfo.');
  }
  if (authority.includes('%')) {
    throw badCardUrl('url authority must not contain percent-encoding.');
  }
  if (/\p{Cf}/u.test(authority)) {
    throw badCardUrl(
      'url authority must not contain invisible format characters.'
    );
  }
  if (!hasValidPort(authority)) {
    throw badCardUrl('url port must be between 1 and 65535.');
  }
  if (hasDotSegment(rawPath)) {
    throw badCardUrl('url path must not contain "." or ".." segments.');
  }
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    throw badCardUrl('url path contains invalid percent-encoding.');
  }
  if (
    /[\u0000-\u001F\u007F-\u009F]/.test(decodedPath) ||
    LONE_SURROGATE.test(decodedPath) ||
    decodedPath.includes('\\') ||
    hasDotSegment(decodedPath)
  ) {
    throw badCardUrl(
      'decoded url path must not contain control characters, lone surrogates, backslashes, or dot segments.'
    );
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw badCardUrl('url could not be parsed.');
  }
  const rawHost = extractRawHost(authority);
  if (url.protocol !== 'https:') {
    throw badCardUrl('url protocol must be "https:".');
  }
  if (
    url.hostname.length === 0 ||
    url.hostname.startsWith('.') ||
    url.hostname.includes('..')
  ) {
    throw badCardUrl('url hostname is invalid.');
  }
  if (IPV4_CANONICAL.test(url.hostname) && rawHost !== url.hostname) {
    throw badCardUrl('url hostname must use canonical dotted-quad IPv4.');
  }
  if (url.username || url.password) {
    throw badCardUrl('url must not contain credentials.');
  }
  if (url.search.length > 0 || url.hash.length > 0) {
    throw badCardUrl('url must not contain a query string or fragment.');
  }
  return value;
}

function requireOfferId(value: unknown, path: string): string {
  if (typeof value !== 'string' || !OFFER_ID.test(value))
    throw new Error(
      `V5 exchange agent card offer id is malformed. ${path} must be a sha256 digest.`
    );
  return value;
}
