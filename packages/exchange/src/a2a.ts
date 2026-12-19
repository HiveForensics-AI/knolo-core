import { hasOwnProp, isPlainRecord } from './record.js';

export const MAX_EXCHANGE_URL_LENGTH = 2_048;

const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const REFLECT_GET_OWN_PROPERTY_DESCRIPTOR = Reflect.getOwnPropertyDescriptor;

export type ExchangeAgentCard = {
  url: string;
  capabilities: {
    'knolo.exchange/offer': { offerId: string };
  };
};

function ownDataProp(
  record: object,
  key: string,
  errorMessage: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch {
    throw new Error(errorMessage);
  }
  if (
    !desc ||
    !desc.enumerable ||
    hasOwnProp(desc, 'get') ||
    hasOwnProp(desc, 'set')
  ) {
    return undefined;
  }
  return desc.value;
}

export function buildExchangeAgentCard(input: {
  url: string;
  offerId: string;
}): ExchangeAgentCard {
  if (!isPlainRecord(input))
    throw new Error('V5 exchange agent card must be an object.');
  const url = requireHttps(
    ownDataProp(input, 'url', 'V5 exchange agent card url must be https.')
  );
  const offerId = requireOfferId(
    ownDataProp(
      input,
      'offerId',
      'V5 exchange agent card offer id is malformed.'
    )
  );
  return {
    url,
    capabilities: {
      'knolo.exchange/offer': {
        offerId,
      },
    },
  };
}

export function readExchangeOfferRef(card: unknown): {
  url: string;
  offerId: string;
} {
  if (!isPlainRecord(card))
    throw new Error('V5 exchange agent card must be an object.');
  const capabilities = ownDataProp(
    card,
    'capabilities',
    'V5 exchange agent card has no offer.'
  );
  if (!isPlainRecord(capabilities)) {
    throw new Error('V5 exchange agent card has no offer.');
  }
  const offer = ownDataProp(
    capabilities,
    'knolo.exchange/offer',
    'V5 exchange agent card has no offer.'
  );
  if (!isPlainRecord(offer)) {
    throw new Error('V5 exchange agent card has no offer.');
  }
  const url = requireHttps(
    ownDataProp(card, 'url', 'V5 exchange agent card url must be https.')
  );
  const offerId = requireOfferId(
    ownDataProp(
      offer,
      'offerId',
      'V5 exchange agent card offer id is malformed.'
    )
  );
  return { url, offerId };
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

function requireHttps(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_EXCHANGE_URL_LENGTH ||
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
  const authority =
    slashAt === -1 ? afterScheme : afterScheme.slice(0, slashAt);
  const rawPath = slashAt === -1 ? '' : afterScheme.slice(slashAt);
  if (
    authority.includes('@') ||
    authority.includes('%') ||
    /\p{Cf}/u.test(authority) ||
    !hasValidPort(authority) ||
    hasDotSegment(rawPath)
  ) {
    throw new Error('V5 exchange agent card url must be https.');
  }
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    throw new Error('V5 exchange agent card url must be https.');
  }
  if (
    /[\u0000-\u001F\u007F-\u009F]/.test(decodedPath) ||
    LONE_SURROGATE.test(decodedPath) ||
    decodedPath.includes('\\') ||
    hasDotSegment(decodedPath)
  ) {
    throw new Error('V5 exchange agent card url must be https.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('V5 exchange agent card url must be https.');
  }
  const rawHost = extractRawHost(authority);
  if (
    url.protocol !== 'https:' ||
    url.hostname.length === 0 ||
    url.hostname.startsWith('.') ||
    url.hostname.includes('..') ||
    (IPV4_CANONICAL.test(url.hostname) && rawHost !== url.hostname) ||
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
