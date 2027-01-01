import { readFileSync } from 'node:fs';
import {
  encodeKnowledgeExchangeReceiptV1,
  exchangeReceiptPayloadV1,
  type Digest,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeExchangeReceiptV1,
} from '@knolo/core';
import type { ExchangeConfig } from './config.js';

export type ExchangeIdentity = {
  privateKey: CryptoKey;
  keyring: Ed25519AuthorityKeyringV1;
};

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
const KEYPAIR_PROBE = new TextEncoder().encode('knolo-exchange-identity-probe-v1');

function isUint8ArrayValue(value: unknown): boolean {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8ArrayValue(value)) return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    return null;
  }
}

export async function loadExchangeIdentity(
  config: ExchangeConfig
): Promise<ExchangeIdentity> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle)
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('V5 exchange config is malformed.');
  }
  const identity = ownField(
    config as unknown as Record<string, unknown>,
    'identity'
  );
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw new Error('V5 exchange identity config is malformed.');
  }
  const identityRecord = identity as Record<string, unknown>;
  const principal = asString(
    ownField(identityRecord, 'principal'),
    'identity.principal'
  );
  const keyId = asString(ownField(identityRecord, 'keyId'), 'identity.keyId');
  const keyringPath = asString(
    ownField(identityRecord, 'keyringPath'),
    'identity.keyringPath'
  );
  const privateKeyPath = asString(
    ownField(identityRecord, 'privateKeyPath'),
    'identity.privateKeyPath'
  );
  const keyring = readKeyring(keyringPath);
  const match = keyring.keys.filter(
    (key) => key.principal === principal && key.keyId === keyId
  );
  if (match.length === 0) {
    throw new Error(
      `V5 exchange identity key is missing from the keyring. No key found for ${shownId(principal)}/${shownId(keyId)}.`
    );
  }
  if (match.length > 1) {
    throw new Error(
      `V5 exchange identity key is missing from the keyring. Multiple keys found for ${shownId(principal)}/${shownId(keyId)}.`
    );
  }
  const pkcs8 = pemToDer(readFileSync(privateKeyPath, 'utf8'));
  const privateKey = await subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  const publicKey = await subtle.importKey(
    'raw',
    match[0]!.publicKey.slice().buffer as ArrayBuffer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );
  const probeSig = await subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    KEYPAIR_PROBE
  );
  const keyMatches = await subtle.verify(
    { name: 'Ed25519' },
    publicKey,
    probeSig,
    KEYPAIR_PROBE
  );
  if (!keyMatches) {
    throw new Error(
      'V5 exchange private key does not match the keyring public key.'
    );
  }
  return { privateKey, keyring };
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function decodeStrictBase64(raw: string, errorMessage: string): Buffer {
  if (
    raw.length === 0 ||
    raw.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
  ) {
    throw new Error(errorMessage);
  }
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.toString('base64') !== raw) {
    throw new Error(errorMessage);
  }
  return bytes;
}

function readKeyring(filePath: string): Ed25519AuthorityKeyringV1 {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('V5 exchange keyring must be a JSON object.');
  const record = raw as Record<string, unknown>;
  const rawKeys = ownField(record, 'keys');
  if (!Array.isArray(rawKeys) || rawKeys.length === 0)
    throw new Error('V5 exchange keyring has no keys.');
  const rawRoot = ownField(record, 'keyringRoot');
  const keyringRoot = rawRoot === undefined ? undefined : asDigest(rawRoot);
  const seenKeys = new Set<string>();
  const keys = rawKeys.map((entry, index) => {
    const keyPath = `keys[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error(
        `V5 exchange keyring key is malformed. ${keyPath} must be an object.`
      );
    const key = entry as Record<string, unknown>;
    const principal = asString(
      ownField(key, 'principal'),
      `${keyPath}.principal`
    );
    const keyId = asString(ownField(key, 'keyId'), `${keyPath}.keyId`);
    const pair = `${principal}\0${keyId}`;
    if (seenKeys.has(pair)) {
      throw new Error(
        `V5 exchange keyring has duplicate key for ${shownId(principal)}/${shownId(keyId)}.`
      );
    }
    seenKeys.add(pair);
    const publicKey = decodeStrictBase64(
      asString(ownField(key, 'publicKey'), `${keyPath}.publicKey`),
      `V5 exchange keyring public key must be canonical base64. ${keyPath}.publicKey is invalid.`
    );
    if (publicKey.length !== 32)
      throw new Error(
        `V5 exchange keyring public key must be 32 bytes. ${keyPath}.publicKey decoded to ${publicKey.length} bytes.`
      );
    const notBefore = asOptionalTimestamp(
      ownField(key, 'notBefore'),
      'notBefore',
      `${keyPath}.notBefore`
    );
    const notAfter = asOptionalTimestamp(
      ownField(key, 'notAfter'),
      'notAfter',
      `${keyPath}.notAfter`
    );
    const revokedAt = asOptionalTimestamp(
      ownField(key, 'revokedAt'),
      'revokedAt',
      `${keyPath}.revokedAt`
    );
    if (
      notBefore !== undefined &&
      notAfter !== undefined &&
      notBefore >= notAfter
    ) {
      throw new Error(
        `V5 exchange keyring notBefore must be before notAfter. ${keyPath}.notBefore (${notBefore}) >= notAfter (${notAfter}).`
      );
    }
    return {
      principal,
      keyId,
      publicKey: new Uint8Array(publicKey),
      ...(notBefore === undefined ? {} : { notBefore }),
      ...(notAfter === undefined ? {} : { notAfter }),
      ...(revokedAt === undefined ? {} : { revokedAt }),
    };
  });
  return { ...(keyringRoot === undefined ? {} : { keyringRoot }), keys };
}

function pemToDer(pem: string): ArrayBuffer {
  const match =
    /^\s*-----BEGIN ([A-Z0-9 ]+)-----\r?\n([\s\S]+?)\r?\n-----END \1-----\s*$/.exec(
      pem
    );
  if (!match || match[1] !== 'PRIVATE KEY') {
    throw new Error('V5 exchange private key PEM is malformed.');
  }
  const body = match[2].replace(/\s+/g, '');
  if (!body) throw new Error('V5 exchange private key PEM is empty.');
  const bytes = decodeStrictBase64(
    body,
    'V5 exchange private key PEM base64 is malformed.'
  );
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function shownId(value: unknown): string {
  return typeof value === 'string' && /^[\w@.:/+-]{1,100}$/.test(value)
    ? value
    : '(unprintable)';
}

function asString(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new Error(
      `V5 exchange keyring field is malformed. ${path} must be a non-empty string.`
    );
  return value;
}

function asDigest(value: unknown): Digest {
  if (typeof value !== 'string' || !/^sha256-[0-9a-f]{64}$/.test(value))
    throw new Error(
      'V5 exchange keyring root is malformed. keyringRoot must be a sha256 digest.'
    );
  return value;
}

function asOptionalTimestamp(
  value: unknown,
  label: string,
  path = label
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new Error(
      `V5 exchange keyring ${label} is malformed. ${path} must be a non-negative safe integer (not -0).`
    );
  }
  return value;
}

export async function verifyExchangeReceiptSignature(
  receipt: KnowledgeExchangeReceiptV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number
): Promise<void> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 verification.'
    );
  }
  if (
    typeof now !== 'number' ||
    !Number.isSafeInteger(now) ||
    Object.is(now, -0) ||
    now < 0
  ) {
    throw new Error('V5 exchange verification timestamp is invalid.');
  }
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('Malformed V5 exchange receipt.');
  }
  const receiptRecord = receipt as unknown as Record<string, unknown>;
  const snapshotRecord: Record<string, unknown> = {};
  for (const field of Object.keys(receiptRecord)) {
    const rawVal = receiptRecord[field];
    const clonedVal =
      field === 'signature' || field === 'nonce'
        ? (copyUint8Array(rawVal) ?? rawVal)
        : rawVal;
    Object.defineProperty(snapshotRecord, field, {
      value: clonedVal,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const snap = snapshotRecord as unknown as KnowledgeExchangeReceiptV1;

  if (!keyring || typeof keyring !== 'object' || Array.isArray(keyring)) {
    throw new Error(
      'V5 exchange receipt signing key is missing. keyring must be an object.'
    );
  }
  const keyringRecord = keyring as unknown as Record<string, unknown>;
  const rawKeys = ownField(keyringRecord, 'keys');
  if (!Array.isArray(rawKeys)) {
    throw new Error(
      'V5 exchange receipt signing key is missing. keyring.keys must be an array.'
    );
  }
  const expectedKeyringRoot = ownField(keyringRecord, 'keyringRoot');
  const snapKeyringRoot = ownField(snapshotRecord, 'keyringRoot');
  if (snapKeyringRoot !== expectedKeyringRoot) {
    throw new Error('V5 exchange receipt keyring root mismatch.');
  }
  const issuedAt = ownField(snapshotRecord, 'issuedAt');
  const expiresAt = ownField(snapshotRecord, 'expiresAt');
  if (
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0)
  ) {
    throw new Error(
      'V5 exchange receipt is outside its validity window. issuedAt must be a safe integer (not -0).'
    );
  }
  if (
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0)
  ) {
    throw new Error(
      'V5 exchange receipt is outside its validity window. expiresAt must be a safe integer (not -0).'
    );
  }
  if (now < issuedAt) {
    throw new Error(
      `V5 exchange receipt is outside its validity window. now (${now}) is before issuedAt (${issuedAt}).`
    );
  }
  if (now >= expiresAt) {
    throw new Error(
      `V5 exchange receipt is outside its validity window. now (${now}) is at or after expiresAt (${expiresAt}).`
    );
  }
  const algorithm = ownField(snapshotRecord, 'algorithm');
  const receiptKeyId = ownField(snapshotRecord, 'keyId');
  const sigBytes = copyUint8Array(ownField(snapshotRecord, 'signature'));
  if (algorithm !== 'Ed25519') {
    throw new Error(
      'V5 exchange receipt signature is malformed. algorithm must be "Ed25519".'
    );
  }
  if (typeof receiptKeyId !== 'string' || !receiptKeyId) {
    throw new Error(
      'V5 exchange receipt signature is malformed. keyId must be a non-empty string.'
    );
  }
  if (!sigBytes || sigBytes.length !== 64) {
    throw new Error(
      'V5 exchange receipt signature is malformed. signature must be a 64-byte Uint8Array.'
    );
  }
  encodeKnowledgeExchangeReceiptV1(snap);
  const role = ownField(snapshotRecord, 'role');
  const signer =
    role === 'sender'
      ? ownField(snapshotRecord, 'sender')
      : ownField(snapshotRecord, 'recipient');
  const matches: Record<string, unknown>[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawKeys, i)) {
      throw new Error(
        `V5 exchange keyring keys must not be sparse. keys[${i}] must not be a sparse hole.`
      );
    }
    const entry = rawKeys[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(
        `V5 exchange keyring key is malformed. keys[${i}] must be an object.`
      );
    }
    const keyRecord = entry as Record<string, unknown>;
    if (
      ownField(keyRecord, 'principal') === signer &&
      ownField(keyRecord, 'keyId') === receiptKeyId
    ) {
      matches.push(keyRecord);
    }
  }
  if (matches.length === 0) {
    throw new Error(
      `V5 exchange receipt signing key is missing. No matching key for ${shownId(signer)}/${shownId(receiptKeyId)}.`
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `V5 exchange receipt signing key is missing. Multiple matching keys for ${shownId(signer)}/${shownId(receiptKeyId)}.`
    );
  }
  const key = matches[0]!;
  const pubBytes = copyUint8Array(ownField(key, 'publicKey'));
  if (!pubBytes || pubBytes.length !== 32) {
    throw new Error(
      'V5 exchange receipt signing key is missing. matching key publicKey must be a 32-byte Uint8Array.'
    );
  }
  const notBefore = asOptionalTimestamp(
    ownField(key, 'notBefore'),
    'notBefore'
  );
  const notAfter = asOptionalTimestamp(ownField(key, 'notAfter'), 'notAfter');
  const revokedAt = asOptionalTimestamp(
    ownField(key, 'revokedAt'),
    'revokedAt'
  );
  if (
    notBefore !== undefined &&
    notAfter !== undefined &&
    notBefore >= notAfter
  ) {
    throw new Error('V5 exchange keyring notBefore must be before notAfter.');
  }
  if (revokedAt !== undefined && now >= revokedAt) {
    throw new Error('V5 exchange key is revoked.');
  }
  if (
    (notBefore !== undefined && now < notBefore) ||
    (notAfter !== undefined && now >= notAfter)
  ) {
    throw new Error('V5 exchange key is outside its validity window.');
  }
  const publicKey = await subtle.importKey(
    'raw',
    pubBytes.buffer as ArrayBuffer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );
  const payload = exchangeReceiptPayloadV1(snap);
  const ok = await subtle.verify(
    { name: 'Ed25519' },
    publicKey,
    sigBytes.buffer as ArrayBuffer,
    payload.slice().buffer as ArrayBuffer
  );
  if (!ok) {
    throw new Error('V5 exchange receipt signature verification failed.');
  }
}
