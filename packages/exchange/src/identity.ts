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

export async function loadExchangeIdentity(
  config: ExchangeConfig
): Promise<ExchangeIdentity> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle)
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  const keyring = readKeyring(config.identity.keyringPath);
  const match = keyring.keys.filter(
    (key) =>
      key.principal === config.identity.principal &&
      key.keyId === config.identity.keyId
  );
  if (match.length !== 1)
    throw new Error('V5 exchange identity key is missing from the keyring.');
  const pkcs8 = pemToDer(readFileSync(config.identity.privateKeyPath, 'utf8'));
  const privateKey = await subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'Ed25519' },
    false,
    ['sign']
  );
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
  if (!match) {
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
  if (typeof value !== 'string' || !value)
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
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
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
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('V5 exchange verification timestamp is invalid.');
  }
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('Malformed V5 exchange receipt.');
  }
  if (
    !keyring ||
    typeof keyring !== 'object' ||
    Array.isArray(keyring) ||
    !Array.isArray(keyring.keys)
  ) {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  if (receipt.keyringRoot !== keyring.keyringRoot) {
    throw new Error('V5 exchange receipt keyring root mismatch.');
  }
  if (now < receipt.issuedAt || now >= receipt.expiresAt) {
    throw new Error('V5 exchange receipt is outside its validity window.');
  }
  if (
    receipt.algorithm !== 'Ed25519' ||
    !receipt.keyId ||
    !(receipt.signature instanceof Uint8Array) ||
    receipt.signature.length !== 64
  ) {
    throw new Error('V5 exchange receipt signature is malformed.');
  }
  encodeKnowledgeExchangeReceiptV1(receipt);
  const signer = receipt.role === 'sender' ? receipt.sender : receipt.recipient;
  const matches = keyring.keys.filter(
    (key) =>
      Boolean(key) &&
      typeof key === 'object' &&
      !Array.isArray(key) &&
      key.principal === signer &&
      key.keyId === receipt.keyId
  );
  if (matches.length !== 1) {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  const key = matches[0]!;
  if (!(key.publicKey instanceof Uint8Array) || key.publicKey.length !== 32) {
    throw new Error('V5 exchange receipt signing key is missing.');
  }
  const notBefore = asOptionalTimestamp(key.notBefore, 'notBefore');
  const notAfter = asOptionalTimestamp(key.notAfter, 'notAfter');
  const revokedAt = asOptionalTimestamp(key.revokedAt, 'revokedAt');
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
    key.publicKey.slice().buffer as ArrayBuffer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );
  const payload = exchangeReceiptPayloadV1(receipt);
  const ok = await subtle.verify(
    { name: 'Ed25519' },
    publicKey,
    receipt.signature.slice().buffer as ArrayBuffer,
    payload.slice().buffer as ArrayBuffer
  );
  if (!ok) {
    throw new Error('V5 exchange receipt signature verification failed.');
  }
}
