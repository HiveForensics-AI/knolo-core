import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try {
    DATE_GET_TIME.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  try {
    PROMISE_THEN.call(value);
    return true;
  } catch {}
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  return !hasExoticBrand(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export async function attachExchangeCapsule(input: {
  offer: KnowledgeExchangeOfferV1;
  capsule: KnowledgeCapsuleV1;
  keyring: Ed25519AuthorityKeyringV1;
  now: number;
  expectedRecipient: string;
}): Promise<KnowledgeCapsuleV1> {
  if (!isRecord(input)) {
    throw new Error('V5 exchange capsule input must be an object.');
  }
  const expectedRecipient = ownProp(input, 'expectedRecipient');
  // Core skips the recipient check when expectedRecipient is undefined, so a
  // caller that leaves it out would accept an offer addressed to anyone.
  if (typeof expectedRecipient !== 'string' || expectedRecipient.length === 0) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  const offer = ownProp(input, 'offer');
  const capsule = ownProp(input, 'capsule') as KnowledgeCapsuleV1;
  const keyring = ownProp(input, 'keyring');
  const now = ownProp(input, 'now') as number;
  if (!isRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  if (typeof now !== 'number' || !Number.isFinite(now) || Object.is(now, -0)) {
    throw new Error('V5 exchange capsule timestamp must be a finite number.');
  }
  // Snapshot own offer fields before async signature verification so mutating
  // offer.stateRoot while WebCrypto is pending cannot attach a different capsule.
  const verifiedOffer = { ...offer } as unknown as KnowledgeExchangeOfferV1;
  const expectedStateRoot = verifiedOffer.stateRoot;
  await verifyKnowledgeExchangeOfferWithEd25519(
    verifiedOffer,
    keyring as unknown as Ed25519AuthorityKeyringV1,
    now,
    globalThis.crypto,
    expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(capsule, expectedStateRoot);
}
