import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import { copyNonDetachedUint8Array } from './utils/uint8_array.js';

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

export function keyRotationRootV1(record: KnowledgeKeyRotationRecordV1): Digest {
  return digestDomain('key-rotation', canonicalCbor({
    payload: keyRotationPayloadV1(record),
    signature: record.signature,
  } as unknown as CborValue));
}

export function authorityKeyringRootV1(keyring: KnowledgeAuthorityKeyringV1): Digest {
  validateKeyring(keyring);
  const keys = [...keyring.keys].sort(compareKeys).map((key) => authorityKeyPayloadV1(key));
  const rotations = keyring.rotations.map((record) => keyRotationRootV1(record));
  return digestDomain('authority-keyring', canonicalCbor({
    keys,
    rotations,
    sequence: keyring.sequence,
    version: keyring.version,
  } as unknown as CborValue));
}

export function serializeAuthorityKeyringV1(keyring: KnowledgeAuthorityKeyringV1): Uint8Array {
  validateKeyring(keyring);
  return canonicalCbor({
    keys: [...keyring.keys].sort(compareKeys).map(keyToCbor),
    rotations: keyring.rotations.map((record) => rotationToCbor(record, true)),
    sequence: keyring.sequence,
    version: keyring.version,
  } as unknown as CborValue);
}

export function deserializeAuthorityKeyringV1(bytes: Uint8Array): KnowledgeAuthorityKeyringV1 {
  const value = asRecord(decodeCanonicalCbor(bytes));
  const keyring: KnowledgeAuthorityKeyringV1 = {
    version: asNumber(value.version) as 1,
    sequence: asNumber(value.sequence),
    keys: asArray(value.keys).map(decodeKey),
    rotations: asArray(value.rotations).map(decodeRotation),
  };
  validateKeyring(keyring);
  if (!bytesEqual(serializeAuthorityKeyringV1(keyring), bytes)) throw new Error('Non-canonical V5 authority keyring.');
  return keyring;
}

export function verifyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1,
): void {
  validateKeyring(keyring);
  validateRotation(record);
  const issuerKey = findIssuerKey(keyring, record, options.now);
  if (record.previousKeyId !== undefined) {
    const previous = keyring.keys.find((key) => key.principal === record.principal && key.keyId === record.previousKeyId);
    if (!previous) throw predecessorError('The keyring has no key of the principal with previousKeyId.');
    if (previous.algorithm !== record.algorithm) throw predecessorError('The previous key has another algorithm than the record.');
    if (record.notBefore < (previous.notBefore ?? 0)) throw predecessorError('notBefore must not be earlier than notBefore of the previous key.');
  }
  if (keyring.keys.some((existing) => existing.principal === record.principal && existing.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const key = copyNonDetachedUint8Array(options.resolveKey(record.issuer, record.algorithm, record.issuerKeyId));
  if (!key || !bytesEqual(key, copyBytes(issuerKey.publicKey)) || options.verifySignature(record.algorithm, key, keyRotationPayloadV1(record), copyBytes(record.signature)) !== true) throw new Error('V5 key rotation signature verification failed.');
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1,
): Promise<void> {
  validateKeyring(keyring);
  validateRotation(record);
  const issuerKey = findIssuerKey(keyring, record, options.now);
  if (record.previousKeyId !== undefined) {
    const previous = keyring.keys.find((key) => key.principal === record.principal && key.keyId === record.previousKeyId);
    if (!previous) throw predecessorError('The keyring has no key of the principal with previousKeyId.');
    if (previous.algorithm !== record.algorithm) throw predecessorError('The previous key has another algorithm than the record.');
    if (record.notBefore < (previous.notBefore ?? 0)) throw predecessorError('notBefore must not be earlier than notBefore of the previous key.');
  }
  if (keyring.keys.some((existing) => existing.principal === record.principal && existing.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const key = copyNonDetachedUint8Array(options.resolveKey(record.issuer, record.algorithm, record.issuerKeyId));
  if (!key || !bytesEqual(key, copyBytes(issuerKey.publicKey)) || (await options.verifySignature(record.algorithm, key, keyRotationPayloadV1(record), copyBytes(record.signature))) !== true) throw new Error('V5 key rotation signature verification failed.');
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1,
): KnowledgeAuthorityKeyringV1 {
  if (hasRotation(keyring, record)) throw new Error('V5 key rotation is already present.');
  verifyKnowledgeKeyRotationV5(keyring, record, options);
  return applyVerifiedKeyRotation(keyring, record);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1,
): Promise<KnowledgeAuthorityKeyringV1> {
  if (hasRotation(keyring, record)) throw new Error('V5 key rotation is already present.');
  await verifyKnowledgeKeyRotationV5Async(keyring, record, options);
  return applyVerifiedKeyRotation(keyring, record);
}

/** Runs before the keyring is checked, so an error names the old rotation. */
function hasRotation(keyring: KnowledgeAuthorityKeyringV1, record: KnowledgeKeyRotationRecordV1): boolean {
  return keyring.rotations.some((existing, index) => {
    validateRotation(existing, `rotations[${index}]`);
    return keyRotationRootV1(existing) === keyRotationRootV1(record);
  });
}

function findIssuerKey(keyring: KnowledgeAuthorityKeyringV1, record: KnowledgeKeyRotationRecordV1, now: number): KnowledgeAuthorityKeyV1 {
  const { issuedAt, expiresAt } = record;
  const outside = 'V5 key rotation is outside its validity window.';
  if (!isNonNegativeSafeInteger(now)) throw new Error(`${outside} now ${TIME}`);
  if (issuedAt > now || now >= expiresAt) throw new Error(`${outside} It was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`);
  const key = keyring.keys.find((entry) => entry.principal === record.issuer && entry.keyId === record.issuerKeyId);
  const unavailable = 'V5 key rotation issuer key is unavailable.';
  if (!key) throw new Error(`${unavailable} The keyring has no key of the issuer with issuerKeyId.`);
  if (key.algorithm !== record.algorithm) throw new Error(`${unavailable} It has another algorithm than the record.`);
  if (!isKeyValidAt(key, issuedAt)) throw new Error(`${unavailable} It was not valid at issuedAt.`);
  if (!isKeyValidAt(key, now)) throw new Error(`${unavailable} It is not valid now, at ${now}.`);
  return key;
}

function predecessorError(reason: string): Error {
  return new Error(`V5 key rotation predecessor is invalid. ${reason}`);
}

function applyVerifiedKeyRotation(keyring: KnowledgeAuthorityKeyringV1, record: KnowledgeKeyRotationRecordV1): KnowledgeAuthorityKeyringV1 {
  if (keyring.rotations.some((existing) => keyRotationRootV1(existing) === keyRotationRootV1(record))) throw new Error('V5 key rotation is already present.');
  if (keyring.keys.some((key) => key.principal === record.principal && key.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const keys = keyring.keys.map((key) => ({ ...key, publicKey: copyBytes(key.publicKey) }));
  if (record.previousKeyId !== undefined) {
    const previous = keys.find((key) => key.principal === record.principal && key.keyId === record.previousKeyId);
    // The predecessor stops at the new key's notBefore. A later scheduled
    // revocation must not keep the rotated-away key usable past the rotation.
    if (previous && (previous.revokedAt === undefined || previous.revokedAt > record.notBefore)) previous.revokedAt = record.notBefore;
  }
  keys.push({
    version: 1,
    principal: record.principal,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: copyBytes(record.publicKey),
    ...(record.notBefore === undefined ? {} : { notBefore: record.notBefore }),
    ...(record.notAfter === undefined ? {} : { notAfter: record.notAfter }),
    ...(record.revokedAt === undefined ? {} : { revokedAt: record.revokedAt }),
  });
  return { version: 1, sequence: keyring.sequence + 1, keys, rotations: [...keyring.rotations, cloneRotation(record)] };
}

const TEXT = 'must be a non-empty string.';
const BYTES = 'must be a Uint8Array that is not empty.';
const TIME = `must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`;

function validateKeyring(keyring: KnowledgeAuthorityKeyringV1): void {
  const malformed = (reason: string): Error => new Error(`Malformed V5 authority keyring. ${reason}`);
  if (!keyring || typeof keyring !== 'object') throw malformed('It must be an object.');
  if (keyring.version !== 1) throw malformed('version must be 1.');
  if (!isNonNegativeSafeInteger(keyring.sequence)) throw malformed(`sequence ${TIME}`);
  if (!Array.isArray(keyring.keys)) throw malformed('keys must be an array.');
  if (!Array.isArray(keyring.rotations)) throw malformed('rotations must be an array.');
  const ids = new Set<string>();
  for (const [index, key] of keyring.keys.entries()) {
    validateKey(key, `keys[${index}]`);
    const id = `${key.principal}\0${key.keyId}`;
    if (ids.has(id)) throw new Error(`Duplicate V5 authority key. keys[${index}] has the principal and the keyId of an earlier key.`);
    ids.add(id);
  }
  const rotationRoots = new Set<string>();
  for (const [index, record] of keyring.rotations.entries()) {
    validateRotation(record, `rotations[${index}]`);
    const root = keyRotationRootV1(record);
    if (rotationRoots.has(root)) throw new Error('Duplicate V5 key rotation.');
    rotationRoots.add(root);
  }
  if (keyring.sequence < keyring.rotations.length) throw new Error('V5 authority keyring sequence is behind its rotation history.');
}

function validateKey(key: KnowledgeAuthorityKeyV1, place = ''): void {
  const at = place && `${place}.`;
  const malformed = (reason: string): Error => new Error(`Malformed V5 authority key. ${reason}`);
  if (key === null || key === undefined) throw malformed(`${place || 'It'} must be an object.`);
  if (key.version !== 1) throw malformed(`${at}version must be 1.`);
  for (const name of ['principal', 'keyId', 'algorithm'] as const) if (!isText(key[name])) throw malformed(`${at}${name} ${TEXT}`);
  if (!isBytes(key.publicKey)) throw malformed(`${at}publicKey ${BYTES}`);
  if (key.notBefore !== undefined && !isNonNegativeSafeInteger(key.notBefore)) throw new Error(`Invalid V5 authority key notBefore. ${at}notBefore ${TIME}`);
  if (key.notAfter !== undefined && !isNonNegativeSafeInteger(key.notAfter)) throw new Error(`Invalid V5 authority key notAfter. ${at}notAfter ${TIME}`);
  if (key.notAfter !== undefined && key.notBefore !== undefined && key.notAfter <= key.notBefore) throw new Error(`Invalid V5 authority key notAfter. ${at}notAfter must be later than notBefore.`);
  if (key.revokedAt !== undefined && !isNonNegativeSafeInteger(key.revokedAt)) throw new Error(`Invalid V5 authority key revokedAt. ${at}revokedAt ${TIME}`);
}

function validateRotation(record: KnowledgeKeyRotationRecordV1, place = ''): void {
  const at = place && `${place}.`;
  const malformed = (reason: string): Error => new Error(`Malformed V5 key rotation. ${reason}`);
  if (record === null || record === undefined) throw malformed(`${place || 'It'} must be an object.`);
  if (record.version !== 1) throw malformed(`${at}version must be 1.`);
  if (record.kind !== 'key-rotation') throw malformed(`${at}kind must be "key-rotation".`);
  for (const name of ['issuer', 'issuerKeyId', 'principal', 'keyId', 'algorithm'] as const) if (!isText(record[name])) throw malformed(`${at}${name} ${TEXT}`);
  for (const name of ['publicKey', 'signature'] as const) if (!isBytes(record[name])) throw malformed(`${at}${name} ${BYTES}`);
  for (const name of ['notBefore', 'issuedAt', 'expiresAt'] as const) if (!isNonNegativeSafeInteger(record[name])) throw new Error(`Invalid V5 key rotation time. ${at}${name} ${TIME}`);
  const window = 'Invalid V5 key rotation validity window.';
  if (record.issuedAt > record.expiresAt) throw new Error(`${window} ${at}expiresAt must not be earlier than issuedAt.`);
  if (record.notBefore < record.issuedAt) throw new Error(`${window} ${at}notBefore must not be earlier than issuedAt.`);
  if (record.notBefore >= record.expiresAt) throw new Error(`${window} ${at}notBefore must be earlier than expiresAt.`);
  if (record.notAfter !== undefined && !isNonNegativeSafeInteger(record.notAfter)) throw new Error(`Invalid V5 key rotation notAfter. ${at}notAfter ${TIME}`);
  if (record.notAfter !== undefined && record.notAfter <= record.notBefore) throw new Error(`Invalid V5 key rotation notAfter. ${at}notAfter must be later than notBefore.`);
  if (record.revokedAt !== undefined && !isNonNegativeSafeInteger(record.revokedAt)) throw new Error(`Invalid V5 key rotation revokedAt. ${at}revokedAt ${TIME}`);
  if (record.revokedAt !== undefined && record.revokedAt < record.notBefore) throw new Error(`Invalid V5 key rotation revokedAt. ${at}revokedAt must not be earlier than notBefore.`);
  if (record.previousKeyId !== undefined && !isText(record.previousKeyId)) throw new Error(`Invalid V5 key rotation predecessor. ${at}previousKeyId ${TEXT}`);
  if (record.previousKeyId !== undefined && record.previousKeyId === record.keyId) throw new Error(`Invalid V5 key rotation predecessor. ${at}previousKeyId must not be the new keyId.`);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isBytes(value: unknown): value is Uint8Array {
  return (copyNonDetachedUint8Array(value)?.length ?? 0) > 0;
}

/** For bytes that have passed isBytes(). */
function copyBytes(value: Uint8Array): Uint8Array {
  const copy = copyNonDetachedUint8Array(value);
  if (!copy) throw new Error('V5 key rotation bytes changed while they were read.');
  return copy;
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
  const leftBytes = new TextEncoder().encode(`${left.principal}\0${left.keyId}`);
  const rightBytes = new TextEncoder().encode(`${right.principal}\0${right.keyId}`);
  for (let i = 0; i < Math.min(leftBytes.length, rightBytes.length); i++) if (leftBytes[i] !== rightBytes[i]) return leftBytes[i] - rightBytes[i];
  return leftBytes.length - rightBytes.length;
}

function cloneRotation(record: KnowledgeKeyRotationRecordV1): KnowledgeKeyRotationRecordV1 {
  return { ...record, publicKey: copyBytes(record.publicKey), signature: copyBytes(record.signature) };
}

function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) throw new Error('Expected V5 authority keyring map.'); return value as Record<string, CborValue>; }
function asArray(value: CborValue | undefined): CborValue[] { if (!Array.isArray(value)) throw new Error('Expected V5 authority keyring array.'); return value; }
function asString(value: CborValue | undefined): string { if (typeof value !== 'string') throw new Error('Expected V5 authority keyring text.'); return value; }
function asNumber(value: CborValue | undefined): number { if (typeof value !== 'number' && typeof value !== 'bigint') throw new Error('Expected V5 authority keyring integer.'); const number = Number(value); if (!Number.isSafeInteger(number)) throw new Error('V5 authority keyring integer exceeds safe range.'); return number; }
function asBytes(value: CborValue | undefined): Uint8Array { if (!(value instanceof Uint8Array)) throw new Error('Expected V5 authority keyring bytes.'); return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
