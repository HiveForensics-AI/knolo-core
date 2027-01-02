import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import { getTextEncoder } from './utils/utf8.js';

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
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
};

export type KnowledgeKeyRotationAsyncVerificationOptionsV1 = Omit<KnowledgeKeyRotationVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

export function authorityKeyPayloadV1(key: KnowledgeAuthorityKeyV1): Uint8Array {
  validateKey(key);
  return canonicalCbor(keyToCbor(key));
}

export function keyRotationPayloadV1(record: KnowledgeKeyRotationRecordV1): Uint8Array {
  validateRotation(record);
  return canonicalCbor(rotationToCbor(record, false));
}

type OwnedKeyringIndex = {
  keysById: Map<string, KnowledgeAuthorityKeyV1>;
  rotationRoots: Set<Digest>;
  rotationRootList: Digest[];
};

// Keyrings held internally by DurableAuthorityKeyringStoreV5. Each was verified
// when admitted and callers only receive cloned copies, so repeated rotations
// do not re-hash earlier rotation records.
const ownedKeyrings = new WeakMap<
  KnowledgeAuthorityKeyringV1,
  OwnedKeyringIndex
>();

function keyMapId(principal: string, keyId: string): string {
  return `${principal.length}:${principal}:${keyId}`;
}

function keyRotationRootFromPayload(
  payload: Uint8Array,
  signature: Uint8Array
): Digest {
  return digestDomain(
    'key-rotation',
    canonicalCbor({
      payload,
      signature,
    } as unknown as CborValue)
  );
}

function encodeAuthorityKeyringCbor(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  return canonicalCbor({
    keys: [...keyring.keys].sort(compareKeys).map(keyToCbor),
    rotations: keyring.rotations.map((record) => rotationToCbor(record, true)),
    sequence: keyring.sequence,
    version: keyring.version,
  } as unknown as CborValue);
}

/** Internal, for DurableAuthorityKeyringStoreV5: register an already-isolated verified keyring. */
export function ownAuthorityKeyringV1(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  const index = validateKeyringAndIndex(keyring);
  ownedKeyrings.set(keyring, index);
  return keyring;
}

/** Internal, for DurableAuthorityKeyringStoreV5: apply a rotation to an owned keyring without re-hashing history. */
export function applyOwnedKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): KnowledgeAuthorityKeyringV1 {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  validateRotation(record);
  const payload = canonicalCbor(rotationToCbor(record, false));
  const recordRoot = keyRotationRootFromPayload(payload, record.signature);
  if (index.rotationRoots.has(recordRoot)) {
    throw new Error('V5 key rotation is already present.');
  }
  verifyRotationAgainstIndex(index, record, payload, options);
  return buildOwnedNextKeyring(keyring, index, record, recordRoot);
}

/** Internal, for DurableAuthorityKeyringStoreV5: async counterpart of applyOwnedKnowledgeKeyRotationV5. */
export async function applyOwnedKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  const initialRotationCount = keyring.rotations.length;
  const initialKeyCount = keyring.keys.length;
  validateRotation(record);
  const snapshot = cloneRotation(record);
  const payload = canonicalCbor(rotationToCbor(snapshot, false));
  const recordRoot = keyRotationRootFromPayload(payload, snapshot.signature);
  if (index.rotationRoots.has(recordRoot)) {
    throw new Error('V5 key rotation is already present.');
  }
  await verifyRotationAgainstIndexAsync(index, snapshot, payload, options);
  if (
    keyring.rotations.length !== initialRotationCount ||
    keyring.keys.length !== initialKeyCount
  ) {
    assertNotDuplicateInKeyring(keyring, snapshot, recordRoot);
    return ownAuthorityKeyringV1(applyVerifiedKeyRotation(keyring, snapshot));
  }
  return buildOwnedNextKeyring(keyring, index, snapshot, recordRoot);
}

export function keyRotationRootV1(record: KnowledgeKeyRotationRecordV1): Digest {
  return keyRotationRootFromPayload(
    keyRotationPayloadV1(record),
    record.signature
  );
}

export function authorityKeyringRootV1(
  keyring: KnowledgeAuthorityKeyringV1
): Digest {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  const keys = [...keyring.keys]
    .sort(compareKeys)
    .map((key) => canonicalCbor(keyToCbor(key)));
  return digestDomain(
    'authority-keyring',
    canonicalCbor({
      keys,
      rotations: index.rotationRootList,
      sequence: keyring.sequence,
      version: keyring.version,
    } as unknown as CborValue)
  );
}

export function serializeAuthorityKeyringV1(
  keyring: KnowledgeAuthorityKeyringV1
): Uint8Array {
  if (!ownedKeyrings.has(keyring)) validateKeyringAndIndex(keyring);
  return encodeAuthorityKeyringCbor(keyring);
}

export function deserializeAuthorityKeyringV1(
  bytes: Uint8Array
): KnowledgeAuthorityKeyringV1 {
  const value = asRecord(decodeCanonicalCbor(bytes));
  const keyring: KnowledgeAuthorityKeyringV1 = {
    version: asNumber(value.version) as 1,
    sequence: asNumber(value.sequence),
    keys: asArray(value.keys).map(decodeKey),
    rotations: asArray(value.rotations).map(decodeRotation),
  };
  validateKeyringAndIndex(keyring);
  if (!bytesEqual(encodeAuthorityKeyringCbor(keyring), bytes)) {
    throw new Error('Non-canonical V5 authority keyring.');
  }
  return keyring;
}

function assertNotDuplicateInKeyring(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  recordRoot: Digest
): void {
  if (
    keyring.rotations.some(
      (existing) => keyRotationRootV1(existing) === recordRoot
    )
  ) {
    throw new Error('V5 key rotation is already present.');
  }
  if (
    keyring.keys.some(
      (key) => key.principal === record.principal && key.keyId === record.keyId
    )
  ) {
    throw new Error('V5 key rotation key ID already exists.');
  }
}

function verifyRotationAgainstIndex(
  index: OwnedKeyringIndex,
  record: KnowledgeKeyRotationRecordV1,
  payload: Uint8Array,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  if (
    !isNonNegativeSafeInteger(options.now) ||
    record.issuedAt > options.now ||
    options.now >= record.expiresAt
  ) {
    throw new Error('V5 key rotation is outside its validity window.');
  }
  const issuerKey = index.keysById.get(
    keyMapId(record.issuer, record.issuerKeyId)
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== record.algorithm ||
    !isKeyValidAt(issuerKey, record.issuedAt) ||
    !isKeyValidAt(issuerKey, options.now)
  ) {
    throw new Error('V5 key rotation issuer key is unavailable.');
  }
  if (record.previousKeyId !== undefined) {
    const previous = index.keysById.get(
      keyMapId(record.principal, record.previousKeyId)
    );
    if (
      !previous ||
      previous.algorithm !== record.algorithm ||
      record.notBefore < (previous.notBefore ?? 0)
    ) {
      throw new Error('V5 key rotation predecessor is invalid.');
    }
  }
  if (index.keysById.has(keyMapId(record.principal, record.keyId))) {
    throw new Error('V5 key rotation key ID already exists.');
  }
  const key = options.resolveKey(
    record.issuer,
    record.algorithm,
    record.issuerKeyId
  );
  if (
    !(key instanceof Uint8Array) ||
    !bytesEqual(key, issuerKey.publicKey) ||
    options.verifySignature(record.algorithm, key, payload, record.signature) !==
      true
  ) {
    throw new Error('V5 key rotation signature verification failed.');
  }
}

async function verifyRotationAgainstIndexAsync(
  index: OwnedKeyringIndex,
  record: KnowledgeKeyRotationRecordV1,
  payload: Uint8Array,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<void> {
  if (
    !isNonNegativeSafeInteger(options.now) ||
    record.issuedAt > options.now ||
    options.now >= record.expiresAt
  ) {
    throw new Error('V5 key rotation is outside its validity window.');
  }
  const issuerKey = index.keysById.get(
    keyMapId(record.issuer, record.issuerKeyId)
  );
  if (
    !issuerKey ||
    issuerKey.algorithm !== record.algorithm ||
    !isKeyValidAt(issuerKey, record.issuedAt) ||
    !isKeyValidAt(issuerKey, options.now)
  ) {
    throw new Error('V5 key rotation issuer key is unavailable.');
  }
  if (record.previousKeyId !== undefined) {
    const previous = index.keysById.get(
      keyMapId(record.principal, record.previousKeyId)
    );
    if (
      !previous ||
      previous.algorithm !== record.algorithm ||
      record.notBefore < (previous.notBefore ?? 0)
    ) {
      throw new Error('V5 key rotation predecessor is invalid.');
    }
  }
  if (index.keysById.has(keyMapId(record.principal, record.keyId))) {
    throw new Error('V5 key rotation key ID already exists.');
  }
  const key = options.resolveKey(
    record.issuer,
    record.algorithm,
    record.issuerKeyId
  );
  if (
    !(key instanceof Uint8Array) ||
    !bytesEqual(key, issuerKey.publicKey) ||
    (await options.verifySignature(
      record.algorithm,
      key,
      payload,
      record.signature
    )) !== true
  ) {
    throw new Error('V5 key rotation signature verification failed.');
  }
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): void {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  validateRotation(record);
  const payload = canonicalCbor(rotationToCbor(record, false));
  verifyRotationAgainstIndex(index, record, payload, options);
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<void> {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  validateRotation(record);
  const snapshot = cloneRotation(record);
  const payload = canonicalCbor(rotationToCbor(snapshot, false));
  await verifyRotationAgainstIndexAsync(index, snapshot, payload, options);
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1
): KnowledgeAuthorityKeyringV1 {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  validateRotation(record);
  const payload = canonicalCbor(rotationToCbor(record, false));
  const recordRoot = keyRotationRootFromPayload(payload, record.signature);
  if (index.rotationRoots.has(recordRoot)) {
    throw new Error('V5 key rotation is already present.');
  }
  verifyRotationAgainstIndex(index, record, payload, options);
  return applyVerifiedKeyRotation(keyring, record);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityKeyringV1> {
  const index = ownedKeyrings.get(keyring) ?? validateKeyringAndIndex(keyring);
  validateRotation(record);
  const snapshot = cloneRotation(record);
  const payload = canonicalCbor(rotationToCbor(snapshot, false));
  const recordRoot = keyRotationRootFromPayload(payload, snapshot.signature);
  if (index.rotationRoots.has(recordRoot)) {
    throw new Error('V5 key rotation is already present.');
  }
  await verifyRotationAgainstIndexAsync(index, snapshot, payload, options);
  // Guard against caller-side keyring mutation across await verifySignature().
  assertNotDuplicateInKeyring(keyring, snapshot, recordRoot);
  return applyVerifiedKeyRotation(keyring, snapshot);
}

function applyVerifiedKeyRotation(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1
): KnowledgeAuthorityKeyringV1 {
  const keys = keyring.keys.map((key) => ({
    ...key,
    publicKey: new Uint8Array(key.publicKey),
  }));
  if (record.previousKeyId !== undefined) {
    const previous = keys.find(
      (key) =>
        key.principal === record.principal &&
        key.keyId === record.previousKeyId
    );
    // The predecessor stops at the new key's notBefore. A later scheduled
    // revocation must not keep the rotated-away key usable past the rotation.
    if (
      previous &&
      (previous.revokedAt === undefined || previous.revokedAt > record.notBefore)
    ) {
      previous.revokedAt = record.notBefore;
    }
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

function buildOwnedNextKeyring(
  keyring: KnowledgeAuthorityKeyringV1,
  index: OwnedKeyringIndex,
  record: KnowledgeKeyRotationRecordV1,
  recordRoot: Digest
): KnowledgeAuthorityKeyringV1 {
  const next = applyVerifiedKeyRotation(keyring, record);
  const nextKeysById = new Map<string, KnowledgeAuthorityKeyV1>();
  for (const key of next.keys) {
    nextKeysById.set(keyMapId(key.principal, key.keyId), key);
  }
  const nextRotationRoots = new Set<Digest>(index.rotationRoots);
  nextRotationRoots.add(recordRoot);
  const nextRotationRootList = [...index.rotationRootList, recordRoot];
  ownedKeyrings.set(next, {
    keysById: nextKeysById,
    rotationRoots: nextRotationRoots,
    rotationRootList: nextRotationRootList,
  });
  return next;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function validateKeyringAndIndex(
  keyring: KnowledgeAuthorityKeyringV1
): OwnedKeyringIndex {
  let validKeyring = false;
  try {
    validKeyring =
      Boolean(keyring) &&
      typeof keyring === 'object' &&
      keyring.version === 1 &&
      isNonNegativeSafeInteger(keyring.sequence) &&
      isArraySafe(keyring.keys) &&
      isArraySafe(keyring.rotations);
  } catch {
    validKeyring = false;
  }
  if (!validKeyring) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const keysById = new Map<string, KnowledgeAuthorityKeyV1>();
  for (const key of keyring.keys) {
    validateKey(key);
    const id = keyMapId(key.principal, key.keyId);
    if (keysById.has(id)) throw new Error('Duplicate V5 authority key.');
    keysById.set(id, key);
  }
  const rotationRoots = new Set<Digest>();
  const rotationRootList: Digest[] = [];
  for (const record of keyring.rotations) {
    validateRotation(record);
    const payload = canonicalCbor(rotationToCbor(record, false));
    const root = keyRotationRootFromPayload(payload, record.signature);
    if (rotationRoots.has(root)) throw new Error('Duplicate V5 key rotation.');
    rotationRoots.add(root);
    rotationRootList.push(root);
  }
  if (keyring.sequence < keyring.rotations.length) {
    throw new Error(
      'V5 authority keyring sequence is behind its rotation history.'
    );
  }
  return { keysById, rotationRoots, rotationRootList };
}

function validateKey(key: KnowledgeAuthorityKeyV1): void {
  if (key.version !== 1 || typeof key.principal !== 'string' || !key.principal || typeof key.keyId !== 'string' || !key.keyId || typeof key.algorithm !== 'string' || !key.algorithm || !(key.publicKey instanceof Uint8Array) || key.publicKey.length === 0) throw new Error('Malformed V5 authority key.');
  if (key.notBefore !== undefined && !isNonNegativeSafeInteger(key.notBefore)) throw new Error('Invalid V5 authority key notBefore.');
  if (key.notAfter !== undefined && (!isNonNegativeSafeInteger(key.notAfter) || (key.notBefore !== undefined && key.notAfter <= key.notBefore))) throw new Error('Invalid V5 authority key notAfter.');
  if (key.revokedAt !== undefined && !isNonNegativeSafeInteger(key.revokedAt)) throw new Error('Invalid V5 authority key revokedAt.');
}

function validateRotation(record: KnowledgeKeyRotationRecordV1): void {
  if (record.version !== 1 || record.kind !== 'key-rotation' || typeof record.issuer !== 'string' || !record.issuer || typeof record.issuerKeyId !== 'string' || !record.issuerKeyId || typeof record.principal !== 'string' || !record.principal || typeof record.keyId !== 'string' || !record.keyId || typeof record.algorithm !== 'string' || !record.algorithm || !(record.publicKey instanceof Uint8Array) || record.publicKey.length === 0 || !(record.signature instanceof Uint8Array) || record.signature.length === 0) throw new Error('Malformed V5 key rotation.');
  for (const value of [record.notBefore, record.issuedAt, record.expiresAt]) if (!isNonNegativeSafeInteger(value)) throw new Error('Invalid V5 key rotation time.');
  if (record.issuedAt > record.expiresAt || record.notBefore < record.issuedAt || record.notBefore >= record.expiresAt) throw new Error('Invalid V5 key rotation validity window.');
  if (record.notAfter !== undefined && (!isNonNegativeSafeInteger(record.notAfter) || record.notAfter <= record.notBefore)) throw new Error('Invalid V5 key rotation notAfter.');
  if (record.revokedAt !== undefined && (!isNonNegativeSafeInteger(record.revokedAt) || record.revokedAt < record.notBefore)) throw new Error('Invalid V5 key rotation revokedAt.');
  if (record.previousKeyId !== undefined && (typeof record.previousKeyId !== 'string' || !record.previousKeyId || record.previousKeyId === record.keyId)) throw new Error('Invalid V5 key rotation predecessor.');
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function isKeyValidAt(key: KnowledgeAuthorityKeyV1, at: number): boolean {
  return (key.notBefore === undefined || key.notBefore <= at) && (key.notAfter === undefined || at < key.notAfter) && (key.revokedAt === undefined || at < key.revokedAt);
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

function rotationToCbor(record: KnowledgeKeyRotationRecordV1, includeSignature: boolean): CborValue {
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
    ...(record.previousKeyId === undefined ? {} : { previousKeyId: record.previousKeyId }),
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
    ...(record.notBefore === undefined ? {} : { notBefore: asNumber(record.notBefore) }),
    ...(record.notAfter === undefined ? {} : { notAfter: asNumber(record.notAfter) }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: asNumber(record.revokedAt) }),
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
    ...(record.notAfter === undefined ? {} : { notAfter: asNumber(record.notAfter) }),
    ...(record.previousKeyId === undefined ? {} : { previousKeyId: asString(record.previousKeyId) }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: asNumber(record.revokedAt) }),
    issuedAt: asNumber(record.issuedAt),
    expiresAt: asNumber(record.expiresAt),
    signature: asBytes(record.signature),
  };
}

function compareKeys(left: KnowledgeAuthorityKeyV1, right: KnowledgeAuthorityKeyV1): number {
  const enc = getTextEncoder();
  const leftBytes = enc.encode(`${left.principal}\0${left.keyId}`);
  const rightBytes = enc.encode(`${right.principal}\0${right.keyId}`);
  for (let i = 0; i < Math.min(leftBytes.length, rightBytes.length); i++) if (leftBytes[i] !== rightBytes[i]) return leftBytes[i] - rightBytes[i];
  return leftBytes.length - rightBytes.length;
}

function cloneRotation(record: KnowledgeKeyRotationRecordV1): KnowledgeKeyRotationRecordV1 {
  return { ...record, publicKey: new Uint8Array(record.publicKey), signature: new Uint8Array(record.signature) };
}

function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || isArraySafe(value) || value instanceof Uint8Array) throw new Error('Expected V5 authority keyring map.'); return value as Record<string, CborValue>; }
function asArray(value: CborValue | undefined): CborValue[] { if (!isArraySafe(value)) throw new Error('Expected V5 authority keyring array.'); return value; }
function asString(value: CborValue | undefined): string { if (typeof value !== 'string') throw new Error('Expected V5 authority keyring text.'); return value; }
function asNumber(value: CborValue | undefined): number { if (typeof value !== 'number' && typeof value !== 'bigint') throw new Error('Expected V5 authority keyring integer.'); const number = Number(value); if (!Number.isSafeInteger(number)) throw new Error('V5 authority keyring integer exceeds safe range.'); return number; }
function asBytes(value: CborValue | undefined): Uint8Array { if (!(value instanceof Uint8Array)) throw new Error('Expected V5 authority keyring bytes.'); return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
