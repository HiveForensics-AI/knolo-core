const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const MAX_AGENT_CARD_URL_LENGTH = 2048;

export type ExchangeAgentCard = {
  url: string;
  capabilities: {
    'knolo.exchange/offer': { offerId: string };
  };
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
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
  if (!isRecord(offer))
    throw new Error('V5 exchange agent card has no offer.');
  return {
    url: requireHttps(ownProp(card, 'url')),
    offerId: requireOfferId(ownProp(offer, 'offerId')),
  };
}

function ownProp(record: object, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key])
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

function hasEncodedSeparator(segment: string): boolean {
  return /%(?:2f|5c)/i.test(segment);
}

function requireHttps(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_AGENT_CARD_URL_LENGTH ||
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
    authority.includes('%') ||
    /\p{Cf}/u.test(authority) ||
    !hasValidPort(authority) ||
    hasDotSegment(rawPath) ||
    hasEncodedSeparator(rawPath)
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
    /\p{Cf}/u.test(decodedPath) ||
    LONE_SURROGATE.test(decodedPath) ||
    decodedPath.includes('\\') ||
    hasDotSegment(decodedPath) ||
    hasEncodedSeparator(decodedPath)
  ) {
    throw new Error('V5 exchange agent card url must be https.');
  }
  let doubleDecodedPath: string;
  try {
    doubleDecodedPath = decodeURIComponent(decodedPath);
  } catch {
    doubleDecodedPath = decodedPath;
  }
  if (
    doubleDecodedPath.includes('\\') ||
    hasDotSegment(doubleDecodedPath)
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
    url.hostname.endsWith('.') ||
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
