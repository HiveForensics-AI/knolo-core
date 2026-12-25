import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)!.get!;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)!.get!;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)!.get!;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)!.get!;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    proto = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (
        HAS_OWN(proto, Symbol.toStringTag) ||
        HAS_OWN(proto, 'constructor')
      ) {
        const parent = Object.getPrototypeOf(proto);
        if (
          parent !== null ||
          HAS_OWN(proto, Symbol.toStringTag) ||
          typeof (proto as { constructor?: unknown }).constructor !==
            'function' ||
          (proto as { constructor: Function }).constructor.name !== 'Object'
        ) {
          return false;
        }
        break;
      }
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN(record, key) ? record[key] : undefined;
}

function cloneUint8ArrayIfValid(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TO_STRING_TAG.call(value);
  } catch {
    return value;
  }
  if (tag !== 'Uint8Array') return value;
  try {
    const buffer = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) {
          throw new Error(
            'V5 exchange capsule received a detached Uint8Array.'
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('detached')) throw err;
      }
    }
    const offset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
    const length = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
    return Uint8Array.prototype.slice.call(
      new Uint8Array(buffer, offset, length)
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('detached')) throw err;
    throw new Error('V5 exchange capsule received an invalid Uint8Array.');
  }
}

function snapshotOffer(
  offer: Record<string, unknown>
): KnowledgeExchangeOfferV1 {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(offer)) {
    const val = ownProp(offer, key);
    out[key] =
      key === 'nonce' || key === 'signature'
        ? cloneUint8ArrayIfValid(val)
        : val;
  }
  return out as unknown as KnowledgeExchangeOfferV1;
}

function snapshotKeyring(
  keyring: Record<string, unknown>
): Ed25519AuthorityKeyringV1 {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(keyring)) {
    const val = ownProp(keyring, key);
    if (key === 'keys' && safeIsArray(val)) {
      const len = val.length;
      const clonedKeys: unknown[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (!HAS_OWN(val, i)) {
          throw new Error('V5 exchange capsule keyring keys must be dense.');
        }
        const entry = val[i];
        if (!isRecord(entry)) {
          throw new Error(
            'V5 exchange capsule keyring key entry must be an object.'
          );
        }
        const entryCopy: Record<string, unknown> = {};
        for (const ek of Object.keys(entry)) {
          const ev = ownProp(entry, ek);
          entryCopy[ek] = ek === 'publicKey' ? cloneUint8ArrayIfValid(ev) : ev;
        }
        clonedKeys[i] = entryCopy;
      }
      out[key] = clonedKeys;
    } else {
      out[key] = val;
    }
  }
  return out as unknown as Ed25519AuthorityKeyringV1;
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
    expectedRecipient.trim().length === 0
  ) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  const offer = ownProp(input, 'offer');
  const capsule = ownProp(input, 'capsule') as KnowledgeCapsuleV1;
  const keyring = ownProp(input, 'keyring');
  const now = ownProp(input, 'now');
  if (!isRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  if (
    typeof now !== 'number' ||
    !Number.isSafeInteger(now) ||
    Object.is(now, -0) ||
    now < 0
  ) {
    throw new Error(
      'V5 exchange capsule now must be a non-negative safe integer.'
    );
  }
  // Snapshot own offer fields, byte buffers, and keyring entries before async
  // signature verification so mutating them while WebCrypto is pending cannot
  // bypass verification or attach a different capsule.
  const verifiedOffer = snapshotOffer(offer);
  const verifiedKeyring = snapshotKeyring(keyring);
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
