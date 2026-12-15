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
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('V5 exchange agent card url must be https.');
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname.length === 0 ||
    url.username ||
    url.password ||
    url.search.length > 0 ||
    url.hash.length > 0 ||
    /^https:\/\/[^/?#]*@/i.test(value)
  )
    throw new Error('V5 exchange agent card url must be https.');
  return value;
}

function requireOfferId(value: unknown): string {
  if (typeof value !== 'string' || !OFFER_ID.test(value))
    throw new Error('V5 exchange agent card offer id is malformed.');
  return value;
}
