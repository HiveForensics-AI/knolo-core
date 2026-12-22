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

export function authorityKeyPayloadV1(
  key: KnowledgeAuthorityKeyV1
): Uint8Array {
  return canonicalCbor(keyToCbor(snapshotKey(key)));
}

export function keyRotationPayloadV1(
  record: KnowledgeKeyRotationRecordV1
): Uint8Array {
  return canonicalCbor(rotationToCbor(snapshotRotation(record), false));
}

export function keyRotationRootV1(
  record: KnowledgeKeyRotationRecordV1
): Digest {
  return rotationRootFromSnapshot(snapshotRotation(record));
}

export function authorityKeyringRootV1(
  keyring: KnowledgeAuthorityKeyringV1
): Digest {
  const snap = snapshotKeyring(keyring);
  const keys = [...snap.keys]
    .sort(compareKeys)
    .map((key) => canonicalCbor(keyToCbor(key)));
  const rotations = snap.rotations.map((record) =>
    rotationRootFromSnapshot(record)
  );
  return digestDomain(
    'authority-keyring',
    canonicalCbor({
      keys,
      rotations,
      sequence: snap.sequence,
      version: snap.version,
    } as unknown as CborValue)
  );
}

export function serializeAuthorityKeyringV1(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  return serializeSnapshottedKeyring(snapshotKeyring(keyring));
}

export function deserializeAuthorityKeyringV1(
  bytes: Uint8Array
): KnowledgeAuthorityKeyringV1 {
  const rawBytes = copyNonDetachedBytes(bytes);
  if (!rawBytes) throw new Error('Expected V5 authority keyring bytes.');
  const value = asRecord(decodeCanonicalCbor(rawBytes));
  const keyring = snapshotKeyring({
    version: asNumber(ownField(value, 'version')) as 1,
    sequence: asNumber(ownField(value, 'sequence')),
    keys: asArray(ownField(value, 'keys')).map(decodeKey),
    rotations: asArray(ownField(value, 'rotations')).map(decodeRotation),
  });
  if (!bytesEqual(serializeSnapshottedKeyring(keyring), rawBytes))
    throw new Error('Non-canonical V5 authority keyring.');
  return keyring;
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  const keyringSnap = snapshotKeyring(keyring);
  const recordSnap = snapshotRotation(record);
  const opts = snapshotVerificationOptions(options);
  verifySnapshottedKeyRotation(keyringSnap, recordSnap, opts);
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<void> {
  const keyringSnap = snapshotKeyring(keyring);
  const recordSnap = snapshotRotation(record);
  const opts = snapshotVerificationOptions(options);
  await verifySnapshottedKeyRotationAsync(keyringSnap, recordSnap, opts);
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): KnowledgeAuthorityKeyringV1 {
  const keyringSnap = snapshotKeyring(keyring);
  const recordSnap = snapshotRotation(record);
  const opts = snapshotVerificationOptions(options);
  const targetRoot = rotationRootFromSnapshot(recordSnap);
  if (
    keyringSnap.rotations.some(
      (existing) => rotationRootFromSnapshot(existing) === targetRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  verifySnapshottedKeyRotation(keyringSnap, recordSnap, opts);
  return applyVerifiedKeyRotation(keyringSnap, recordSnap);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const keyringSnap = snapshotKeyring(keyring);
  const recordSnap = snapshotRotation(record);
  const opts = snapshotVerificationOptions(options);
  const targetRoot = rotationRootFromSnapshot(recordSnap);
  if (
    keyringSnap.rotations.some(
      (existing) => rotationRootFromSnapshot(existing) === targetRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  await verifySnapshottedKeyRotationAsync(keyringSnap, recordSnap, opts);
  return applyVerifiedKeyRotation(keyringSnap, recordSnap);
}

type SnapshottedOptions = {
  now: unknown;
  resolveKey: unknown;
  verifySignature: unknown;
};

function verifyRotationPreconditions(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  opts: SnapshottedOptions
): KnowledgeAuthorityKeyV1 {
  if (
    !isNonNegativeSafeInteger(opts.now) ||
    record.issuedAt > opts.now ||
    opts.now >= record.expiresAt
  )
    throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = keyring.keys.find(
    (key) => key.principal === record.issuer && key.keyId === record.issuerKeyId
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== record.algorithm ||
    !isKeyValidAt(issuerKey, record.issuedAt) ||
    !isKeyValidAt(issuerKey, opts.now)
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
  return issuerKey;
}

function verifySnapshottedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  opts: SnapshottedOptions
): void {
  const issuerKey = verifyRotationPreconditions(keyring, record, opts);
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 key rotation signature verification failed.');
  const key = copyNonDetachedBytes(
    opts.resolveKey(record.issuer, record.algorithm, record.issuerKeyId)
  );
  if (
    !key ||
    !bytesEqual(key, issuerKey.publicKey) ||
    opts.verifySignature(
      record.algorithm,
      key,
      canonicalCbor(rotationToCbor(record, false)),
      Uint8Array.from(record.signature)
    ) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

async function verifySnapshottedKeyRotationAsync(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  opts: SnapshottedOptions
): Promise<void> {
  const issuerKey = verifyRotationPreconditions(keyring, record, opts);
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 key rotation signature verification failed.');
  const key = copyNonDetachedBytes(
    opts.resolveKey(record.issuer, record.algorithm, record.issuerKeyId)
  );
  if (
    !key ||
    !bytesEqual(key, issuerKey.publicKey) ||
    (await opts.verifySignature(
      record.algorithm,
      key,
      canonicalCbor(rotationToCbor(record, false)),
      Uint8Array.from(record.signature)
    )) !== true
  )
    throw new Error('V5 key rotation signature verification failed.');
}

function applyVerifiedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1
): KnowledgeAuthorityKeyringV1 {
  const targetRoot = rotationRootFromSnapshot(record);
  if (
    keyring.rotations.some(
      (existing) => rotationRootFromSnapshot(existing) === targetRoot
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
    publicKey: Uint8Array.from(key.publicKey),
  }));
  if (record.previousKeyId !== undefined) {
    const previous = keys.find(
      (key) =>
        key.principal === record.principal && key.keyId === record.previousKeyId
    );
    if (previous && previous.revokedAt === undefined)
      previous.revokedAt = record.notBefore;
  }
  keys.push({
    version: 1,
    principal: record.principal,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: Uint8Array.from(record.publicKey),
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
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLength =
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
]);

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}

function ownField<T = unknown>(
  value: Record<string, T>,
  key: string
): T | undefined {
  return hasOwn(value, key) ? value[key] : undefined;
}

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
    sharedArrayBufferByteLength,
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    // Reject own Symbol.toStringTag without invoking tag getters so built-ins
    // such as prototype-stripped Error or arguments cannot spoof '[object Object]'
    // on Node 20/22 where Error.isError is unavailable (no structuredClone).
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    const buffer = value.buffer;
    let isShared = false;
    if (sharedArrayBufferByteLength) {
      try {
        sharedArrayBufferByteLength.call(buffer);
        isShared = true;
      } catch {
        isShared = false;
      }
    }
    if (!isShared) {
      arrayBufferSlice.call(buffer, 0, 0);
    }
    return Uint8Array.from(value);
  } catch {
    return null;
  }
}

function snapshotVerificationOptions(raw: unknown): SnapshottedOptions {
  if (!isPlainObject(raw))
    throw new Error('V5 key rotation verification options must be an object.');
  return {
    now: ownField(raw, 'now'),
    resolveKey: ownField(raw, 'resolveKey'),
    verifySignature: ownField(raw, 'verifySignature'),
  };
}

function rotationRootFromSnapshot(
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

function serializeSnapshottedKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  return canonicalCbor({
    keys: [...keyring.keys].sort(compareKeys).map(keyToCbor),
    rotations: keyring.rotations.map((record) => rotationToCbor(record, true)),
    sequence: keyring.sequence,
    version: keyring.version,
  } as unknown as CborValue);
}

function snapshotKeyring(raw: unknown): KnowledgeAuthorityKeyringV1 {
  if (!isPlainObject(raw)) throw new Error('Malformed V5 authority keyring.');
  const version = ownField(raw, 'version');
  const sequence = ownField(raw, 'sequence');
  const rawKeys = ownField(raw, 'keys');
  const rawRotations = ownField(raw, 'rotations');
  if (
    version !== 1 ||
    !isNonNegativeSafeInteger(sequence) ||
    !Array.isArray(rawKeys) ||
    !Array.isArray(rawRotations)
  )
    throw new Error('Malformed V5 authority keyring.');
  const keys: KnowledgeAuthorityKeyV1[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!hasOwn(rawKeys, i)) throw new Error('Malformed V5 authority key.');
    const key = snapshotKey(rawKeys[i]);
    const id = `${key.principal.length}:${key.principal}:${key.keyId}`;
    if (ids.has(id)) throw new Error('Duplicate V5 authority key.');
    ids.add(id);
    keys.push(key);
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  const rotationRoots = new Set<string>();
  for (let i = 0; i < rawRotations.length; i += 1) {
    if (!hasOwn(rawRotations, i)) throw new Error('Malformed V5 key rotation.');
    const record = snapshotRotation(rawRotations[i]);
    const root = rotationRootFromSnapshot(record);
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

function snapshotKey(raw: unknown): KnowledgeAuthorityKeyV1 {
  if (!isPlainObject(raw)) throw new Error('Malformed V5 authority key.');
  const version = ownField(raw, 'version');
  const principal = ownField(raw, 'principal');
  const keyId = ownField(raw, 'keyId');
  const algorithm = ownField(raw, 'algorithm');
  const publicKey = copyNonDetachedBytes(ownField(raw, 'publicKey'));
  const notBefore = ownField(raw, 'notBefore');
  const notAfter = ownField(raw, 'notAfter');
  const revokedAt = ownField(raw, 'revokedAt');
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

function snapshotRotation(raw: unknown): KnowledgeKeyRotationRecordV1 {
  if (!isPlainObject(raw)) throw new Error('Malformed V5 key rotation.');
  const version = ownField(raw, 'version');
  const kind = ownField(raw, 'kind');
  const issuer = ownField(raw, 'issuer');
  const issuerKeyId = ownField(raw, 'issuerKeyId');
  const principal = ownField(raw, 'principal');
  const previousKeyId = ownField(raw, 'previousKeyId');
  const keyId = ownField(raw, 'keyId');
  const algorithm = ownField(raw, 'algorithm');
  const publicKey = copyNonDetachedBytes(ownField(raw, 'publicKey'));
  const signature = copyNonDetachedBytes(ownField(raw, 'signature'));
  const notBefore = ownField(raw, 'notBefore');
  const notAfter = ownField(raw, 'notAfter');
  const revokedAt = ownField(raw, 'revokedAt');
  const issuedAt = ownField(raw, 'issuedAt');
  const expiresAt = ownField(raw, 'expiresAt');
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
    publicKey: new Uint8Array(record.publicKey),
    signature: new Uint8Array(record.signature),
  };
}

function asRecord(value: CborValue): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  )
    throw new Error('Expected V5 authority keyring map.');
  return value as Record<string, CborValue>;
}
function asArray(value: CborValue | undefined): CborValue[] {
  if (!Array.isArray(value))
    throw new Error('Expected V5 authority keyring array.');
  for (let i = 0; i < value.length; i += 1)
    if (!hasOwn(value, i))
      throw new Error('Expected V5 authority keyring array.');
  return value;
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
  const copied = copyNonDetachedBytes(value);
  if (!copied) throw new Error('Expected V5 authority keyring bytes.');
  return copied;
}
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}
