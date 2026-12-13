import { canonicalCbor } from './cbor.js';
import { sha256Hex } from './utils/sha256.js';

export const KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION =
  'knolo-receipt-bundle-signature-v1';
export const KNOLO_RECEIPT_BUNDLE_KEYRING_VERSION =
  'knolo-receipt-bundle-keyring-v1';

const ALGORITHM = 'Ed25519';
const KEY_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const DIGEST = /^sha256-[a-f0-9]{64}$/;
const SIGNATURE = /^[a-f0-9]{128}$/;
const PUBLIC_KEY = /^[a-f0-9]{64}$/;

export type KnoloReceiptBundleSignatureV1 = {
  version: typeof KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION;
  algorithm: typeof ALGORITHM;
  keyId: string;
  bundleSha256: string;
  signature: string;
};

export type KnoloReceiptBundleTrustedKeyV1 = {
  keyId: string;
  /** Raw 32-byte Ed25519 public key, encoded as lowercase hex. */
  publicKey: string;
  /** Validity and revocation times use Unix milliseconds. */
  notBefore?: number;
  notAfter?: number;
  revokedAt?: number;
};

export type KnoloReceiptBundleKeyringV1 = {
  version: typeof KNOLO_RECEIPT_BUNDLE_KEYRING_VERSION;
  keys: KnoloReceiptBundleTrustedKeyV1[];
};

type SignatureSubject = Omit<KnoloReceiptBundleSignatureV1, 'signature'>;
type CryptoOptions = { subtle?: SubtleCrypto };

const KEY_FIELDS = ['keyId', 'publicKey', 'notBefore', 'notAfter', 'revokedAt'];

function payload(subject: SignatureSubject): ArrayBuffer {
  // This format identifier is also the domain separator.
  return canonicalCbor([
    subject.version,
    subject.algorithm,
    subject.keyId,
    subject.bundleSha256,
  ]).slice().buffer as ArrayBuffer;
}

function fromHex(hex: string): ArrayBuffer {
  return Uint8Array.from(hex.match(/../g)!, (pair) => Number.parseInt(pair, 16))
    .buffer as ArrayBuffer;
}

function getSubtle(options: CryptoOptions): SubtleCrypto {
  const subtle = options.subtle ?? globalThis.crypto?.subtle;
  if (!subtle)
    throw new Error('WebCrypto SubtleCrypto is unavailable for Ed25519.');
  return subtle;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isKeyId(value: unknown): value is string {
  return typeof value === 'string' && KEY_ID.test(value);
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function parseSignature(value: unknown): KnoloReceiptBundleSignatureV1 {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 5 ||
    value.version !== KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION ||
    value.algorithm !== ALGORITHM ||
    !isKeyId(value.keyId) ||
    typeof value.bundleSha256 !== 'string' ||
    !DIGEST.test(value.bundleSha256) ||
    typeof value.signature !== 'string' ||
    !SIGNATURE.test(value.signature)
  ) {
    throw new Error('Receipt bundle signature envelope is malformed.');
  }
  return {
    version: value.version,
    algorithm: value.algorithm,
    keyId: value.keyId,
    bundleSha256: value.bundleSha256,
    signature: value.signature,
  };
}

function resolveTrustedKey(
  keyring: unknown,
  keyId: string,
  now: number
): KnoloReceiptBundleTrustedKeyV1 {
  if (
    !isRecord(keyring) ||
    Object.keys(keyring).length !== 2 ||
    keyring.version !== KNOLO_RECEIPT_BUNDLE_KEYRING_VERSION ||
    !Array.isArray(keyring.keys)
  ) {
    throw new Error('Receipt bundle trusted keyring is malformed.');
  }
  const keys = new Map<string, KnoloReceiptBundleTrustedKeyV1>();
  const publicKeys = new Set<string>();
  for (const key of keyring.keys) {
    if (
      !isRecord(key) ||
      Object.keys(key).some((field) => !KEY_FIELDS.includes(field)) ||
      !isKeyId(key.keyId) ||
      typeof key.publicKey !== 'string' ||
      !PUBLIC_KEY.test(key.publicKey)
    ) {
      throw new Error('Receipt bundle trusted key is malformed.');
    }
    const { notBefore, notAfter, revokedAt } = key;
    if (
      (notBefore !== undefined && !isTimestamp(notBefore)) ||
      (notAfter !== undefined && !isTimestamp(notAfter)) ||
      (revokedAt !== undefined && !isTimestamp(revokedAt)) ||
      (notBefore !== undefined &&
        notAfter !== undefined &&
        notBefore >= notAfter)
    ) {
      throw new Error('Receipt bundle trusted key validity is malformed.');
    }
    if (keys.has(key.keyId)) {
      throw new Error(
        'Receipt bundle keyring contains a duplicate key identifier.'
      );
    }
    if (publicKeys.has(key.publicKey)) {
      throw new Error(
        'Receipt bundle keyring contains a duplicate public key.'
      );
    }
    publicKeys.add(key.publicKey);
    keys.set(key.keyId, {
      keyId: key.keyId,
      publicKey: key.publicKey,
      notBefore,
      notAfter,
      revokedAt,
    });
  }
  const key = keys.get(keyId);
  if (!key)
    throw new Error('Receipt bundle signer is not in the trusted keyring.');
  if (key.revokedAt !== undefined && now >= key.revokedAt) {
    throw new Error('Receipt bundle signer key is revoked.');
  }
  if (
    (key.notBefore !== undefined && now < key.notBefore) ||
    (key.notAfter !== undefined && now >= key.notAfter)
  ) {
    throw new Error(
      'Receipt bundle signer key is outside its validity window.'
    );
  }
  return key;
}

/** Sign a domain-separated commitment to the exact bundle bytes. */
export async function signKnoloReceiptBundleV1(
  bundleBytes: Uint8Array,
  keyId: string,
  privateKey: CryptoKey,
  options: CryptoOptions = {}
): Promise<KnoloReceiptBundleSignatureV1> {
  if (!isKeyId(keyId))
    throw new Error('Receipt bundle signer key identifier is invalid.');
  const subject: SignatureSubject = {
    version: KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION,
    algorithm: ALGORITHM,
    keyId,
    bundleSha256: `sha256-${sha256Hex(bundleBytes)}`,
  };
  const signature = await getSubtle(options).sign(
    ALGORITHM,
    privateKey,
    payload(subject)
  );
  return {
    ...subject,
    signature: Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join(''),
  };
}

/** Verify issuer authenticity against trust configured independently of the bundle. */
export async function verifyKnoloReceiptBundleSignatureV1(
  bundleBytes: Uint8Array,
  envelope: unknown,
  trustedKeyring: unknown,
  options: CryptoOptions & { now?: number } = {}
): Promise<{ status: 'verified'; keyId: string }> {
  const signature = parseSignature(envelope);
  const now = options.now ?? Date.now();
  if (!isTimestamp(now))
    throw new Error('Receipt signature verification time is invalid.');
  const key = resolveTrustedKey(trustedKeyring, signature.keyId, now);
  if (signature.bundleSha256 !== `sha256-${sha256Hex(bundleBytes)}`) {
    throw new Error('Receipt bundle signature byte digest mismatch.');
  }
  const subtle = getSubtle(options);
  const publicKey = await subtle.importKey(
    'raw',
    fromHex(key.publicKey),
    ALGORITHM,
    false,
    ['verify']
  );
  if (
    !(await subtle.verify(
      ALGORITHM,
      publicKey,
      fromHex(signature.signature),
      payload(signature)
    ))
  ) {
    throw new Error('Receipt bundle signature is invalid.');
  }
  return { status: 'verified', keyId: key.keyId };
}
