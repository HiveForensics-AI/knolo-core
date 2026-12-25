const OFFER_ID = /^sha256-[0-9a-f]{64}$/;

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK_GETTER = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK_GETTER, value)
  );
}

export type ExchangeAgentCard = {
  url: string;
  capabilities: {
    'knolo.exchange/offer': { offerId: string };
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (isExoticBuiltinObject(value)) return false;
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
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
        offerId: requireOfferId(ownProp(input, 'offerId')),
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
    throw new Error('V5 exchange agent card has no offer.');
  }
  const offer = ownProp(capabilities, 'knolo.exchange/offer');
  if (!isRecord(offer)) throw new Error('V5 exchange agent card has no offer.');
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
