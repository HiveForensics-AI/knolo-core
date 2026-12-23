import { types as utilTypes } from 'node:util';
import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyV1,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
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
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  BigInt.prototype,
  Symbol.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
]);

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  ...(WEAK_REF_DEREF ? [[WEAK_REF_DEREF, []] as [Function, unknown[]]] : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? [
        [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]] as [
          Function,
          unknown[],
        ],
      ]
    : []),
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (
      utilTypes.isNativeError(value) ||
      ERROR_IS_ERROR?.(value) ||
      value instanceof Error
    ) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(OBJ_HAS_OWN, record, [key]) ? record[key] : undefined;
}

function snapshotKeyring(
  raw: Record<string, unknown>
): Ed25519AuthorityKeyringV1 {
  const rawKeys = ownProp(raw, 'keys');
  if (!isArraySafe(rawKeys)) {
    throw new Error('V5 exchange capsule keyring keys must be a dense array.');
  }
  const keys: Ed25519AuthorityKeyV1[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawKeys, i)) {
      throw new Error(
        'V5 exchange capsule keyring keys must be a dense array.'
      );
    }
    const entry = rawKeys[i];
    if (!isPlainRecord(entry)) {
      throw new Error(
        'V5 exchange capsule keyring key entries must be plain objects.'
      );
    }
    const publicKey = ownProp(entry, 'publicKey');
    const clonedKey: Ed25519AuthorityKeyV1 = {
      principal: ownProp(entry, 'principal') as string,
      keyId: ownProp(entry, 'keyId') as string,
      publicKey:
        publicKey instanceof Uint8Array
          ? new Uint8Array(publicKey)
          : (publicKey as Uint8Array),
    };
    if (Object.prototype.hasOwnProperty.call(entry, 'notBefore')) {
      clonedKey.notBefore = entry.notBefore as number | undefined;
    }
    if (Object.prototype.hasOwnProperty.call(entry, 'notAfter')) {
      clonedKey.notAfter = entry.notAfter as number | undefined;
    }
    if (Object.prototype.hasOwnProperty.call(entry, 'revokedAt')) {
      clonedKey.revokedAt = entry.revokedAt as number | undefined;
    }
    keys.push(clonedKey);
  }
  const snapshot: Ed25519AuthorityKeyringV1 = { keys };
  if (Object.prototype.hasOwnProperty.call(raw, 'keyringRoot')) {
    snapshot.keyringRoot = raw.keyringRoot as string | undefined;
  }
  return snapshot;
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
  if (
    typeof expectedRecipient !== 'string' ||
    expectedRecipient.length === 0
  ) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  const offer = ownProp(input, 'offer');
  const capsule = ownProp(input, 'capsule') as KnowledgeCapsuleV1;
  const keyring = ownProp(input, 'keyring');
  const now = ownProp(input, 'now');
  if (!isPlainRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isPlainRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  if (
    typeof now !== 'number' ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    Object.is(now, -0)
  ) {
    throw new Error(
      'V5 exchange capsule now must be a non-negative safe integer.'
    );
  }
  const verifiedKeyring = snapshotKeyring(keyring);
  // Snapshot own offer fields and byte buffers before async signature verification
  // so mutating offer.stateRoot, nonce, or signature while WebCrypto is pending
  // cannot corrupt verification or attach a different capsule.
  const verifiedOffer = { ...offer } as unknown as KnowledgeExchangeOfferV1;
  if (verifiedOffer.nonce instanceof Uint8Array) {
    verifiedOffer.nonce = new Uint8Array(verifiedOffer.nonce);
  }
  if (verifiedOffer.signature instanceof Uint8Array) {
    verifiedOffer.signature = new Uint8Array(verifiedOffer.signature);
  }
  const expectedStateRoot = verifiedOffer.stateRoot;
  await verifyKnowledgeExchangeOfferWithEd25519(
    verifiedOffer,
    verifiedKeyring,
    now,
    globalThis.crypto,
    expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(capsule, expectedStateRoot);
}
