const OFFER_ID = /^sha256-[0-9a-f]{64}$/;

export type ExchangeAgentCard = {
  url: string;
  capabilities: {
    'knolo.exchange/offer': { offerId: string };
  };
};

export function buildExchangeAgentCard(input: {
  url: string;
  offerId: string;
}): ExchangeAgentCard {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('V5 exchange agent card must be an object.');
  return {
    url: requireHttps(ownProp(input, 'url')),
    capabilities: {
      'knolo.exchange/offer': {
        offerId: requireOfferId(ownProp(input, 'offerId')),
      },
    },
  };
}

export function readExchangeOfferRef(card: unknown): {
  url: string;
  offerId: string;
} {
  if (!card || typeof card !== 'object' || Array.isArray(card))
    throw new Error('V5 exchange agent card must be an object.');
  const capabilities = ownProp(card, 'capabilities');
  if (
    !capabilities ||
    typeof capabilities !== 'object' ||
    Array.isArray(capabilities)
  ) {
    throw new Error('V5 exchange agent card has no offer.');
  }
  const offer = ownProp(capabilities, 'knolo.exchange/offer');
  if (!offer || typeof offer !== 'object' || Array.isArray(offer))
    throw new Error('V5 exchange agent card has no offer.');
  return {
    url: requireHttps(ownProp(card, 'url')),
    offerId: requireOfferId(ownProp(offer, 'offerId')),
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

function hasDotSegment(rawPath: string): boolean {
  if (!rawPath) return false;
  for (const segment of rawPath.split('/')) {
    const normalized = segment.replace(/%2e/gi, '.');
    if (normalized === '.' || normalized === '..') return true;
  }
  return false;
}

function requireHttps(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^https:\/\/(?!\/)/i.test(value) ||
    /[\u0000-\u0020\u007F-\u009F]|\s/.test(value) ||
    LONE_SURROGATE.test(value) ||
    value.includes('\\') ||
    value.includes('?') ||
    value.includes('#')
  )
    throw new Error('V5 exchange agent card url must be https.');
  const afterScheme = value.slice('https://'.length);
  const slashAt = afterScheme.indexOf('/');
  const authority = slashAt === -1 ? afterScheme : afterScheme.slice(0, slashAt);
  const rawPath = slashAt === -1 ? '' : afterScheme.slice(slashAt);
  if (
    authority.includes('@') ||
    !hasValidPort(authority) ||
    hasDotSegment(rawPath)
  ) {
    throw new Error('V5 exchange agent card url must be https.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('V5 exchange agent card url must be https.');
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname.length === 0 ||
    url.hostname.startsWith('.') ||
    url.hostname.includes('..') ||
    url.username ||
    url.password ||
    url.search.length > 0 ||
    url.hash.length > 0
  )
    throw new Error('V5 exchange agent card url must be https.');
  return value;
}

function requireOfferId(value: unknown): string {
  if (typeof value !== 'string' || !OFFER_ID.test(value))
    throw new Error('V5 exchange agent card offer id is malformed.');
  return value;
}
