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
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown): Uint8Array | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== 'Uint8Array') {
      return null;
    }
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) return null;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_SET, out, [view]);
    return out;
  } catch {
    return null;
  }
}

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
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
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
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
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
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function snapshotDenseArray(value: unknown, message: string): unknown[] {
  if (!isArraySafe(value)) throw new Error(message);
  const len = value.length;
  if (!isNonNegativeSafeInteger(len)) throw new Error(message);
  const out: unknown[] = new Array(len);
  for (let i = 0; i < len; i++) {
    if (!hasOwn(value, i)) throw new Error(message);
    out[i] = value[i];
    if (value.length !== len) throw new Error(message);
  }
  return out;
}

function snapshotOptions<
  T extends
    | KnowledgeKeyRotationVerificationOptionsV1
    | KnowledgeKeyRotationAsyncVerificationOptionsV1,
>(
  options: T
): {
  now: number;
  resolveKey: T['resolveKey'];
  verifySignature: T['verifySignature'];
} {
  if (!isPlainRecord(options)) {
    throw new Error('Malformed V5 key rotation verification options.');
  }
  const now = ownField(options, 'now');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('Malformed V5 key rotation verification options.');
  }
  return {
    now: now as number,
    resolveKey: resolveKey as T['resolveKey'],
    verifySignature: verifySignature as T['verifySignature'],
  };
}

export function authorityKeyPayloadV1(
  key: KnowledgeAuthorityKeyV1
): Uint8Array {
  const snapshot = snapshotKey(key);
  return canonicalCbor(keyToCbor(snapshot));
}

export function keyRotationPayloadV1(
  record: KnowledgeKeyRotationRecordV1
): Uint8Array {
  const snapshot = snapshotRotation(record);
  return canonicalCbor(rotationToCbor(snapshot, false));
}

export function keyRotationRootV1(
  record: KnowledgeKeyRotationRecordV1
): Digest {
  const snapshot = snapshotRotation(record);
  return digestDomain(
    'key-rotation',
    canonicalCbor({
      payload: canonicalCbor(rotationToCbor(snapshot, false)),
      signature: snapshot.signature,
    } as unknown as CborValue)
  );
}

export function authorityKeyringRootV1(
  keyring: KnowledgeAuthorityKeyringV1
): Digest {
  const snapshot = snapshotKeyring(keyring);
  const keys = [...snapshot.keys]
    .sort(compareKeys)
    .map((key) => canonicalCbor(keyToCbor(key)));
  const rotations = snapshot.rotations.map((record) =>
    keyRotationRootFromSnapshot(record)
  );
  return digestDomain(
    'authority-keyring',
    canonicalCbor({
      keys,
      rotations,
      sequence: snapshot.sequence,
      version: snapshot.version,
    } as unknown as CborValue)
  );
}

export function serializeAuthorityKeyringV1(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  const snapshot = snapshotKeyring(keyring);
  return canonicalCbor({
    keys: [...snapshot.keys].sort(compareKeys).map(keyToCbor),
    rotations: snapshot.rotations.map((record) => rotationToCbor(record, true)),
    sequence: snapshot.sequence,
    version: snapshot.version,
  } as unknown as CborValue);
}

export function deserializeAuthorityKeyringV1(
  bytes: Uint8Array
): KnowledgeAuthorityKeyringV1 {
  const bytesSnapshot = copyIntrinsicUint8Array(bytes);
  if (!bytesSnapshot) throw new Error('Expected V5 authority keyring bytes.');
  const value = asRecord(decodeCanonicalCbor(bytesSnapshot));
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
  const validated = snapshotKeyring(keyring);
  if (!bytesEqual(serializeAuthorityKeyringV1(validated), bytesSnapshot))
    throw new Error('Non-canonical V5 authority keyring.');
  return validated;
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  const keyringSnapshot = snapshotKeyring(keyring);
  const recordSnapshot = snapshotRotation(record);
  const verifiedOptions = snapshotOptions(options);
  verifyKnowledgeKeyRotationFromSnapshots(
    keyringSnapshot,
    recordSnapshot,
    verifiedOptions
  );
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<void> {
  const keyringSnapshot = snapshotKeyring(keyring);
  const recordSnapshot = snapshotRotation(record);
  const verifiedOptions = snapshotOptions(options);
  await verifyKnowledgeKeyRotationFromSnapshotsAsync(
    keyringSnapshot,
    recordSnapshot,
    verifiedOptions
  );
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): KnowledgeAuthorityKeyringV1 {
  const keyringSnapshot = snapshotKeyring(keyring);
  const recordSnapshot = snapshotRotation(record);
  const verifiedOptions = snapshotOptions(options);
  const recordRoot = keyRotationRootFromSnapshot(recordSnapshot);
  if (
    keyringSnapshot.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === recordRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  verifyKnowledgeKeyRotationFromSnapshots(
    keyringSnapshot,
    recordSnapshot,
    verifiedOptions
  );
  return applyVerifiedKeyRotation(keyringSnapshot, recordSnapshot);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const keyringSnapshot = snapshotKeyring(keyring);
  const recordSnapshot = snapshotRotation(record);
  const verifiedOptions = snapshotOptions(options);
  const recordRoot = keyRotationRootFromSnapshot(recordSnapshot);
  if (
    keyringSnapshot.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === recordRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  await verifyKnowledgeKeyRotationFromSnapshotsAsync(
    keyringSnapshot,
    recordSnapshot,
    verifiedOptions
  );
  return applyVerifiedKeyRotation(keyringSnapshot, recordSnapshot);
}

function verifyKnowledgeKeyRotationFromSnapshots(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: {
    now: number;
    resolveKey: KnowledgeKeyRotationVerificationOptionsV1['resolveKey'];
    verifySignature: KnowledgeKeyRotationVerificationOptionsV1['verifySignature'];
  }
): void {
  if (
    !isNonNegativeSafeInteger(options.now) ||
    record.issuedAt > options.now ||
    options.now >= record.expiresAt
  )
    throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = keyring.keys.find(
    (key) => key.principal === record.issuer && key.keyId === record.issuerKeyId
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== record.algorithm ||
    !isKeyValidAt(issuerKey, record.issuedAt) ||
    !isKeyValidAt(issuerKey, options.now)
  )
    throw new Error('V5 key rotation issuer key is unavailable.');
  if (record.previousKeyId !== undefined) {
    const previous = keyring.keys.find(
      (key) =>
        key.principal === record.principal && key.keyId === record.previousKeyId
    );
    if (
      !previous ||
      previous.algorithm !== record.algorithm ||
      record.notBefore < (previous.notBefore ?? 0)
    )
      throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (
    keyring.keys.some(
      (existing) =>
        existing.principal === record.principal &&
        existing.keyId === record.keyId
    )
  )
    throw new Error('V5 key rotation key ID already exists.');
  const resolvedKey = options.resolveKey(
    record.issuer,
    record.algorithm,
    record.issuerKeyId
  );
  const keyCopy = copyIntrinsicUint8Array(resolvedKey);
  if (
    !keyCopy ||
    !bytesEqual(keyCopy, issuerKey.publicKey) ||
    options.verifySignature(
      record.algorithm,
      keyCopy,
      canonicalCbor(rotationToCbor(record, false)),
      record.signature.slice()
    ) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

async function verifyKnowledgeKeyRotationFromSnapshotsAsync(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: {
    now: number;
    resolveKey: KnowledgeKeyRotationAsyncVerificationOptionsV1['resolveKey'];
    verifySignature: KnowledgeKeyRotationAsyncVerificationOptionsV1['verifySignature'];
  }
): Promise<void> {
  if (
    !isNonNegativeSafeInteger(options.now) ||
    record.issuedAt > options.now ||
    options.now >= record.expiresAt
  )
    throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = keyring.keys.find(
    (key) => key.principal === record.issuer && key.keyId === record.issuerKeyId
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== record.algorithm ||
    !isKeyValidAt(issuerKey, record.issuedAt) ||
    !isKeyValidAt(issuerKey, options.now)
  )
    throw new Error('V5 key rotation issuer key is unavailable.');
  if (record.previousKeyId !== undefined) {
    const previous = keyring.keys.find(
      (key) =>
        key.principal === record.principal && key.keyId === record.previousKeyId
    );
    if (
      !previous ||
      previous.algorithm !== record.algorithm ||
      record.notBefore < (previous.notBefore ?? 0)
    )
      throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (
    keyring.keys.some(
      (existing) =>
        existing.principal === record.principal &&
        existing.keyId === record.keyId
    )
  )
    throw new Error('V5 key rotation key ID already exists.');
  const resolvedKey = options.resolveKey(
    record.issuer,
    record.algorithm,
    record.issuerKeyId
  );
  const keyCopy = copyIntrinsicUint8Array(resolvedKey);
  if (
    !keyCopy ||
    !bytesEqual(keyCopy, issuerKey.publicKey) ||
    (await options.verifySignature(
      record.algorithm,
      keyCopy,
      canonicalCbor(rotationToCbor(record, false)),
      record.signature.slice()
    )) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

function keyRotationRootFromSnapshot(
  record: KnowledgeKeyRotationRecordV1
): Digest {
  return digestDomain(
    'key-rotation',
    canonicalCbor({
      payload: canonicalCbor(rotationToCbor(record, false)),
      signature: record.signature,
    } as unknown as CborValue)
  );
}

function applyVerifiedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1
): KnowledgeAuthorityKeyringV1 {
  if (keyring.sequence >= Number.MAX_SAFE_INTEGER)
    throw new RangeError(
      'V5 authority keyring sequence overflows safe integer range.'
    );
  const recordRoot = keyRotationRootFromSnapshot(record);
  if (
    keyring.rotations.some(
      (existing) => keyRotationRootFromSnapshot(existing) === recordRoot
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
    publicKey: key.publicKey.slice(),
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
    publicKey: record.publicKey.slice(),
    ...(record.notBefore === undefined ? {} : { notBefore: record.notBefore }),
    ...(record.notAfter === undefined ? {} : { notAfter: record.notAfter }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: record.revokedAt }),
  });
  return {
    version: 1,
    sequence: keyring.sequence + 1,
    keys,
    rotations: [...keyring.rotations.map(cloneRotation), cloneRotation(record)],
  };
}

function snapshotKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  if (!isPlainRecord(keyring))
    throw new Error('Malformed V5 authority keyring.');
  const version = ownField(keyring, 'version');
  const sequence = ownField(keyring, 'sequence');
  const rawKeys = ownField(keyring, 'keys');
  const rawRotations = ownField(keyring, 'rotations');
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
  const idsByPrincipal = new Map<string, Set<string>>();
  for (const rawKey of keyItems) {
    const key = snapshotKey(rawKey as KnowledgeAuthorityKeyV1);
    let keyIds = idsByPrincipal.get(key.principal);
    if (!keyIds) {
      keyIds = new Set<string>();
      idsByPrincipal.set(key.principal, keyIds);
    }
    if (keyIds.has(key.keyId)) throw new Error('Duplicate V5 authority key.');
    keyIds.add(key.keyId);
    keys.push(key);
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  const rotationRoots = new Set<string>();
  for (const rawRecord of rotationItems) {
    const record = snapshotRotation(rawRecord as KnowledgeKeyRotationRecordV1);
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

function snapshotKey(key: KnowledgeAuthorityKeyV1): KnowledgeAuthorityKeyV1 {
  if (!isPlainRecord(key)) throw new Error('Malformed V5 authority key.');
  const version = ownField(key, 'version');
  const principal = ownField(key, 'principal');
  const keyId = ownField(key, 'keyId');
  const algorithm = ownField(key, 'algorithm');
  const publicKey = copyIntrinsicUint8Array(ownField(key, 'publicKey'));
  const notBefore = ownField(key, 'notBefore');
  const notAfter = ownField(key, 'notAfter');
  const revokedAt = ownField(key, 'revokedAt');
  if (
    version !== 1 ||
    typeof principal !== 'string' ||
    !principal ||
    typeof keyId !== 'string' ||
    !keyId ||
    typeof algorithm !== 'string' ||
    !algorithm ||
    !publicKey ||
    publicKey.length === 0
  )
    throw new Error('Malformed V5 authority key.');
  if (notBefore !== undefined && !isNonNegativeSafeInteger(notBefore))
    throw new Error('Invalid V5 authority key notBefore.');
  if (
    notAfter !== undefined &&
    (!isNonNegativeSafeInteger(notAfter) ||
      (notBefore !== undefined && notAfter <= notBefore))
  )
    throw new Error('Invalid V5 authority key notAfter.');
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

function snapshotRotation(
  record: KnowledgeKeyRotationRecordV1
): KnowledgeKeyRotationRecordV1 {
  if (!isPlainRecord(record)) throw new Error('Malformed V5 key rotation.');
  const version = ownField(record, 'version');
  const kind = ownField(record, 'kind');
  const issuer = ownField(record, 'issuer');
  const issuerKeyId = ownField(record, 'issuerKeyId');
  const principal = ownField(record, 'principal');
  const previousKeyId = ownField(record, 'previousKeyId');
  const keyId = ownField(record, 'keyId');
  const algorithm = ownField(record, 'algorithm');
  const publicKey = copyIntrinsicUint8Array(ownField(record, 'publicKey'));
  const notBefore = ownField(record, 'notBefore');
  const notAfter = ownField(record, 'notAfter');
  const revokedAt = ownField(record, 'revokedAt');
  const issuedAt = ownField(record, 'issuedAt');
  const expiresAt = ownField(record, 'expiresAt');
  const signature = copyIntrinsicUint8Array(ownField(record, 'signature'));
  if (
    version !== 1 ||
    kind !== 'key-rotation' ||
    typeof issuer !== 'string' ||
    !issuer ||
    typeof issuerKeyId !== 'string' ||
    !issuerKeyId ||
    typeof principal !== 'string' ||
    !principal ||
    typeof keyId !== 'string' ||
    !keyId ||
    typeof algorithm !== 'string' ||
    !algorithm ||
    !publicKey ||
    publicKey.length === 0 ||
    !signature ||
    signature.length === 0
  )
    throw new Error('Malformed V5 key rotation.');
  if (
    !isNonNegativeSafeInteger(notBefore) ||
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt)
  )
    throw new Error('Invalid V5 key rotation time.');
  if (issuedAt > expiresAt || notBefore < issuedAt || notBefore >= expiresAt)
    throw new Error('Invalid V5 key rotation validity window.');
  if (
    notAfter !== undefined &&
    (!isNonNegativeSafeInteger(notAfter) || notAfter <= notBefore)
  )
    throw new Error('Invalid V5 key rotation notAfter.');
  if (
    revokedAt !== undefined &&
    (!isNonNegativeSafeInteger(revokedAt) || revokedAt < notBefore)
  )
    throw new Error('Invalid V5 key rotation revokedAt.');
  if (
    previousKeyId !== undefined &&
    (typeof previousKeyId !== 'string' ||
      !previousKeyId ||
      previousKeyId === keyId)
  )
    throw new Error('Invalid V5 key rotation predecessor.');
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
    notBefore,
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
    issuedAt,
    expiresAt,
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
  return {
    version: asNumber(record.version) as 1,
    principal: asString(record.principal),
    keyId: asString(record.keyId),
    algorithm: asString(record.algorithm),
    publicKey: asBytes(record.publicKey),
    ...(record.notBefore === undefined
      ? {}
      : { notBefore: asNumber(record.notBefore) }),
    ...(record.notAfter === undefined
      ? {}
      : { notAfter: asNumber(record.notAfter) }),
    ...(record.revokedAt === undefined
      ? {}
      : { revokedAt: asNumber(record.revokedAt) }),
  };
}

function decodeRotation(value: CborValue): KnowledgeKeyRotationRecordV1 {
  const record = asRecord(value);
  return {
    version: asNumber(record.version) as 1,
    kind: asString(record.kind) as 'key-rotation',
    issuer: asString(record.issuer),
    issuerKeyId: asString(record.issuerKeyId),
    principal: asString(record.principal),
    keyId: asString(record.keyId),
    algorithm: asString(record.algorithm),
    publicKey: asBytes(record.publicKey),
    notBefore: asNumber(record.notBefore),
    ...(record.notAfter === undefined
      ? {}
      : { notAfter: asNumber(record.notAfter) }),
    ...(record.previousKeyId === undefined
      ? {}
      : { previousKeyId: asString(record.previousKeyId) }),
    ...(record.revokedAt === undefined
      ? {}
      : { revokedAt: asNumber(record.revokedAt) }),
    issuedAt: asNumber(record.issuedAt),
    expiresAt: asNumber(record.expiresAt),
    signature: asBytes(record.signature),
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
    publicKey: record.publicKey.slice(),
    signature: record.signature.slice(),
  };
}

function asRecord(value: CborValue): Record<string, CborValue> {
  if (!isPlainRecord(value))
    throw new Error('Expected V5 authority keyring map.');
  return value as Record<string, CborValue>;
}
function asArray(value: CborValue | undefined): CborValue[] {
  if (!isArraySafe(value))
    throw new Error('Expected V5 authority keyring array.');
  return value as CborValue[];
}
function asString(value: CborValue | undefined): string {
  if (typeof value !== 'string')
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
  const copy = copyIntrinsicUint8Array(value);
  if (!copy) throw new Error('Expected V5 authority keyring bytes.');
  return copy;
}
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}
