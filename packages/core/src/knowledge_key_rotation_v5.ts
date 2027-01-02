import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';

export type KnowledgeAuthorityKeyV1 = {
  version: 1;
  principal: string;
  keyId: string;
  algorithm: string;
  publicKey: Uint8Array;
  notBefore?: number;
  notAfter?: number;
  revokedAt?: number;
};

export type KnowledgeKeyRotationRecordV1 = {
  version: 1;
  kind: 'key-rotation';
  issuer: string;
  issuerKeyId: string;
  principal: string;
  previousKeyId?: string;
  keyId: string;
  algorithm: string;
  publicKey: Uint8Array;
  notBefore: number;
  notAfter?: number;
  revokedAt?: number;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeAuthorityKeyringV1 = {
  version: 1;
  sequence: number;
  keys: KnowledgeAuthorityKeyV1[];
  rotations: KnowledgeKeyRotationRecordV1[];
};

export type KnowledgeKeyRotationVerificationOptionsV1 = {
  now: number;
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean;
};

export type KnowledgeKeyRotationAsyncVerificationOptionsV1 = Omit<
  KnowledgeKeyRotationVerificationOptionsV1,
  'verifySignature'
> & {
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean | Promise<boolean>;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const ARRAY_BUFFER_SLICE = ArrayBuffer.prototype.slice;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function ownField(obj: object, key: PropertyKey): unknown {
  return hasOwn(obj, key)
    ? (obj as Record<PropertyKey, unknown>)[key]
    : undefined;
}

function hasInternalSlot(
  fn: ((...args: never[]) => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    REFLECT_APPLY(fn, value, []);
    return true;
  } catch {
    return false;
  }
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)
  );
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)
  );
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED)
    return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
  try {
    REFLECT_APPLY(ARRAY_BUFFER_SLICE, buffer, [0, 0]);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value))
    return null;
  try {
    if (
      !TYPED_ARRAY_TAG ||
      REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== 'Uint8Array'
    )
      return null;
    const buffer = TYPED_ARRAY_BUFFER
      ? (REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : value.buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []))
      : value.byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return null;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE, value)) return true;
  if (hasInternalSlot(SET_SIZE, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  try {
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !isBuiltInExotic(value);
  } catch {
    return false;
  }
}

function isNonEmptyIdentifier(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0')
  );
}

function snapshotDenseArray(value: unknown, errMessage: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(errMessage);
  let len: number;
  try {
    len = value.length;
  } catch {
    throw new Error(errMessage);
  }
  if (!Number.isSafeInteger(len) || len < 0) throw new Error(errMessage);
  const out: unknown[] = [];
  for (let i = 0; i < len; i++) {
    if (!hasOwn(value, i)) throw new Error(errMessage);
    out.push(value[i]);
  }
  return out;
}

export function authorityKeyPayloadV1(
  key: KnowledgeAuthorityKeyV1
): Uint8Array {
  const snapped = snapshotKey(key);
  return canonicalCbor(keyToCbor(snapped));
}

export function keyRotationPayloadV1(
  record: KnowledgeKeyRotationRecordV1
): Uint8Array {
  const snapped = snapshotRotation(record);
  return canonicalCbor(rotationToCbor(snapped, false));
}

export function keyRotationRootV1(
  record: KnowledgeKeyRotationRecordV1
): Digest {
  const snapped = snapshotRotation(record);
  return keyRotationRootFromSnapshot(snapped);
}

function keyRotationRootFromSnapshot(
  snapped: KnowledgeKeyRotationRecordV1
): Digest {
  return digestDomain(
    'key-rotation',
    canonicalCbor({
      payload: canonicalCbor(rotationToCbor(snapped, false)),
      signature: snapped.signature,
    } as unknown as CborValue)
  );
}

export function authorityKeyringRootV1(
  keyring: KnowledgeAuthorityKeyringV1
): Digest {
  const snapped = snapshotKeyring(keyring);
  const keys = [...snapped.keys]
    .sort(compareKeys)
    .map((key) => canonicalCbor(keyToCbor(key)));
  const rotations = snapped.rotations.map((record) =>
    keyRotationRootFromSnapshot(record)
  );
  return digestDomain(
    'authority-keyring',
    canonicalCbor({
      keys,
      rotations,
      sequence: snapped.sequence,
      version: snapped.version,
    } as unknown as CborValue)
  );
}

export function serializeAuthorityKeyringV1(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  const snapped = snapshotKeyring(keyring);
  return serializeSnapshotKeyring(snapped);
}

function serializeSnapshotKeyring(
  snapped: KnowledgeAuthorityKeyringV1
): Uint8Array {
  return canonicalCbor({
    keys: [...snapped.keys].sort(compareKeys).map(keyToCbor),
    rotations: snapped.rotations.map((record) => rotationToCbor(record, true)),
    sequence: snapped.sequence,
    version: snapped.version,
  } as unknown as CborValue);
}

export function deserializeAuthorityKeyringV1(
  bytes: Uint8Array
): KnowledgeAuthorityKeyringV1 {
  const rawBytes = copyNonDetachedUint8Array(bytes);
  if (!rawBytes) throw new Error('Expected V5 authority keyring bytes.');
  const value = asRecord(decodeCanonicalCbor(rawBytes));
  assertKeys(value, ['keys', 'rotations', 'sequence', 'version'], []);
  const keyring: KnowledgeAuthorityKeyringV1 = {
    version: asNumber(ownField(value, 'version') as CborValue | undefined) as 1,
    sequence: asNumber(ownField(value, 'sequence') as CborValue | undefined),
    keys: asArray(ownField(value, 'keys') as CborValue | undefined).map(
      decodeKey
    ),
    rotations: asArray(
      ownField(value, 'rotations') as CborValue | undefined
    ).map(decodeRotation),
  };
  const snapped = snapshotKeyring(keyring);
  if (!bytesEqual(serializeSnapshotKeyring(snapped), rawBytes))
    throw new Error('Non-canonical V5 authority keyring.');
  return snapped;
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  const snappedOptions = snapshotVerificationOptions(options, 'sync');
  verifySnappedKeyRotation(snappedKeyring, snappedRecord, snappedOptions);
}

function verifySnappedKeyRotation(
  snappedKeyring: KnowledgeAuthorityKeyringV1,
  snappedRecord: KnowledgeKeyRotationRecordV1,
  snappedOptions: {
    now: number;
    resolveKey: KnowledgeKeyRotationVerificationOptionsV1['resolveKey'];
    verifySignature: KnowledgeKeyRotationVerificationOptionsV1['verifySignature'];
  }
): void {
  if (
    !isNonNegativeSafeInteger(snappedOptions.now) ||
    snappedRecord.issuedAt > snappedOptions.now ||
    snappedOptions.now >= snappedRecord.expiresAt
  )
    throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = snappedKeyring.keys.find(
    (key) =>
      key.principal === snappedRecord.issuer &&
      key.keyId === snappedRecord.issuerKeyId
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== snappedRecord.algorithm ||
    !isKeyValidAt(issuerKey, snappedRecord.issuedAt) ||
    !isKeyValidAt(issuerKey, snappedOptions.now)
  )
    throw new Error('V5 key rotation issuer key is unavailable.');
  if (snappedRecord.previousKeyId !== undefined) {
    const previous = snappedKeyring.keys.find(
      (key) =>
        key.principal === snappedRecord.principal &&
        key.keyId === snappedRecord.previousKeyId
    );
    if (
      !previous ||
      previous.algorithm !== snappedRecord.algorithm ||
      snappedRecord.notBefore < (previous.notBefore ?? 0)
    )
      throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (
    snappedKeyring.keys.some(
      (existing) =>
        existing.principal === snappedRecord.principal &&
        existing.keyId === snappedRecord.keyId
    )
  )
    throw new Error('V5 key rotation key ID already exists.');
  const resolved = snappedOptions.resolveKey(
    snappedRecord.issuer,
    snappedRecord.algorithm,
    snappedRecord.issuerKeyId
  );
  const key = copyNonDetachedUint8Array(resolved);
  if (
    !key ||
    !bytesEqual(key, issuerKey.publicKey) ||
    snappedOptions.verifySignature(
      snappedRecord.algorithm,
      key,
      canonicalCbor(rotationToCbor(snappedRecord, false)),
      new Uint8Array(snappedRecord.signature)
    ) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<void> {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  const snappedOptions = snapshotVerificationOptions(options, 'async');
  await verifySnappedKeyRotationAsync(
    snappedKeyring,
    snappedRecord,
    snappedOptions
  );
}

async function verifySnappedKeyRotationAsync(
  snappedKeyring: KnowledgeAuthorityKeyringV1,
  snappedRecord: KnowledgeKeyRotationRecordV1,
  snappedOptions: {
    now: number;
    resolveKey: KnowledgeKeyRotationAsyncVerificationOptionsV1['resolveKey'];
    verifySignature: KnowledgeKeyRotationAsyncVerificationOptionsV1['verifySignature'];
  }
): Promise<void> {
  if (
    !isNonNegativeSafeInteger(snappedOptions.now) ||
    snappedRecord.issuedAt > snappedOptions.now ||
    snappedOptions.now >= snappedRecord.expiresAt
  )
    throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = snappedKeyring.keys.find(
    (key) =>
      key.principal === snappedRecord.issuer &&
      key.keyId === snappedRecord.issuerKeyId
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== snappedRecord.algorithm ||
    !isKeyValidAt(issuerKey, snappedRecord.issuedAt) ||
    !isKeyValidAt(issuerKey, snappedOptions.now)
  )
    throw new Error('V5 key rotation issuer key is unavailable.');
  if (snappedRecord.previousKeyId !== undefined) {
    const previous = snappedKeyring.keys.find(
      (key) =>
        key.principal === snappedRecord.principal &&
        key.keyId === snappedRecord.previousKeyId
    );
    if (
      !previous ||
      previous.algorithm !== snappedRecord.algorithm ||
      snappedRecord.notBefore < (previous.notBefore ?? 0)
    )
      throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (
    snappedKeyring.keys.some(
      (existing) =>
        existing.principal === snappedRecord.principal &&
        existing.keyId === snappedRecord.keyId
    )
  )
    throw new Error('V5 key rotation key ID already exists.');
  const resolved = snappedOptions.resolveKey(
    snappedRecord.issuer,
    snappedRecord.algorithm,
    snappedRecord.issuerKeyId
  );
  const key = copyNonDetachedUint8Array(resolved);
  if (
    !key ||
    !bytesEqual(key, issuerKey.publicKey) ||
    (await snappedOptions.verifySignature(
      snappedRecord.algorithm,
      key,
      canonicalCbor(rotationToCbor(snappedRecord, false)),
      new Uint8Array(snappedRecord.signature)
    )) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): KnowledgeAuthorityKeyringV1 {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  const snappedOptions = snapshotVerificationOptions(options, 'sync');
  const targetRoot = keyRotationRootFromSnapshot(snappedRecord);
  if (
    snappedKeyring.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === targetRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  verifySnappedKeyRotation(snappedKeyring, snappedRecord, snappedOptions);
  return applyVerifiedKeyRotation(snappedKeyring, snappedRecord);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  const snappedOptions = snapshotVerificationOptions(options, 'async');
  const targetRoot = keyRotationRootFromSnapshot(snappedRecord);
  if (
    snappedKeyring.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === targetRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  await verifySnappedKeyRotationAsync(
    snappedKeyring,
    snappedRecord,
    snappedOptions
  );
  return applyVerifiedKeyRotation(snappedKeyring, snappedRecord);
}

function applyVerifiedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1
): KnowledgeAuthorityKeyringV1 {
  const targetRoot = keyRotationRootFromSnapshot(record);
  if (
    keyring.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === targetRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  if (
    keyring.keys.some(
      (key) => key.principal === record.principal && key.keyId === record.keyId
    )
  )
    throw new Error('V5 key rotation key ID already exists.');
  const keys = keyring.keys.map((key) => ({
    ...key,
    publicKey: new Uint8Array(key.publicKey),
  }));
  if (record.previousKeyId !== undefined) {
    const previous = keys.find(
      (key) =>
        key.principal === record.principal && key.keyId === record.previousKeyId
    );
    // The predecessor stops at the new key's notBefore. A later scheduled
    // revocation must not keep the rotated-away key usable past the rotation.
    if (
      previous &&
      (previous.revokedAt === undefined ||
        previous.revokedAt > record.notBefore)
    )
      previous.revokedAt = record.notBefore;
  }
  keys.push({
    version: 1,
    principal: record.principal,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: new Uint8Array(record.publicKey),
    ...(record.notBefore === undefined ? {} : { notBefore: record.notBefore }),
    ...(record.notAfter === undefined ? {} : { notAfter: record.notAfter }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: record.revokedAt }),
  });
  return {
    version: 1,
    sequence: keyring.sequence + 1,
    keys,
    rotations: [...keyring.rotations, cloneRotation(record)],
  };
}

function snapshotVerificationOptions<M extends 'sync' | 'async'>(
  options: unknown,
  _mode: M
): M extends 'sync'
  ? {
      now: number;
      resolveKey: KnowledgeKeyRotationVerificationOptionsV1['resolveKey'];
      verifySignature: KnowledgeKeyRotationVerificationOptionsV1['verifySignature'];
    }
  : {
      now: number;
      resolveKey: KnowledgeKeyRotationAsyncVerificationOptionsV1['resolveKey'];
      verifySignature: KnowledgeKeyRotationAsyncVerificationOptionsV1['verifySignature'];
    } {
  if (!isPlainObject(options))
    throw new Error('Malformed V5 key rotation options.');
  const now = ownField(options, 'now') as number;
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('Malformed V5 key rotation options.');
  }
  return {
    now,
    resolveKey:
      resolveKey as KnowledgeKeyRotationVerificationOptionsV1['resolveKey'],
    verifySignature: verifySignature as never,
  };
}

function snapshotKeyring(rawKeyring: unknown): KnowledgeAuthorityKeyringV1 {
  if (!isPlainObject(rawKeyring))
    throw new Error('Malformed V5 authority keyring.');
  const version = ownField(rawKeyring, 'version');
  const sequence = ownField(rawKeyring, 'sequence');
  const rawKeys = ownField(rawKeyring, 'keys');
  const rawRotations = ownField(rawKeyring, 'rotations');
  if (version !== 1 || !isNonNegativeSafeInteger(sequence))
    throw new Error('Malformed V5 authority keyring.');
  const keyItems = snapshotDenseArray(
    rawKeys,
    'Malformed V5 authority keyring.'
  );
  const rotationItems = snapshotDenseArray(
    rawRotations,
    'Malformed V5 authority keyring.'
  );
  const keys: KnowledgeAuthorityKeyV1[] = [];
  const ids = new Set<string>();
  for (const rawKey of keyItems) {
    const key = snapshotKey(rawKey);
    const id = `${key.principal}\0${key.keyId}`;
    if (ids.has(id)) throw new Error('Duplicate V5 authority key.');
    ids.add(id);
    keys.push(key);
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  const rotationRoots = new Set<string>();
  for (const rawRecord of rotationItems) {
    const record = snapshotRotation(rawRecord);
    const root = keyRotationRootFromSnapshot(record);
    if (rotationRoots.has(root)) throw new Error('Duplicate V5 key rotation.');
    rotationRoots.add(root);
    rotations.push(record);
  }
  if (sequence < rotations.length)
    throw new Error(
      'V5 authority keyring sequence is behind its rotation history.'
    );
  return { version: 1, sequence, keys, rotations };
}

function snapshotKey(rawKey: unknown): KnowledgeAuthorityKeyV1 {
  if (!isPlainObject(rawKey)) throw new Error('Malformed V5 authority key.');
  const version = ownField(rawKey, 'version');
  const principal = ownField(rawKey, 'principal');
  const keyId = ownField(rawKey, 'keyId');
  const algorithm = ownField(rawKey, 'algorithm');
  const publicKey = copyNonDetachedUint8Array(ownField(rawKey, 'publicKey'));
  if (
    version !== 1 ||
    !isNonEmptyIdentifier(principal) ||
    !isNonEmptyIdentifier(keyId) ||
    !isNonEmptyIdentifier(algorithm) ||
    !publicKey ||
    publicKey.byteLength === 0
  ) {
    throw new Error('Malformed V5 authority key.');
  }
  const notBefore = ownField(rawKey, 'notBefore');
  if (notBefore !== undefined && !isNonNegativeSafeInteger(notBefore))
    throw new Error('Invalid V5 authority key notBefore.');
  const notAfter = ownField(rawKey, 'notAfter');
  if (
    notAfter !== undefined &&
    (!isNonNegativeSafeInteger(notAfter) ||
      (notBefore !== undefined && notAfter <= notBefore))
  ) {
    throw new Error('Invalid V5 authority key notAfter.');
  }
  const revokedAt = ownField(rawKey, 'revokedAt');
  if (revokedAt !== undefined && !isNonNegativeSafeInteger(revokedAt))
    throw new Error('Invalid V5 authority key revokedAt.');
  return {
    version: 1,
    principal,
    keyId,
    algorithm,
    publicKey,
    ...(notBefore === undefined ? {} : { notBefore }),
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
  };
}

function snapshotRotation(rawRecord: unknown): KnowledgeKeyRotationRecordV1 {
  if (!isPlainObject(rawRecord)) throw new Error('Malformed V5 key rotation.');
  const version = ownField(rawRecord, 'version');
  const kind = ownField(rawRecord, 'kind');
  const issuer = ownField(rawRecord, 'issuer');
  const issuerKeyId = ownField(rawRecord, 'issuerKeyId');
  const principal = ownField(rawRecord, 'principal');
  const keyId = ownField(rawRecord, 'keyId');
  const algorithm = ownField(rawRecord, 'algorithm');
  const publicKey = copyNonDetachedUint8Array(ownField(rawRecord, 'publicKey'));
  const signature = copyNonDetachedUint8Array(ownField(rawRecord, 'signature'));
  if (
    version !== 1 ||
    kind !== 'key-rotation' ||
    !isNonEmptyIdentifier(issuer) ||
    !isNonEmptyIdentifier(issuerKeyId) ||
    !isNonEmptyIdentifier(principal) ||
    !isNonEmptyIdentifier(keyId) ||
    !isNonEmptyIdentifier(algorithm) ||
    !publicKey ||
    publicKey.byteLength === 0 ||
    !signature ||
    signature.byteLength === 0
  ) {
    throw new Error('Malformed V5 key rotation.');
  }
  const notBefore = ownField(rawRecord, 'notBefore');
  const issuedAt = ownField(rawRecord, 'issuedAt');
  const expiresAt = ownField(rawRecord, 'expiresAt');
  for (const value of [notBefore, issuedAt, expiresAt]) {
    if (!isNonNegativeSafeInteger(value))
      throw new Error('Invalid V5 key rotation time.');
  }
  const nb = notBefore as number;
  const ia = issuedAt as number;
  const ea = expiresAt as number;
  if (ia > ea || nb < ia || nb >= ea)
    throw new Error('Invalid V5 key rotation validity window.');
  const notAfter = ownField(rawRecord, 'notAfter');
  if (
    notAfter !== undefined &&
    (!isNonNegativeSafeInteger(notAfter) || notAfter <= nb)
  ) {
    throw new Error('Invalid V5 key rotation notAfter.');
  }
  const revokedAt = ownField(rawRecord, 'revokedAt');
  if (
    revokedAt !== undefined &&
    (!isNonNegativeSafeInteger(revokedAt) || revokedAt < nb)
  ) {
    throw new Error('Invalid V5 key rotation revokedAt.');
  }
  const previousKeyId = ownField(rawRecord, 'previousKeyId');
  if (
    previousKeyId !== undefined &&
    (!isNonEmptyIdentifier(previousKeyId) || previousKeyId === keyId)
  ) {
    throw new Error('Invalid V5 key rotation predecessor.');
  }
  return {
    version: 1,
    kind: 'key-rotation',
    issuer,
    issuerKeyId,
    principal,
    ...(previousKeyId === undefined ? {} : { previousKeyId }),
    keyId,
    algorithm,
    publicKey,
    notBefore: nb,
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
    issuedAt: ia,
    expiresAt: ea,
    signature,
  };
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function isKeyValidAt(key: KnowledgeAuthorityKeyV1, at: number): boolean {
  return (
    (key.notBefore === undefined || key.notBefore <= at) &&
    (key.notAfter === undefined || at < key.notAfter) &&
    (key.revokedAt === undefined || at < key.revokedAt)
  );
}

function keyToCbor(key: KnowledgeAuthorityKeyV1): CborValue {
  return {
    algorithm: key.algorithm,
    keyId: key.keyId,
    principal: key.principal,
    publicKey: key.publicKey,
    version: key.version,
    ...(key.notAfter === undefined ? {} : { notAfter: key.notAfter }),
    ...(key.notBefore === undefined ? {} : { notBefore: key.notBefore }),
    ...(key.revokedAt === undefined ? {} : { revokedAt: key.revokedAt }),
  } as unknown as CborValue;
}

function rotationToCbor(
  record: KnowledgeKeyRotationRecordV1,
  includeSignature: boolean
): CborValue {
  return {
    algorithm: record.algorithm,
    expiresAt: record.expiresAt,
    issuedAt: record.issuedAt,
    issuer: record.issuer,
    issuerKeyId: record.issuerKeyId,
    keyId: record.keyId,
    kind: record.kind,
    notBefore: record.notBefore,
    publicKey: record.publicKey,
    principal: record.principal,
    version: record.version,
    ...(includeSignature ? { signature: record.signature } : {}),
    ...(record.notAfter === undefined ? {} : { notAfter: record.notAfter }),
    ...(record.previousKeyId === undefined
      ? {}
      : { previousKeyId: record.previousKeyId }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: record.revokedAt }),
  } as unknown as CborValue;
}

function decodeKey(value: CborValue): KnowledgeAuthorityKeyV1 {
  const record = asRecord(value);
  assertKeys(
    record,
    ['algorithm', 'keyId', 'principal', 'publicKey', 'version'],
    ['notAfter', 'notBefore', 'revokedAt']
  );
  const notBefore = ownField(record, 'notBefore');
  const notAfter = ownField(record, 'notAfter');
  const revokedAt = ownField(record, 'revokedAt');
  return {
    version: asNumber(
      ownField(record, 'version') as CborValue | undefined
    ) as 1,
    principal: asString(ownField(record, 'principal') as CborValue | undefined),
    keyId: asString(ownField(record, 'keyId') as CborValue | undefined),
    algorithm: asString(ownField(record, 'algorithm') as CborValue | undefined),
    publicKey: asBytes(ownField(record, 'publicKey') as CborValue | undefined),
    ...(notBefore === undefined
      ? {}
      : { notBefore: asNumber(notBefore as CborValue) }),
    ...(notAfter === undefined
      ? {}
      : { notAfter: asNumber(notAfter as CborValue) }),
    ...(revokedAt === undefined
      ? {}
      : { revokedAt: asNumber(revokedAt as CborValue) }),
  };
}

function decodeRotation(value: CborValue): KnowledgeKeyRotationRecordV1 {
  const record = asRecord(value);
  assertKeys(
    record,
    [
      'algorithm',
      'expiresAt',
      'issuedAt',
      'issuer',
      'issuerKeyId',
      'keyId',
      'kind',
      'notBefore',
      'principal',
      'publicKey',
      'signature',
      'version',
    ],
    ['notAfter', 'previousKeyId', 'revokedAt']
  );
  const notAfter = ownField(record, 'notAfter');
  const previousKeyId = ownField(record, 'previousKeyId');
  const revokedAt = ownField(record, 'revokedAt');
  return {
    version: asNumber(
      ownField(record, 'version') as CborValue | undefined
    ) as 1,
    kind: asString(
      ownField(record, 'kind') as CborValue | undefined
    ) as 'key-rotation',
    issuer: asString(ownField(record, 'issuer') as CborValue | undefined),
    issuerKeyId: asString(
      ownField(record, 'issuerKeyId') as CborValue | undefined
    ),
    principal: asString(ownField(record, 'principal') as CborValue | undefined),
    keyId: asString(ownField(record, 'keyId') as CborValue | undefined),
    algorithm: asString(ownField(record, 'algorithm') as CborValue | undefined),
    publicKey: asBytes(ownField(record, 'publicKey') as CborValue | undefined),
    notBefore: asNumber(ownField(record, 'notBefore') as CborValue | undefined),
    ...(notAfter === undefined
      ? {}
      : { notAfter: asNumber(notAfter as CborValue) }),
    ...(previousKeyId === undefined
      ? {}
      : { previousKeyId: asString(previousKeyId as CborValue) }),
    ...(revokedAt === undefined
      ? {}
      : { revokedAt: asNumber(revokedAt as CborValue) }),
    issuedAt: asNumber(ownField(record, 'issuedAt') as CborValue | undefined),
    expiresAt: asNumber(ownField(record, 'expiresAt') as CborValue | undefined),
    signature: asBytes(ownField(record, 'signature') as CborValue | undefined),
  };
}

function compareKeys(
  left: KnowledgeAuthorityKeyV1,
  right: KnowledgeAuthorityKeyV1
): number {
  const leftBytes = new TextEncoder().encode(
    `${left.principal}\0${left.keyId}`
  );
  const rightBytes = new TextEncoder().encode(
    `${right.principal}\0${right.keyId}`
  );
  for (let i = 0; i < Math.min(leftBytes.length, rightBytes.length); i++)
    if (leftBytes[i] !== rightBytes[i]) return leftBytes[i] - rightBytes[i];
  return leftBytes.length - rightBytes.length;
}

function cloneRotation(
  record: KnowledgeKeyRotationRecordV1
): KnowledgeKeyRotationRecordV1 {
  return {
    ...record,
    publicKey: new Uint8Array(record.publicKey),
    signature: new Uint8Array(record.signature),
  };
}

function asRecord(value: CborValue): Record<string, CborValue> {
  if (!isPlainObject(value))
    throw new Error('Expected V5 authority keyring map.');
  return value as Record<string, CborValue>;
}
function assertKeys(
  record: Record<string, CborValue>,
  required: string[],
  optional: string[]
): void {
  const allowed = new Set([...required, ...optional]);
  let keys: string[];
  try {
    keys = Object.keys(record);
  } catch {
    throw new Error('Malformed V5 authority keyring.');
  }
  if (
    keys.length !==
      required.length + keys.filter((key) => optional.includes(key)).length ||
    required.some((key) => !hasOwn(record, key)) ||
    keys.some((key) => !allowed.has(key))
  ) {
    throw new Error('Malformed V5 authority keyring.');
  }
}
function asArray(value: CborValue | undefined): CborValue[] {
  return snapshotDenseArray(
    value,
    'Expected V5 authority keyring array.'
  ) as CborValue[];
}
function asString(value: CborValue | undefined): string {
  if (!isNonEmptyIdentifier(value))
    throw new Error('Expected V5 authority keyring text.');
  return value;
}
function asNumber(value: CborValue | undefined): number {
  if (typeof value !== 'number' && typeof value !== 'bigint')
    throw new Error('Expected V5 authority keyring integer.');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || Object.is(number, -0))
    throw new Error('V5 authority keyring integer exceeds safe range.');
  return number;
}
function asBytes(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedUint8Array(value);
  if (!copied) throw new Error('Expected V5 authority keyring bytes.');
  return copied;
}
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}
