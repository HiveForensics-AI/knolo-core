import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function snapshotKey(key: unknown): KnowledgeAuthorityKeyV1 {
  if (!isPlainObject(key)) throw new Error('Malformed V5 authority key.');
  const publicKey = copyNonDetachedUint8Array(ownField(key, 'publicKey'));
  if (!publicKey || publicKey.length === 0) {
    throw new Error('Malformed V5 authority key.');
  }
  const notBefore = ownField(key, 'notBefore');
  const notAfter = ownField(key, 'notAfter');
  const revokedAt = ownField(key, 'revokedAt');
  const snapped: KnowledgeAuthorityKeyV1 = {
    version: ownField(key, 'version') as 1,
    principal: ownField(key, 'principal') as string,
    keyId: ownField(key, 'keyId') as string,
    algorithm: ownField(key, 'algorithm') as string,
    publicKey,
    ...(notBefore === undefined ? {} : { notBefore: notBefore as number }),
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
  };
  validateKey(snapped);
  return snapped;
}

function snapshotRotation(record: unknown): KnowledgeKeyRotationRecordV1 {
  if (!isPlainObject(record)) throw new Error('Malformed V5 key rotation.');
  const publicKey = copyNonDetachedUint8Array(ownField(record, 'publicKey'));
  const signature = copyNonDetachedUint8Array(ownField(record, 'signature'));
  if (
    !publicKey ||
    publicKey.length === 0 ||
    !signature ||
    signature.length === 0
  ) {
    throw new Error('Malformed V5 key rotation.');
  }
  const previousKeyId = ownField(record, 'previousKeyId');
  const notAfter = ownField(record, 'notAfter');
  const revokedAt = ownField(record, 'revokedAt');
  const snapped: KnowledgeKeyRotationRecordV1 = {
    version: ownField(record, 'version') as 1,
    kind: ownField(record, 'kind') as 'key-rotation',
    issuer: ownField(record, 'issuer') as string,
    issuerKeyId: ownField(record, 'issuerKeyId') as string,
    principal: ownField(record, 'principal') as string,
    ...(previousKeyId === undefined
      ? {}
      : { previousKeyId: previousKeyId as string }),
    keyId: ownField(record, 'keyId') as string,
    algorithm: ownField(record, 'algorithm') as string,
    publicKey,
    notBefore: ownField(record, 'notBefore') as number,
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
    issuedAt: ownField(record, 'issuedAt') as number,
    expiresAt: ownField(record, 'expiresAt') as number,
    signature,
  };
  validateRotation(snapped);
  return snapped;
}

function snapshotKeyring(keyring: unknown): KnowledgeAuthorityKeyringV1 {
  if (!isPlainObject(keyring)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const rawKeys = ownField(keyring, 'keys');
  const rawRotations = ownField(keyring, 'rotations');
  if (!Array.isArray(rawKeys) || !Array.isArray(rawRotations)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const keys: KnowledgeAuthorityKeyV1[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawKeys, i)) {
      throw new Error('Malformed V5 authority key.');
    }
    keys.push(snapshotKey(rawKeys[i]));
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  for (let i = 0; i < rawRotations.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawRotations, i)) {
      throw new Error('Malformed V5 key rotation.');
    }
    rotations.push(snapshotRotation(rawRotations[i]));
  }
  const snapped: KnowledgeAuthorityKeyringV1 = {
    version: ownField(keyring, 'version') as 1,
    sequence: ownField(keyring, 'sequence') as number,
    keys,
    rotations,
  };
  validateKeyring(snapped);
  return snapped;
}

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
    keyRotationRootV1(record)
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
  const snappedBytes = copyNonDetachedUint8Array(bytes);
  if (!snappedBytes) throw new Error('Expected V5 authority keyring bytes.');
  const value = asRecord(decodeCanonicalCbor(snappedBytes));
  const keyring: KnowledgeAuthorityKeyringV1 = {
    version: asNumber(value.version) as 1,
    sequence: asNumber(value.sequence),
    keys: asArray(value.keys).map(decodeKey),
    rotations: asArray(value.rotations).map(decodeRotation),
  };
  validateKeyring(keyring);
  if (!bytesEqual(serializeAuthorityKeyringV1(keyring), snappedBytes))
    throw new Error('Non-canonical V5 authority keyring.');
  return keyring;
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  if (!isPlainObject(options))
    throw new Error('V5 key rotation options are invalid.');
  const now = ownField(options, 'now');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('V5 key rotation options are invalid.');
  }
  if (
    !isNonNegativeSafeInteger(now) ||
    snappedRecord.issuedAt > now ||
    now >= snappedRecord.expiresAt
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
    !isKeyValidAt(issuerKey, now)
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
  const resolvedKey = copyNonDetachedUint8Array(
    resolveKey(
      snappedRecord.issuer,
      snappedRecord.algorithm,
      snappedRecord.issuerKeyId
    )
  );
  if (
    !resolvedKey ||
    !bytesEqual(resolvedKey, issuerKey.publicKey) ||
    verifySignature(
      snappedRecord.algorithm,
      resolvedKey,
      canonicalCbor(rotationToCbor(snappedRecord, false)),
      snappedRecord.signature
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
  if (!isPlainObject(options))
    throw new Error('V5 key rotation options are invalid.');
  const now = ownField(options, 'now');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('V5 key rotation options are invalid.');
  }
  if (
    !isNonNegativeSafeInteger(now) ||
    snappedRecord.issuedAt > now ||
    now >= snappedRecord.expiresAt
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
    !isKeyValidAt(issuerKey, now)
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
  const resolvedKey = copyNonDetachedUint8Array(
    resolveKey(
      snappedRecord.issuer,
      snappedRecord.algorithm,
      snappedRecord.issuerKeyId
    )
  );
  if (
    !resolvedKey ||
    !bytesEqual(resolvedKey, issuerKey.publicKey) ||
    (await verifySignature(
      snappedRecord.algorithm,
      resolvedKey,
      canonicalCbor(rotationToCbor(snappedRecord, false)),
      snappedRecord.signature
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
  const recordRoot = keyRotationRootV1(snappedRecord);
  if (
    snappedKeyring.rotations.some(
      (existing) => keyRotationRootV1(existing) === recordRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  verifyKnowledgeKeyRotationV5(snappedKeyring, snappedRecord, options);
  return applyVerifiedKeyRotation(snappedKeyring, snappedRecord);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const snappedKeyring = snapshotKeyring(keyring);
  const snappedRecord = snapshotRotation(record);
  const recordRoot = keyRotationRootV1(snappedRecord);
  if (
    snappedKeyring.rotations.some(
      (existing) => keyRotationRootV1(existing) === recordRoot
    )
  )
    throw new Error('V5 key rotation is already present.');
  await verifyKnowledgeKeyRotationV5Async(
    snappedKeyring,
    snappedRecord,
    options
  );
  return applyVerifiedKeyRotation(snappedKeyring, snappedRecord);
}

function applyVerifiedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1
): KnowledgeAuthorityKeyringV1 {
  if (
    keyring.rotations.some(
      (existing) => keyRotationRootV1(existing) === keyRotationRootV1(record)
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

function validateKeyring(keyring: KnowledgeAuthorityKeyringV1): void {
  if (
    !keyring ||
    typeof keyring !== 'object' ||
    keyring.version !== 1 ||
    !isNonNegativeSafeInteger(keyring.sequence) ||
    !Array.isArray(keyring.keys) ||
    !Array.isArray(keyring.rotations)
  )
    throw new Error('Malformed V5 authority keyring.');
  const ids = new Set<string>();
  for (const key of keyring.keys) {
    validateKey(key);
    const id = `${key.principal}\0${key.keyId}`;
    if (ids.has(id)) throw new Error('Duplicate V5 authority key.');
    ids.add(id);
  }
  const rotationRoots = new Set<string>();
  for (const record of keyring.rotations) {
    validateRotation(record);
    const root = keyRotationRootV1(record);
    if (rotationRoots.has(root)) throw new Error('Duplicate V5 key rotation.');
    rotationRoots.add(root);
  }
  if (keyring.sequence < keyring.rotations.length)
    throw new Error(
      'V5 authority keyring sequence is behind its rotation history.'
    );
}

function validateKey(key: KnowledgeAuthorityKeyV1): void {
  const pub = copyNonDetachedUint8Array(key.publicKey);
  if (
    key.version !== 1 ||
    typeof key.principal !== 'string' ||
    !key.principal ||
    typeof key.keyId !== 'string' ||
    !key.keyId ||
    typeof key.algorithm !== 'string' ||
    !key.algorithm ||
    !pub ||
    pub.length === 0
  )
    throw new Error('Malformed V5 authority key.');
  if (key.notBefore !== undefined && !isNonNegativeSafeInteger(key.notBefore))
    throw new Error('Invalid V5 authority key notBefore.');
  if (
    key.notAfter !== undefined &&
    (!isNonNegativeSafeInteger(key.notAfter) ||
      (key.notBefore !== undefined && key.notAfter <= key.notBefore))
  )
    throw new Error('Invalid V5 authority key notAfter.');
  if (key.revokedAt !== undefined && !isNonNegativeSafeInteger(key.revokedAt))
    throw new Error('Invalid V5 authority key revokedAt.');
}

function validateRotation(record: KnowledgeKeyRotationRecordV1): void {
  const pub = copyNonDetachedUint8Array(record.publicKey);
  const sig = copyNonDetachedUint8Array(record.signature);
  if (
    record.version !== 1 ||
    record.kind !== 'key-rotation' ||
    typeof record.issuer !== 'string' ||
    !record.issuer ||
    typeof record.issuerKeyId !== 'string' ||
    !record.issuerKeyId ||
    typeof record.principal !== 'string' ||
    !record.principal ||
    typeof record.keyId !== 'string' ||
    !record.keyId ||
    typeof record.algorithm !== 'string' ||
    !record.algorithm ||
    !pub ||
    pub.length === 0 ||
    !sig ||
    sig.length === 0
  )
    throw new Error('Malformed V5 key rotation.');
  for (const value of [record.notBefore, record.issuedAt, record.expiresAt])
    if (!isNonNegativeSafeInteger(value))
      throw new Error('Invalid V5 key rotation time.');
  if (
    record.issuedAt > record.expiresAt ||
    record.notBefore < record.issuedAt ||
    record.notBefore >= record.expiresAt
  )
    throw new Error('Invalid V5 key rotation validity window.');
  if (
    record.notAfter !== undefined &&
    (!isNonNegativeSafeInteger(record.notAfter) ||
      record.notAfter <= record.notBefore)
  )
    throw new Error('Invalid V5 key rotation notAfter.');
  if (
    record.revokedAt !== undefined &&
    (!isNonNegativeSafeInteger(record.revokedAt) ||
      record.revokedAt < record.notBefore)
  )
    throw new Error('Invalid V5 key rotation revokedAt.');
  if (
    record.previousKeyId !== undefined &&
    (typeof record.previousKeyId !== 'string' ||
      !record.previousKeyId ||
      record.previousKeyId === record.keyId)
  )
    throw new Error('Invalid V5 key rotation predecessor.');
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
  if (!isPlainObject(value))
    throw new Error('Expected V5 authority keyring map.');
  return value as Record<string, CborValue>;
}
function asArray(value: CborValue | undefined): CborValue[] {
  if (!Array.isArray(value))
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
