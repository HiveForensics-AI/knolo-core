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
const KEYPAIR_PROBE = new TextEncoder().encode(
  'knolo-exchange-identity-probe-v1'
);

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


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isNonExoticRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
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
  if (!isNonExoticRecord(config)) {
    throw new Error('V5 exchange config is malformed.');
  }
  const identity = ownField(config, 'identity');
  if (!isNonExoticRecord(identity)) {
    throw new Error('V5 exchange identity config is malformed.');
  }
  const identityRecord = identity as Record<string, unknown>;
  const principal = asString(ownField(identityRecord, 'principal'));
  const keyId = asString(ownField(identityRecord, 'keyId'));
  const keyringPath = asString(ownField(identityRecord, 'keyringPath'));
  const privateKeyPath = asString(ownField(identityRecord, 'privateKeyPath'));
  const keyring = readKeyring(keyringPath);
  const match = keyring.keys.filter(
    (key) => key.principal === principal && key.keyId === keyId
  );
  if (match.length !== 1)
    throw new Error('V5 exchange identity key is missing from the keyring.');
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
  const keys = rawKeys.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error('V5 exchange keyring key is malformed.');
    const key = entry as Record<string, unknown>;
    const principal = asString(ownField(key, 'principal'));
    const keyId = asString(ownField(key, 'keyId'));
    const pair = `${principal}\0${keyId}`;
    if (seenKeys.has(pair)) {
      throw new Error(
        `V5 exchange keyring has duplicate key for ${principal}/${keyId}.`
      );
    }
    seenKeys.add(pair);
    const publicKey = decodeStrictBase64(
      asString(ownField(key, 'publicKey')),
      'V5 exchange keyring public key must be canonical base64.'
    );
    if (publicKey.length !== 32)
      throw new Error('V5 exchange keyring public key must be 32 bytes.');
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

function asString(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('V5 exchange keyring field is malformed.');
  return value;
}

function asDigest(value: unknown): Digest {
  if (typeof value !== 'string' || !/^sha256-[0-9a-f]{64}$/.test(value))
    throw new Error('V5 exchange keyring root is malformed.');
  return value;
}

function asOptionalTimestamp(
  value: unknown,
  label: string
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new Error(`V5 exchange keyring ${label} is malformed.`);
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
  if (!receipt || typeof receipt !== 'object') {
    throw new Error('Malformed V5 exchange receipt.');
  }
  const snapshotRecord: Record<string, unknown> = {};
  try {
    if (Array.isArray(receipt)) {
      throw new Error('Malformed V5 exchange receipt.');
    }
    const receiptRecord = receipt as unknown as Record<string, unknown>;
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
  } catch {
    throw new Error('Malformed V5 exchange receipt.');
  }
  const snap = snapshotRecord as unknown as KnowledgeExchangeReceiptV1;

  if (!keyring || typeof keyring !== 'object') {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  let rawKeys: unknown[];
  let expectedKeyringRoot: unknown;
  try {
    if (Array.isArray(keyring)) {
      throw new Error('V5 exchange receipt signing key is missing.');
    }
    const keyringRecord = keyring as unknown as Record<string, unknown>;
    const candidateKeys = ownField(keyringRecord, 'keys');
    if (!Array.isArray(candidateKeys)) {
      throw new Error('V5 exchange receipt signing key is missing.');
    }
    rawKeys = candidateKeys;
    expectedKeyringRoot = ownField(keyringRecord, 'keyringRoot');
  } catch {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  const snapKeyringRoot = ownField(snapshotRecord, 'keyringRoot');
  if (snapKeyringRoot !== expectedKeyringRoot) {
    throw new Error('V5 exchange receipt keyring root mismatch.');
  }
  const issuedAt = ownField(snapshotRecord, 'issuedAt');
  const expiresAt = ownField(snapshotRecord, 'expiresAt');
  if (
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0) ||
    now < issuedAt ||
    now >= expiresAt
  ) {
    throw new Error('V5 exchange receipt is outside its validity window.');
  }
  const algorithm = ownField(snapshotRecord, 'algorithm');
  const receiptKeyId = ownField(snapshotRecord, 'keyId');
  const sigBytes = copyUint8Array(ownField(snapshotRecord, 'signature'));
  if (
    algorithm !== 'Ed25519' ||
    typeof receiptKeyId !== 'string' ||
    !receiptKeyId ||
    !sigBytes ||
    sigBytes.length !== 64
  ) {
    throw new Error('V5 exchange receipt signature is malformed.');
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
      throw new Error('V5 exchange keyring keys must not be sparse.');
    }
    const entry = rawKeys[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('V5 exchange keyring key is malformed.');
    }
    const keyRecord = entry as Record<string, unknown>;
    if (
      ownField(keyRecord, 'principal') === signer &&
      ownField(keyRecord, 'keyId') === receiptKeyId
    ) {
      matches.push(keyRecord);
    }
  }
  if (matches.length !== 1) {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  const key = matches[0]!;
  const pubBytes = copyUint8Array(ownField(key, 'publicKey'));
  if (!pubBytes || pubBytes.length !== 32) {
    throw new Error('V5 exchange receipt signing key is missing.');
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
  if (revokedAt !== undefined && (now >= revokedAt || issuedAt >= revokedAt)) {
    throw new Error('V5 exchange key is revoked.');
  }
  if (
    (notBefore !== undefined && (now < notBefore || issuedAt < notBefore)) ||
    (notAfter !== undefined && (now >= notAfter || issuedAt >= notAfter))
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
