import { types } from 'node:util';
import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

const MAX_KEYRING_KEYS = 4096;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const FN_TO_STRING = Function.prototype.toString;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const FINALIZATION_SENTINEL = {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;

function hasOwn(target: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, target, [key]);
}

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAKREF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [FINALIZATION_SENTINEL]],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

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
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      // Not this exotic built-in brand.
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    proto = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (
        typeof proto === 'object' &&
        (hasOwn(proto, Symbol.toStringTag) || hasOwn(proto, 'constructor'))
      ) {
        const parent = Object.getPrototypeOf(proto);
        const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
        const ctor =
          ctorDesc && hasOwn(ctorDesc, 'value') ? ctorDesc.value : undefined;
        if (
          parent !== null ||
          hasOwn(proto, Symbol.toStringTag) ||
          typeof ctor !== 'function' ||
          ctor === Object ||
          REFLECT_APPLY(FN_TO_STRING, ctor, []) !==
            'function Object() { [native code] }'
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

function defineOwnField(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function ownPropSafe(
  record: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function assertReadableObjectValue(value: unknown, errorMessage: string): void {
  if (value === null || typeof value !== 'object') return;
  try {
    Object.getPrototypeOf(value);
  } catch {
    throw new Error(errorMessage);
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    // Node 20 does not expose ArrayBuffer.prototype.detached; ECMAScript
    // InitializeTypedArrayFromArrayBuffer guarantees new Uint8Array(buf, 0, 0)
    // throws TypeError iff IsDetachedBuffer(buf) is true, while succeeding for
    // every live ArrayBuffer (including 0-byte and shrunk resizable buffers).
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function cloneUint8ArrayIfValid(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  assertReadableObjectValue(
    value,
    'V5 exchange capsule received an invalid Uint8Array.'
  );
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    return value;
  }
  if (tag !== 'Uint8Array') return value;
  let isDetached = false;
  try {
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    if (types.isArrayBuffer(buffer) && isDetachedArrayBuffer(buffer)) {
      isDetached = true;
    }
    if (!isDetached) {
      // O(1) ValidateTypedArray rejects shrunk out-of-bounds resizable views.
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
      const offset = REFLECT_APPLY(
        TYPED_ARRAY_BYTE_OFFSET,
        value,
        []
      ) as number;
      const length = REFLECT_APPLY(
        TYPED_ARRAY_BYTE_LENGTH,
        value,
        []
      ) as number;
      const copy = new Uint8Array(length);
      copy.set(new Uint8Array(buffer, offset, length));
      return copy;
    }
  } catch {
    throw new Error('V5 exchange capsule received an invalid Uint8Array.');
  }
  throw new Error('V5 exchange capsule received a detached Uint8Array.');
}

function snapshotOffer(
  offer: Record<string, unknown>
): KnowledgeExchangeOfferV1 {
  const out: Record<string, unknown> = {};
  let keys: string[];
  try {
    keys = Object.keys(offer);
  } catch {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  for (const key of keys) {
    const val = ownPropSafe(
      offer,
      key,
      'V5 exchange capsule offer must be an object.'
    );
    if (key === 'nonce' || key === 'signature') {
      defineOwnField(out, key, cloneUint8ArrayIfValid(val));
    } else {
      assertReadableObjectValue(
        val,
        'V5 exchange capsule offer contains an unreadable value.'
      );
      defineOwnField(out, key, val);
    }
  }
  return out as unknown as KnowledgeExchangeOfferV1;
}

function snapshotKeyring(
  keyring: Record<string, unknown>
): Ed25519AuthorityKeyringV1 {
  const out: Record<string, unknown> = {};
  let keys: string[];
  try {
    keys = Object.keys(keyring);
  } catch {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  for (const key of keys) {
    const val = ownPropSafe(
      keyring,
      key,
      'V5 exchange capsule keyring must be an object.'
    );
    if (key === 'keys') {
      if (!safeIsArray(val)) {
        throw new Error('V5 exchange capsule keyring keys must be an array.');
      }
      let len: unknown;
      try {
        len = val.length;
      } catch {
        throw new Error('V5 exchange capsule keyring keys must be dense.');
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        Object.is(len, -0) ||
        len < 0 ||
        len > MAX_KEYRING_KEYS
      ) {
        throw new Error('V5 exchange capsule keyring keys must be dense.');
      }
      const clonedKeys: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let hasIndex = false;
        let entry: unknown;
        try {
          hasIndex = hasOwn(val, i);
          if (hasIndex) {
            entry = val[i];
          }
        } catch {
          throw new Error('V5 exchange capsule keyring keys must be dense.');
        }
        if (!hasIndex) {
          throw new Error('V5 exchange capsule keyring keys must be dense.');
        }
        if (!isRecord(entry)) {
          throw new Error(
            'V5 exchange capsule keyring key entry must be an object.'
          );
        }
        let entryKeys: string[];
        try {
          entryKeys = Object.keys(entry);
        } catch {
          throw new Error(
            'V5 exchange capsule keyring key entry must be an object.'
          );
        }
        const entryCopy: Record<string, unknown> = {};
        for (const ek of entryKeys) {
          const ev = ownPropSafe(
            entry,
            ek,
            'V5 exchange capsule keyring key entry must be an object.'
          );
          if (ek === 'publicKey') {
            defineOwnField(entryCopy, ek, cloneUint8ArrayIfValid(ev));
          } else {
            assertReadableObjectValue(
              ev,
              'V5 exchange capsule keyring key entry contains an unreadable value.'
            );
            defineOwnField(entryCopy, ek, ev);
          }
        }
        defineOwnField(clonedKeys, clonedKeys.length, entryCopy);
      }
      let endLen: unknown;
      try {
        endLen = val.length;
      } catch {
        throw new Error('V5 exchange capsule keyring keys must be dense.');
      }
      if (!Object.is(endLen, len)) {
        throw new Error('V5 exchange capsule keyring keys must be dense.');
      }
      defineOwnField(out, key, clonedKeys);
    } else {
      assertReadableObjectValue(
        val,
        'V5 exchange capsule keyring contains an unreadable value.'
      );
      defineOwnField(out, key, val);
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
  const expectedRecipient = ownPropSafe(
    input,
    'expectedRecipient',
    'V5 exchange capsule input must be an object.'
  );
  // Core skips the recipient check when expectedRecipient is undefined, so a
  // caller that leaves it out would accept an offer addressed to anyone.
  if (
    typeof expectedRecipient !== 'string' ||
    expectedRecipient.trim().length === 0
  ) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  const offer = ownPropSafe(
    input,
    'offer',
    'V5 exchange capsule input must be an object.'
  );
  const capsule = ownPropSafe(
    input,
    'capsule',
    'V5 exchange capsule input must be an object.'
  ) as KnowledgeCapsuleV1;
  const keyring = ownPropSafe(
    input,
    'keyring',
    'V5 exchange capsule input must be an object.'
  );
  const now = ownPropSafe(
    input,
    'now',
    'V5 exchange capsule input must be an object.'
  );
  if (!isRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  if (!isRecord(capsule)) {
    throw new Error('V5 exchange capsule must be an object.');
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
