import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

const MAX_CAPSULE_META_DEPTH = 32;
const MAX_CAPSULE_SELECTED_OBJECTS = 64;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    const errorIsError = (Error as unknown as { isError?: (v: unknown) => boolean }).isError;
    if (typeof errorIsError === 'function' && errorIsError(value)) return false;
    if (value instanceof Error) return false;
    if (Object.prototype.toString.call(value) === '[object Error]') return false;
    if (
      typeof errorIsError !== 'function' &&
      typeof structuredClone === 'function' &&
      Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) &&
      structuredClone(value) instanceof Error
    ) {
      return false;
    }
  } catch {
    return false;
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return false;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return false;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return true;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function defineOwnField(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function cloneUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : value.buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : value.byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function snapshotDigestList(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error('Malformed V5 exchange capsule text.');
    }
    out.push(value[i]);
  }
  return out;
}

function snapshotMetaValue(value: unknown, depth: number): unknown {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (isUint8Array(value)) {
    return cloneUint8Array(value) ?? undefined;
  }
  if (Array.isArray(value)) {
    if (depth > MAX_CAPSULE_META_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) {
        throw new Error('Malformed V5 exchange capsule metadata.');
      }
      out.push(snapshotMetaValue(value[i], depth + 1));
    }
    return out;
  }
  if (isPlainRecord(value)) {
    if (depth > MAX_CAPSULE_META_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      defineOwnField(out, key, snapshotMetaValue(value[key], depth + 1));
    }
    return out;
  }
  return value;
}

function snapshotCapsuleObject(value: unknown): unknown {
  if (!isPlainRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const field = value[key];
    if (key === 'bytes') {
      defineOwnField(
        out,
        key,
        isUint8Array(field) ? (cloneUint8Array(field) ?? null) : field
      );
    } else if (key === 'meta') {
      defineOwnField(
        out,
        key,
        isPlainRecord(field) ? snapshotMetaValue(field, 1) : field
      );
    } else {
      defineOwnField(out, key, field);
    }
  }
  return out;
}

function snapshotObjects(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  if (value.length > MAX_CAPSULE_SELECTED_OBJECTS) {
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  }
  const out: unknown[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    out.push(snapshotCapsuleObject(value[i]));
  }
  return out;
}

function snapshotCommit(value: unknown): unknown {
  if (!isPlainRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const field = value[key];
    if (key === 'parents') {
      defineOwnField(out, key, snapshotDigestList(field));
    } else if (key === 'views' && isPlainRecord(field)) {
      const views: Record<string, unknown> = {};
      for (const viewKey of Object.keys(field)) {
        defineOwnField(views, viewKey, field[viewKey]);
      }
      defineOwnField(out, key, views);
    } else {
      defineOwnField(out, key, field);
    }
  }
  return out;
}

function snapshotCapsule(value: unknown): KnowledgeCapsuleV1 {
  if (!isPlainRecord(value)) {
    throw new Error('Malformed V5 exchange capsule.');
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const field = value[key];
    if (key === 'commit') {
      defineOwnField(out, key, snapshotCommit(field));
    } else if (key === 'objectIds') {
      defineOwnField(out, key, snapshotDigestList(field));
    } else if (key === 'objects') {
      defineOwnField(out, key, snapshotObjects(field));
    } else {
      defineOwnField(out, key, field);
    }
  }
  return out as unknown as KnowledgeCapsuleV1;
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
  const capsule = ownProp(input, 'capsule');
  const keyring = ownProp(input, 'keyring');
  const now = ownProp(input, 'now') as number;
  if (!isRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  // Snapshot own offer and capsule fields before async verification so getters
  // or in-flight/post-return mutations cannot bypass verification or swap data.
  const verifiedOffer = { ...offer } as unknown as KnowledgeExchangeOfferV1;
  const expectedStateRoot = verifiedOffer.stateRoot;
  const verifiedCapsule = snapshotCapsule(capsule);
  await verifyKnowledgeExchangeOfferWithEd25519(
    verifiedOffer,
    keyring as unknown as Ed25519AuthorityKeyringV1,
    now,
    globalThis.crypto,
    expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(verifiedCapsule, expectedStateRoot);
}
