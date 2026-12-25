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
    version: asNumber(own(value, 'version')) as 1,
    sequence: asNumber(own(value, 'sequence')),
    keys: asArray(own(value, 'keys')).map(decodeKey),
    rotations: asArray(own(value, 'rotations')).map(decodeRotation),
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
  const verifiedOptions = validateVerificationOptions(options);
  if (!isNonNegativeSafeInteger(verifiedOptions.now) || record.issuedAt > verifiedOptions.now || verifiedOptions.now >= record.expiresAt) throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = keyring.keys.find((key) => key.principal === record.issuer && key.keyId === record.issuerKeyId);
  if (!issuerKey || issuerKey.algorithm !== record.algorithm || !isKeyValidAt(issuerKey, record.issuedAt) || !isKeyValidAt(issuerKey, verifiedOptions.now)) throw new Error('V5 key rotation issuer key is unavailable.');
  const previousKeyId = own(record, 'previousKeyId') as string | undefined;
  if (previousKeyId !== undefined) {
    const previous = keyring.keys.find((key) => key.principal === record.principal && key.keyId === previousKeyId);
    if (!previous || previous.algorithm !== record.algorithm || record.notBefore < ((own(previous, 'notBefore') as number | undefined) ?? 0)) throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (keyring.keys.some((existing) => existing.principal === record.principal && existing.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const key = verifiedOptions.resolveKey(record.issuer, record.algorithm, record.issuerKeyId);
  if (!(key instanceof Uint8Array) || !bytesEqual(key, issuerKey.publicKey) || verifiedOptions.verifySignature(record.algorithm, key, keyRotationPayloadV1(record), record.signature) !== true) throw new Error('V5 key rotation signature verification failed.');
}

export async function verifyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1,
): Promise<void> {
  validateKeyring(keyring);
  validateRotation(record);
  const verifiedOptions = validateVerificationOptions(options);
  if (!isNonNegativeSafeInteger(verifiedOptions.now) || record.issuedAt > verifiedOptions.now || verifiedOptions.now >= record.expiresAt) throw new Error('V5 key rotation is outside its validity window.');
  const issuerKey = keyring.keys.find((key) => key.principal === record.issuer && key.keyId === record.issuerKeyId);
  if (!issuerKey || issuerKey.algorithm !== record.algorithm || !isKeyValidAt(issuerKey, record.issuedAt) || !isKeyValidAt(issuerKey, verifiedOptions.now)) throw new Error('V5 key rotation issuer key is unavailable.');
  const previousKeyId = own(record, 'previousKeyId') as string | undefined;
  if (previousKeyId !== undefined) {
    const previous = keyring.keys.find((key) => key.principal === record.principal && key.keyId === previousKeyId);
    if (!previous || previous.algorithm !== record.algorithm || record.notBefore < ((own(previous, 'notBefore') as number | undefined) ?? 0)) throw new Error('V5 key rotation predecessor is invalid.');
  }
  if (keyring.keys.some((existing) => existing.principal === record.principal && existing.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const key = verifiedOptions.resolveKey(record.issuer, record.algorithm, record.issuerKeyId);
  if (!(key instanceof Uint8Array) || !bytesEqual(key, issuerKey.publicKey) || (await verifiedOptions.verifySignature(record.algorithm, key, keyRotationPayloadV1(record), record.signature)) !== true) throw new Error('V5 key rotation signature verification failed.');
}

export function applyKnowledgeKeyRotationV5(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationVerificationOptionsV1,
): KnowledgeAuthorityKeyringV1 {
  validateKeyring(keyring);
  validateRotation(record);
  if (keyring.rotations.some((existing) => keyRotationRootV1(existing) === keyRotationRootV1(record))) throw new Error('V5 key rotation is already present.');
  verifyKnowledgeKeyRotationV5(keyring, record, options);
  return applyVerifiedKeyRotation(keyring, record);
}

export async function applyKnowledgeKeyRotationV5Async(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  options: KnowledgeKeyRotationAsyncVerificationOptionsV1,
): Promise<KnowledgeAuthorityKeyringV1> {
  validateKeyring(keyring);
  validateRotation(record);
  if (keyring.rotations.some((existing) => keyRotationRootV1(existing) === keyRotationRootV1(record))) throw new Error('V5 key rotation is already present.');
  await verifyKnowledgeKeyRotationV5Async(keyring, record, options);
  return applyVerifiedKeyRotation(keyring, record);
}

function applyVerifiedKeyRotation(keyring: KnowledgeAuthorityKeyringV1, record: KnowledgeKeyRotationRecordV1): KnowledgeAuthorityKeyringV1 {
  if (!Number.isSafeInteger(keyring.sequence + 1)) throw new Error('V5 authority keyring sequence exceeds safe range.');
  if (keyring.rotations.some((existing) => keyRotationRootV1(existing) === keyRotationRootV1(record))) throw new Error('V5 key rotation is already present.');
  if (keyring.keys.some((key) => key.principal === record.principal && key.keyId === record.keyId)) throw new Error('V5 key rotation key ID already exists.');
  const keys = keyring.keys.map((key) => cloneKey(key));
  const previousKeyId = own(record, 'previousKeyId') as string | undefined;
  if (previousKeyId !== undefined) {
    const previous = keys.find((key) => key.principal === record.principal && key.keyId === previousKeyId);
    // The predecessor stops at the new key's notBefore. A later scheduled
    // revocation must not keep the rotated-away key usable past the rotation.
    if (previous && (previous.revokedAt === undefined || previous.revokedAt > record.notBefore)) previous.revokedAt = record.notBefore;
  }
  const notAfter = own(record, 'notAfter') as number | undefined;
  const revokedAt = own(record, 'revokedAt') as number | undefined;
  keys.push({
    version: 1,
    principal: record.principal,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: new Uint8Array(record.publicKey),
    notBefore: record.notBefore,
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
  });
  return { version: 1, sequence: keyring.sequence + 1, keys, rotations: [...keyring.rotations, cloneRotation(record)] };
}

function validateKeyring(keyring: KnowledgeAuthorityKeyringV1): void {
  if (
    !isPlainRecord(keyring) ||
    own(keyring, 'version') !== 1 ||
    !isNonNegativeSafeInteger(own(keyring, 'sequence')) ||
    !isDenseArray(own(keyring, 'keys')) ||
    !isDenseArray(own(keyring, 'rotations'))
  ) throw new Error('Malformed V5 authority keyring.');
  const ids = new Set<string>();
  for (const key of keyring.keys) {
    validateKey(key);
    const id = JSON.stringify([key.principal, key.keyId]);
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
  if (keyring.sequence < keyring.rotations.length) throw new Error('V5 authority keyring sequence is behind its rotation history.');
}

function validateKey(key: KnowledgeAuthorityKeyV1): void {
  if (!isPlainRecord(key)) throw new Error('Malformed V5 authority key.');
  const version = own(key, 'version');
  const principal = own(key, 'principal');
  const keyId = own(key, 'keyId');
  const algorithm = own(key, 'algorithm');
  const publicKey = own(key, 'publicKey');
  if (version !== 1 || typeof principal !== 'string' || !principal || typeof keyId !== 'string' || !keyId || typeof algorithm !== 'string' || !algorithm || !(publicKey instanceof Uint8Array) || publicKey.length === 0) throw new Error('Malformed V5 authority key.');
  const notBefore = own(key, 'notBefore');
  const notAfter = own(key, 'notAfter');
  const revokedAt = own(key, 'revokedAt');
  if (notBefore !== undefined && !isNonNegativeSafeInteger(notBefore)) throw new Error('Invalid V5 authority key notBefore.');
  if (notAfter !== undefined && (!isNonNegativeSafeInteger(notAfter) || (notBefore !== undefined && notAfter <= (notBefore as number)))) throw new Error('Invalid V5 authority key notAfter.');
  if (revokedAt !== undefined && !isNonNegativeSafeInteger(revokedAt)) throw new Error('Invalid V5 authority key revokedAt.');
}

function validateRotation(record: KnowledgeKeyRotationRecordV1): void {
  if (!isPlainRecord(record)) throw new Error('Malformed V5 key rotation.');
  const version = own(record, 'version');
  const kind = own(record, 'kind');
  const issuer = own(record, 'issuer');
  const issuerKeyId = own(record, 'issuerKeyId');
  const principal = own(record, 'principal');
  const keyId = own(record, 'keyId');
  const algorithm = own(record, 'algorithm');
  const publicKey = own(record, 'publicKey');
  const signature = own(record, 'signature');
  if (version !== 1 || kind !== 'key-rotation' || typeof issuer !== 'string' || !issuer || typeof issuerKeyId !== 'string' || !issuerKeyId || typeof principal !== 'string' || !principal || typeof keyId !== 'string' || !keyId || typeof algorithm !== 'string' || !algorithm || !(publicKey instanceof Uint8Array) || publicKey.length === 0 || !(signature instanceof Uint8Array) || signature.length === 0) throw new Error('Malformed V5 key rotation.');
  const notBefore = own(record, 'notBefore');
  const issuedAt = own(record, 'issuedAt');
  const expiresAt = own(record, 'expiresAt');
  for (const value of [notBefore, issuedAt, expiresAt]) if (!isNonNegativeSafeInteger(value)) throw new Error('Invalid V5 key rotation time.');
  if ((issuedAt as number) > (expiresAt as number) || (notBefore as number) < (issuedAt as number) || (notBefore as number) >= (expiresAt as number)) throw new Error('Invalid V5 key rotation validity window.');
  const notAfter = own(record, 'notAfter');
  const revokedAt = own(record, 'revokedAt');
  const previousKeyId = own(record, 'previousKeyId');
  if (notAfter !== undefined && (!isNonNegativeSafeInteger(notAfter) || notAfter <= (notBefore as number))) throw new Error('Invalid V5 key rotation notAfter.');
  if (revokedAt !== undefined && (!isNonNegativeSafeInteger(revokedAt) || revokedAt < (notBefore as number))) throw new Error('Invalid V5 key rotation revokedAt.');
  if (previousKeyId !== undefined && (typeof previousKeyId !== 'string' || !previousKeyId || previousKeyId === keyId)) throw new Error('Invalid V5 key rotation predecessor.');
}

function validateVerificationOptions<T extends KnowledgeKeyRotationVerificationOptionsV1 | KnowledgeKeyRotationAsyncVerificationOptionsV1>(options: T): T {
  if (!isPlainRecord(options) || !hasOwn(options, 'now') || typeof own(options, 'resolveKey') !== 'function' || typeof own(options, 'verifySignature') !== 'function') {
    throw new Error('Malformed V5 key rotation verification options.');
  }
  return options;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) return false;
    // A stripped Error retains its built-in brand. Do not let a custom tag mask it.
    return (
      !(Symbol.toStringTag in value) &&
      Object.prototype.toString.call(value) === '[object Object]'
    );
  } catch {
    // Even Array.isArray throws on a revoked proxy.
    return false;
  }
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function own(value: object, key: string): unknown {
  return hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;
}

function isDenseArray(value: unknown): value is unknown[] {
  try {
    if (!Array.isArray(value)) return false;
    for (let i = 0; i < value.length; i++) if (!hasOwn(value, String(i))) return false;
    return true;
  } catch {
    return false;
  }
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function isKeyValidAt(key: KnowledgeAuthorityKeyV1, at: number): boolean {
  const notBefore = own(key, 'notBefore') as number | undefined;
  const notAfter = own(key, 'notAfter') as number | undefined;
  const revokedAt = own(key, 'revokedAt') as number | undefined;
  return (notBefore === undefined || notBefore <= at) && (notAfter === undefined || at < notAfter) && (revokedAt === undefined || at < revokedAt);
}

function keyToCbor(key: KnowledgeAuthorityKeyV1): CborValue {
  const notAfter = own(key, 'notAfter') as number | undefined;
  const notBefore = own(key, 'notBefore') as number | undefined;
  const revokedAt = own(key, 'revokedAt') as number | undefined;
  return {
    algorithm: key.algorithm,
    keyId: key.keyId,
    principal: key.principal,
    publicKey: key.publicKey,
    version: key.version,
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(notBefore === undefined ? {} : { notBefore }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
  } as unknown as CborValue;
}

function rotationToCbor(record: KnowledgeKeyRotationRecordV1, includeSignature: boolean): CborValue {
  const notAfter = own(record, 'notAfter') as number | undefined;
  const previousKeyId = own(record, 'previousKeyId') as string | undefined;
  const revokedAt = own(record, 'revokedAt') as number | undefined;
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
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(previousKeyId === undefined ? {} : { previousKeyId }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
  } as unknown as CborValue;
}

function decodeKey(value: CborValue): KnowledgeAuthorityKeyV1 {
  const record = asRecord(value);
  const notBefore = own(record, 'notBefore') as CborValue | undefined;
  const notAfter = own(record, 'notAfter') as CborValue | undefined;
  const revokedAt = own(record, 'revokedAt') as CborValue | undefined;
  return {
    version: asNumber(own(record, 'version')) as 1,
    principal: asString(own(record, 'principal')),
    keyId: asString(own(record, 'keyId')),
    algorithm: asString(own(record, 'algorithm')),
    publicKey: asBytes(own(record, 'publicKey')),
    ...(notBefore === undefined ? {} : { notBefore: asNumber(notBefore) }),
    ...(notAfter === undefined ? {} : { notAfter: asNumber(notAfter) }),
    ...(revokedAt === undefined ? {} : { revokedAt: asNumber(revokedAt) }),
  };
}

function decodeRotation(value: CborValue): KnowledgeKeyRotationRecordV1 {
  const record = asRecord(value);
  const notAfter = own(record, 'notAfter') as CborValue | undefined;
  const previousKeyId = own(record, 'previousKeyId') as CborValue | undefined;
  const revokedAt = own(record, 'revokedAt') as CborValue | undefined;
  return {
    version: asNumber(own(record, 'version')) as 1,
    kind: asString(own(record, 'kind')) as 'key-rotation',
    issuer: asString(own(record, 'issuer')),
    issuerKeyId: asString(own(record, 'issuerKeyId')),
    principal: asString(own(record, 'principal')),
    keyId: asString(own(record, 'keyId')),
    algorithm: asString(own(record, 'algorithm')),
    publicKey: asBytes(own(record, 'publicKey')),
    notBefore: asNumber(own(record, 'notBefore')),
    ...(notAfter === undefined ? {} : { notAfter: asNumber(notAfter) }),
    ...(previousKeyId === undefined ? {} : { previousKeyId: asString(previousKeyId) }),
    ...(revokedAt === undefined ? {} : { revokedAt: asNumber(revokedAt) }),
    issuedAt: asNumber(own(record, 'issuedAt')),
    expiresAt: asNumber(own(record, 'expiresAt')),
    signature: asBytes(own(record, 'signature')),
  };
}

function compareUtf8(left: string, right: string): number {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(leftBytes.length, rightBytes.length); i++) if (leftBytes[i] !== rightBytes[i]) return leftBytes[i] - rightBytes[i];
  return leftBytes.length - rightBytes.length;
}

function compareKeys(left: KnowledgeAuthorityKeyV1, right: KnowledgeAuthorityKeyV1): number {
  return compareUtf8(left.principal, right.principal) || compareUtf8(left.keyId, right.keyId);
}

function cloneKey(key: KnowledgeAuthorityKeyV1): KnowledgeAuthorityKeyV1 {
  const notBefore = own(key, 'notBefore') as number | undefined;
  const notAfter = own(key, 'notAfter') as number | undefined;
  const revokedAt = own(key, 'revokedAt') as number | undefined;
  return {
    version: 1,
    principal: key.principal,
    keyId: key.keyId,
    algorithm: key.algorithm,
    publicKey: new Uint8Array(key.publicKey),
    ...(notBefore === undefined ? {} : { notBefore }),
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
  };
}

function cloneRotation(record: KnowledgeKeyRotationRecordV1): KnowledgeKeyRotationRecordV1 {
  const notAfter = own(record, 'notAfter') as number | undefined;
  const previousKeyId = own(record, 'previousKeyId') as string | undefined;
  const revokedAt = own(record, 'revokedAt') as number | undefined;
  return {
    version: 1,
    kind: 'key-rotation',
    issuer: record.issuer,
    issuerKeyId: record.issuerKeyId,
    principal: record.principal,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: new Uint8Array(record.publicKey),
    notBefore: record.notBefore,
    ...(notAfter === undefined ? {} : { notAfter }),
    ...(previousKeyId === undefined ? {} : { previousKeyId }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    signature: new Uint8Array(record.signature),
  };
}

function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) throw new Error('Expected V5 authority keyring map.'); return value as Record<string, CborValue>; }
function asArray(value: unknown): CborValue[] { if (!Array.isArray(value)) throw new Error('Expected V5 authority keyring array.'); return value as CborValue[]; }
function asString(value: unknown): string { if (typeof value !== 'string') throw new Error('Expected V5 authority keyring text.'); return value; }
function asNumber(value: unknown): number { if (typeof value !== 'number' && typeof value !== 'bigint') throw new Error('Expected V5 authority keyring integer.'); const number = Number(value); if (!Number.isSafeInteger(number) || Object.is(number, -0)) throw new Error('V5 authority keyring integer exceeds safe range.'); return number; }
function asBytes(value: unknown): Uint8Array { if (!(value instanceof Uint8Array)) throw new Error('Expected V5 authority keyring bytes.'); return value; }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && left.every((value, index) => value === right[index]); }
