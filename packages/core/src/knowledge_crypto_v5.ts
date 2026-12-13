import {
  verifyKnowledgeAuthorityEnvelopeV5Async,
  type KnowledgeAuthorityEnvelopeV1,
  type KnowledgeAuthorityVerificationV1,
  type KnowledgeDelegationV1,
} from './knowledge_authority_v5.js';
import {
  keyRotationPayloadV1,
  applyKnowledgeKeyRotationV5Async,
  verifyKnowledgeKeyRotationV5Async,
  type KnowledgeAuthorityKeyV1,
  type KnowledgeAuthorityKeyringV1,
  type KnowledgeKeyRotationRecordV1,
} from './knowledge_key_rotation_v5.js';
import {
  syncRequestPayloadV1,
  syncResponsePayloadV1,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5Async,
  type KnowledgeSyncMessageAsyncVerificationOptionsV1,
  type KnowledgeSyncRequestV1,
  type KnowledgeSyncResponseV1,
} from './knowledge_sync_protocol_v5.js';
import {
  exchangeKnowledgeSyncOverTransportV5,
  verifyKnowledgeSyncExchangeV5Async,
} from './knowledge_sync_exchange_v5.js';
import { decodeKnowledgeSyncResponseV1 } from './knowledge_sync_wire_v5.js';
import type {
  KnowledgeSyncRelationV1,
  KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';
import type {
  KnowledgeSyncReplayCacheV1,
  KnowledgeSyncTransportExchangeResultV1,
  KnowledgeSyncTransportV1,
} from './knowledge_sync_exchange_v5.js';
import type { KnowledgeAuthorizationResultV1 } from './knowledge_policy_v5.js';
import type {
  Digest,
  KnowledgeImageV5,
  KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import type { KnowledgeQueryResultV1 } from './knowledge_query_v5.js';
import {
  runAuthorityPayloadV1,
  verifyKnowledgeRunAuthorityV5Async,
  type KnowledgeRunAuthorityEnvelopeV1,
  type KnowledgeRunAuthorityVerificationV1,
} from './knowledge_run_authority_v5.js';
import type { KnowledgeRunV1 } from './knowledge_run_v5.js';
import {
  acceptKnowledgeExchangeTransferV1,
  exchangeDecisionPayloadV1,
  exchangeOfferPayloadV1,
  exchangeReceiptPayloadV1,
  verifyKnowledgeExchangeDecisionV1,
  verifyKnowledgeExchangeOfferV1,
  verifyKnowledgeExchangeReceiptV1,
  type KnowledgeExchangeDecisionV1,
  type KnowledgeExchangeOfferV1,
  type KnowledgeExchangeReceiptV1,
  type KnowledgeExchangeVerificationOptionsV1,
} from './knowledge_exchange_v1.js';

export type Ed25519AuthorityKeyV1 = {
  principal: string;
  keyId: string;
  publicKey: Uint8Array;
  notBefore?: number;
  notAfter?: number;
  revokedAt?: number;
};

export type Ed25519AuthorityKeyringV1 = {
  keys: Ed25519AuthorityKeyV1[];
  keyringRoot?: Digest;
};

export type UnsignedKnowledgeKeyRotationV1 = Omit<
  KnowledgeKeyRotationRecordV1,
  'signature'
>;

type SnapshotAuthorityKeyEntry = {
  principal: unknown;
  keyId: unknown;
  algorithm: unknown;
  publicKey: Uint8Array | undefined;
  notBefore: unknown;
  notAfter: unknown;
  revokedAt: unknown;
};

const CANONICAL_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const TYPED_ARRAY_PROPS = [
  'length',
  'byteLength',
  'byteOffset',
  'buffer',
] as const;
const FN_TO_STRING = Function.prototype.toString;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get as ((this: unknown) => string | undefined) | undefined;
const TYPED_ARRAY_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'length'
)?.get as ((this: Uint8Array) => number) | undefined;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get as ((this: Uint8Array) => ArrayBufferLike) | undefined;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get as ((this: Uint8Array) => number) | undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get as ((this: Uint8Array) => number) | undefined;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: ArrayBuffer) => number) | undefined;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? (Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get as ((this: SharedArrayBuffer) => number) | undefined)
    : undefined;

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function ownProperty<T extends object, K extends keyof T>(
  target: T | null | undefined,
  key: K
): T[K] | undefined {
  if (!target || typeof target !== 'object') return undefined;
  return hasOwn(target, key as string) ? target[key] : undefined;
}

function nullProtoRecord<T extends object>(fields: Record<string, unknown>): T {
  const out = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    const value = fields[key];
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out as T;
}

function plainRecord<T extends object>(fields: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(fields)) {
    const value = fields[key];
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out as T;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function assertValidNow(now: number, label: string): void {
  if (!isNonNegativeSafeInteger(now)) {
    throw new Error(`${label} verification time is malformed.`);
  }
}

function assertValidMessageWindow(
  issuedAt: unknown,
  expiresAt: unknown,
  label: string
): void {
  if (
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt) ||
    issuedAt >= expiresAt
  ) {
    throw new Error(`${label} validity window is malformed.`);
  }
}

function assertCanonicalDigest(value: unknown, label: string): Digest {
  if (typeof value !== 'string' || !CANONICAL_DIGEST_RE.test(value)) {
    throw new Error(`${label} digest is malformed.`);
  }
  return value;
}

function assertOptionalCanonicalDigest(
  value: unknown,
  label: string
): Digest | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !CANONICAL_DIGEST_RE.test(value)) {
    throw new Error(`${label} is malformed.`);
  }
  return value;
}

function assertCanonicalDigestList(value: unknown, label: string): Digest[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} digest list is malformed.`);
  }
  const out: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, String(i))) {
      throw new Error(`${label} digest list is malformed.`);
    }
    out.push(assertCanonicalDigest(value[i], label));
  }
  return out;
}

function normalizeSyncSummary(
  summary: unknown,
  label: string
): KnowledgeSyncSummaryV1 {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new Error(`Malformed ${label} summary.`);
  }
  const record = summary as KnowledgeSyncSummaryV1;
  const version = ownProperty(record, 'version');
  const stateRoot = assertCanonicalDigest(
    ownProperty(record, 'stateRoot'),
    `${label} summary`
  );
  const commitDigest = assertCanonicalDigest(
    ownProperty(record, 'commitDigest'),
    `${label} summary`
  );
  const sequence = ownProperty(record, 'sequence');
  const parents = assertCanonicalDigestList(
    ownProperty(record, 'parents'),
    `${label} summary`
  );
  const objectRoot = assertCanonicalDigest(
    ownProperty(record, 'objectRoot'),
    `${label} summary`
  );
  const eventRoot = assertCanonicalDigest(
    ownProperty(record, 'eventRoot'),
    `${label} summary`
  );
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(record, 'keyringRoot'),
    `${label} summary keyringRoot`
  );
  const summaryRoot = assertCanonicalDigest(
    ownProperty(record, 'summaryRoot'),
    `${label} summary`
  );
  return nullProtoRecord<KnowledgeSyncSummaryV1>({
    version,
    stateRoot,
    commitDigest,
    sequence,
    parents,
    objectRoot,
    eventRoot,
    keyringRoot,
    summaryRoot,
  });
}

function toPlainSyncSummary(
  summary: KnowledgeSyncSummaryV1
): KnowledgeSyncSummaryV1 {
  return plainRecord<KnowledgeSyncSummaryV1>({
    version: summary.version,
    stateRoot: summary.stateRoot,
    commitDigest: summary.commitDigest,
    sequence: summary.sequence,
    parents: [...summary.parents],
    objectRoot: summary.objectRoot,
    eventRoot: summary.eventRoot,
    keyringRoot: summary.keyringRoot,
    summaryRoot: summary.summaryRoot,
  });
}

function isNativeGetterFor(fn: unknown, propName: string): fn is () => unknown {
  if (typeof fn !== 'function') return false;
  try {
    const source = FN_TO_STRING.call(fn);
    return new RegExp(
      `^function\\s+(?:get\\s+)?${propName}\\s*\\(\\s*\\)\\s*\\{\\s*\\[native code\\]\\s*\\}$`
    ).test(source);
  } catch {
    return false;
  }
}

function isNativeToStringTagGetter(
  fn: unknown
): fn is (this: unknown) => string | undefined {
  if (typeof fn !== 'function') return false;
  try {
    const source = FN_TO_STRING.call(fn);
    return /^function\s+(?:get\s+)?\[Symbol\.toStringTag\]\s*\(\s*\)\s*\{\s*\[native code\]\s*\}$/.test(
      source
    );
  } catch {
    return false;
  }
}

function hasGenuineTypedArrayPrototype(value: Uint8Array): boolean {
  const owners: Record<(typeof TYPED_ARRAY_PROPS)[number], object | undefined> =
    {
      length: undefined,
      byteLength: undefined,
      byteOffset: undefined,
      buffer: undefined,
    };
  let cur: object | null = value;
  let depth = 0;
  while (cur !== null) {
    if (depth > 64) return false;
    depth += 1;
    for (const prop of TYPED_ARRAY_PROPS) {
      if (hasOwn(cur, prop)) {
        if (cur === value || owners[prop] !== undefined) return false;
        owners[prop] = cur;
      }
    }
    cur = Object.getPrototypeOf(cur);
  }
  const owner = owners.length;
  if (
    !owner ||
    owners.byteLength !== owner ||
    owners.byteOffset !== owner ||
    owners.buffer !== owner
  ) {
    return false;
  }
  if (owner === TYPED_ARRAY_PROTO) {
    const lenDesc = Object.getOwnPropertyDescriptor(owner, 'length');
    const byteLenDesc = Object.getOwnPropertyDescriptor(owner, 'byteLength');
    const byteOffDesc = Object.getOwnPropertyDescriptor(owner, 'byteOffset');
    const bufDesc = Object.getOwnPropertyDescriptor(owner, 'buffer');
    return Boolean(
      lenDesc &&
      lenDesc.set === undefined &&
      lenDesc.get === TYPED_ARRAY_LENGTH &&
      byteLenDesc &&
      byteLenDesc.set === undefined &&
      byteLenDesc.get === TYPED_ARRAY_BYTE_LENGTH &&
      byteOffDesc &&
      byteOffDesc.set === undefined &&
      byteOffDesc.get === TYPED_ARRAY_BYTE_OFFSET &&
      bufDesc &&
      bufDesc.set === undefined &&
      bufDesc.get === TYPED_ARRAY_BUFFER
    );
  }
  for (const prop of TYPED_ARRAY_PROPS) {
    const desc = Object.getOwnPropertyDescriptor(owner, prop);
    if (!desc || desc.set !== undefined || !isNativeGetterFor(desc.get, prop)) {
      return false;
    }
  }
  const tagDesc = Object.getOwnPropertyDescriptor(owner, Symbol.toStringTag);
  if (
    !tagDesc ||
    tagDesc.set !== undefined ||
    !isNativeToStringTagGetter(tagDesc.get)
  ) {
    return false;
  }
  return (
    tagDesc.get.call(value) === 'Uint8Array' &&
    tagDesc.get.call(Object.create(null)) === undefined
  );
}

function hasGenuineBufferByteLengthPrototype(
  value: ArrayBuffer | SharedArrayBuffer,
  expectedProto: object | undefined,
  expectedGetter: ((this: never) => number) | undefined,
  expectedLength: number
): boolean {
  let owner: object | undefined;
  let cur: object | null = value;
  let depth = 0;
  while (cur !== null) {
    if (depth > 64) return false;
    depth += 1;
    if (hasOwn(cur, 'byteLength')) {
      if (cur === value || owner !== undefined) return false;
      owner = cur;
    }
    cur = Object.getPrototypeOf(cur);
  }
  if (!owner) return false;
  const desc = Object.getOwnPropertyDescriptor(owner, 'byteLength');
  if (!desc || desc.set !== undefined) return false;
  if (owner === expectedProto) {
    return desc.get === expectedGetter;
  }
  return (
    isNativeGetterFor(desc.get, 'byteLength') &&
    (desc.get as (this: object) => number).call(value) === expectedLength
  );
}

function isGenuineUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      return TYPED_ARRAY_TO_STRING_TAG.call(value) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  return value instanceof Uint8Array;
}

function readGenuineArrayBufferLength(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      return ARRAY_BUFFER_BYTE_LENGTH.call(value as ArrayBuffer);
    } catch {
      return undefined;
    }
  }
  return value instanceof ArrayBuffer ? value.byteLength : undefined;
}

function readGenuineSharedArrayBufferLength(
  value: unknown
): number | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      return SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value as SharedArrayBuffer);
    } catch {
      return undefined;
    }
  }
  return typeof SharedArrayBuffer === 'function' &&
    value instanceof SharedArrayBuffer
    ? value.byteLength
    : undefined;
}

function snapshotUint8Array(value: unknown): Uint8Array | undefined {
  if (!isGenuineUint8Array(value)) return undefined;
  try {
    if (!hasGenuineTypedArrayPrototype(value)) {
      return undefined;
    }
    const buffer = TYPED_ARRAY_BUFFER
      ? TYPED_ARRAY_BUFFER.call(value)
      : value.buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? TYPED_ARRAY_BYTE_OFFSET.call(value)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? TYPED_ARRAY_BYTE_LENGTH.call(value)
      : value.byteLength;
    if (
      value.length !== byteLength ||
      value.byteLength !== byteLength ||
      value.byteOffset !== byteOffset ||
      value.buffer !== buffer
    ) {
      return undefined;
    }
    const out = new Uint8Array(byteLength);
    out.set(new Uint8Array(buffer, byteOffset, byteLength));
    return out;
  } catch {
    return undefined;
  }
}

function snapshotByteContainer(value: unknown): Uint8Array | undefined {
  const fromUint8 = snapshotUint8Array(value);
  if (fromUint8) return fromUint8;
  try {
    const abLength = readGenuineArrayBufferLength(value);
    if (abLength !== undefined) {
      const ab = value as ArrayBuffer;
      if (
        !hasGenuineBufferByteLengthPrototype(
          ab,
          ArrayBuffer.prototype,
          ARRAY_BUFFER_BYTE_LENGTH,
          abLength
        ) ||
        ab.byteLength !== abLength
      ) {
        return undefined;
      }
      const out = new Uint8Array(abLength);
      out.set(new Uint8Array(ab, 0, abLength));
      return out;
    }
    const sabLength = readGenuineSharedArrayBufferLength(value);
    if (sabLength !== undefined) {
      const sab = value as SharedArrayBuffer;
      if (
        !hasGenuineBufferByteLengthPrototype(
          sab,
          typeof SharedArrayBuffer === 'function'
            ? SharedArrayBuffer.prototype
            : undefined,
          SHARED_ARRAY_BUFFER_BYTE_LENGTH,
          sabLength
        ) ||
        sab.byteLength !== sabLength
      ) {
        return undefined;
      }
      const out = new Uint8Array(sabLength);
      out.set(new Uint8Array(sab, 0, sabLength));
      return out;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function snapshotSignature(value: unknown, label: string): Uint8Array {
  const bytes = snapshotUint8Array(value);
  if (!bytes) {
    throw new Error(`${label} signature verification failed.`);
  }
  return bytes;
}

function snapshotNonce(value: unknown, label: string): Uint8Array {
  const bytes = snapshotUint8Array(value);
  if (!bytes) {
    throw new Error(`Malformed ${label} nonce.`);
  }
  return bytes;
}

function assertEd25519PublicKey(value: unknown, label: string): Uint8Array {
  const bytes = snapshotUint8Array(value);
  if (!bytes || bytes.length !== 32) {
    throw new Error(`${label} Ed25519 public key must be 32 bytes.`);
  }
  return bytes;
}

function snapshotAuthorityKeyEntries(
  keyring: unknown
): SnapshotAuthorityKeyEntry[] | undefined {
  const raw = ownProperty(keyring as { keys?: unknown }, 'keys');
  if (!Array.isArray(raw)) return undefined;
  const out: SnapshotAuthorityKeyEntry[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (!hasOwn(raw, String(i))) continue;
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    out.push({
      principal: ownProperty(record, 'principal'),
      keyId: ownProperty(record, 'keyId'),
      algorithm: ownProperty(record, 'algorithm'),
      publicKey: snapshotUint8Array(ownProperty(record, 'publicKey')),
      notBefore: ownProperty(record, 'notBefore'),
      notAfter: ownProperty(record, 'notAfter'),
      revokedAt: ownProperty(record, 'revokedAt'),
    });
  }
  return out;
}

function readExpectedKeyringRoot(
  keyring: Ed25519AuthorityKeyringV1 | null | undefined
): Digest | undefined {
  return ownProperty(keyring, 'keyringRoot');
}

function assertValidExpectedKeyringRoot(
  expectedKeyringRoot: unknown,
  label: string
): void {
  if (
    expectedKeyringRoot !== undefined &&
    (typeof expectedKeyringRoot !== 'string' ||
      !CANONICAL_DIGEST_RE.test(expectedKeyringRoot))
  ) {
    throw new Error(`${label} keyringRoot is malformed.`);
  }
}

async function signEd25519Bytes(
  payload: Uint8Array,
  privateKey: CryptoKey,
  subtle: SubtleCrypto
): Promise<Uint8Array> {
  const owned = snapshotUint8Array(payload);
  if (!owned) throw new Error('Ed25519 signing payload must be Uint8Array.');
  return new Uint8Array(
    await subtle.sign(
      { name: 'Ed25519' },
      privateKey,
      owned.buffer as ArrayBuffer
    )
  );
}

function createEd25519SignatureVerifier(
  subtle: SubtleCrypto
): (
  algorithm: string,
  key: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array
) => Promise<boolean> {
  return async (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ): Promise<boolean> => {
    if (algorithm !== 'Ed25519') return false;
    const keyBytes = snapshotUint8Array(key);
    const sigBytes = snapshotUint8Array(signature);
    const msgBytes = snapshotUint8Array(message);
    if (
      !keyBytes ||
      keyBytes.length !== 32 ||
      !sigBytes ||
      sigBytes.length !== 64 ||
      !msgBytes
    ) {
      return false;
    }
    try {
      const publicKey = await subtle.importKey(
        'raw',
        keyBytes.buffer as ArrayBuffer,
        { name: 'Ed25519' },
        false,
        ['verify']
      );
      return await subtle.verify(
        { name: 'Ed25519' },
        publicKey,
        sigBytes.buffer as ArrayBuffer,
        msgBytes.buffer as ArrayBuffer
      );
    } catch {
      return false;
    }
  };
}

function normalizeAuthorityKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  if (!keyring || typeof keyring !== 'object' || Array.isArray(keyring)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const version = ownProperty(keyring, 'version');
  const sequence = ownProperty(keyring, 'sequence');
  const rawKeys = ownProperty(keyring, 'keys');
  const rawRotations = ownProperty(keyring, 'rotations');
  if (!Array.isArray(rawKeys) || !Array.isArray(rawRotations)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const keys: KnowledgeAuthorityKeyV1[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!hasOwn(rawKeys, String(i))) {
      throw new Error('Malformed V5 authority keyring.');
    }
    const entry = rawKeys[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Malformed V5 authority key.');
    }
    const keyVersion = ownProperty(entry, 'version');
    const principal = ownProperty(entry, 'principal');
    const keyId = ownProperty(entry, 'keyId');
    const algorithm = ownProperty(entry, 'algorithm');
    const publicKey = snapshotUint8Array(ownProperty(entry, 'publicKey'));
    if (!publicKey) {
      throw new Error('Malformed V5 authority key.');
    }
    const notBefore = ownProperty(entry, 'notBefore');
    const notAfter = ownProperty(entry, 'notAfter');
    const revokedAt = ownProperty(entry, 'revokedAt');
    keys.push(
      nullProtoRecord<KnowledgeAuthorityKeyV1>({
        version: keyVersion,
        principal,
        keyId,
        algorithm,
        publicKey,
        notBefore,
        notAfter,
        revokedAt,
      })
    );
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  for (let i = 0; i < rawRotations.length; i += 1) {
    if (!hasOwn(rawRotations, String(i))) {
      throw new Error('Malformed V5 authority keyring.');
    }
    const entry = rawRotations[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Malformed V5 key rotation.');
    }
    const rotVersion = ownProperty(entry, 'version');
    const kind = ownProperty(entry, 'kind');
    const issuer = ownProperty(entry, 'issuer');
    const issuerKeyId = ownProperty(entry, 'issuerKeyId');
    const principal = ownProperty(entry, 'principal');
    const previousKeyId = ownProperty(entry, 'previousKeyId');
    const keyId = ownProperty(entry, 'keyId');
    const algorithm = ownProperty(entry, 'algorithm');
    const publicKey = snapshotUint8Array(ownProperty(entry, 'publicKey'));
    const signature = snapshotUint8Array(ownProperty(entry, 'signature'));
    if (!publicKey || !signature) {
      throw new Error('Malformed V5 key rotation.');
    }
    const notBefore = ownProperty(entry, 'notBefore');
    const notAfter = ownProperty(entry, 'notAfter');
    const revokedAt = ownProperty(entry, 'revokedAt');
    const issuedAt = ownProperty(entry, 'issuedAt');
    const expiresAt = ownProperty(entry, 'expiresAt');
    rotations.push(
      nullProtoRecord<KnowledgeKeyRotationRecordV1>({
        version: rotVersion,
        kind,
        issuer,
        issuerKeyId,
        principal,
        previousKeyId,
        keyId,
        algorithm,
        publicKey,
        notBefore,
        notAfter,
        revokedAt,
        issuedAt,
        expiresAt,
        signature,
      })
    );
  }
  return nullProtoRecord<KnowledgeAuthorityKeyringV1>({
    version,
    sequence,
    keys,
    rotations,
  });
}

function toPlainAuthorityKey(
  key: KnowledgeAuthorityKeyV1
): KnowledgeAuthorityKeyV1 {
  return plainRecord<KnowledgeAuthorityKeyV1>({
    version: key.version,
    principal: key.principal,
    keyId: key.keyId,
    algorithm: key.algorithm,
    publicKey: key.publicKey.slice(),
    notBefore: key.notBefore,
    notAfter: key.notAfter,
    revokedAt: key.revokedAt,
  });
}

function toPlainKeyRotationRecord(
  record: KnowledgeKeyRotationRecordV1,
  signature: Uint8Array = record.signature.slice()
): KnowledgeKeyRotationRecordV1 {
  return plainRecord<KnowledgeKeyRotationRecordV1>({
    version: record.version,
    kind: record.kind,
    issuer: record.issuer,
    issuerKeyId: record.issuerKeyId,
    principal: record.principal,
    previousKeyId: record.previousKeyId,
    keyId: record.keyId,
    algorithm: record.algorithm,
    publicKey: record.publicKey.slice(),
    notBefore: record.notBefore,
    notAfter: record.notAfter,
    revokedAt: record.revokedAt,
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    signature,
  });
}

function toPlainAuthorityKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  return plainRecord<KnowledgeAuthorityKeyringV1>({
    version: keyring.version,
    sequence: keyring.sequence,
    keys: keyring.keys.map((key) => toPlainAuthorityKey(key)),
    rotations: keyring.rotations.map((record) =>
      toPlainKeyRotationRecord(record)
    ),
  });
}

function ed25519KeyRotationVerifier(
  keyring: KnowledgeAuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): {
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
  ) => Promise<boolean>;
} {
  assertValidNow(now, 'V5 key rotation');
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 verification.'
    );
  }
  const keys = keyring.keys;
  const resolveKey = (
    principal: string,
    algorithm: string,
    keyId?: string
  ): Uint8Array | undefined => {
    if (
      algorithm !== 'Ed25519' ||
      typeof principal !== 'string' ||
      !principal ||
      typeof keyId !== 'string' ||
      !keyId
    ) {
      return undefined;
    }
    const matches = keys.filter(
      (key) => key.principal === principal && key.keyId === keyId
    );
    if (matches.length !== 1) return undefined;
    const key = matches[0];
    if (key.algorithm !== 'Ed25519') return undefined;
    if (key.publicKey.length !== 32) return undefined;
    const { notBefore, notAfter, revokedAt } = key;
    if (
      !isValidExchangeKeyTimestamp(notBefore) ||
      !isValidExchangeKeyTimestamp(notAfter) ||
      !isValidExchangeKeyTimestamp(revokedAt)
    ) {
      return undefined;
    }
    if (
      notBefore !== undefined &&
      notAfter !== undefined &&
      notBefore >= notAfter
    ) {
      return undefined;
    }
    if (notBefore !== undefined && now < notBefore) return undefined;
    if (notAfter !== undefined && now >= notAfter) return undefined;
    if (revokedAt !== undefined && now >= revokedAt) return undefined;
    return key.publicKey.slice();
  };
  return {
    resolveKey,
    verifySignature: createEd25519SignatureVerifier(subtle),
  };
}

function normalizeAuthorityEnvelope(
  envelope: KnowledgeAuthorityEnvelopeV1
): KnowledgeAuthorityEnvelopeV1 {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('Malformed V5 authority envelope.');
  }
  const version = ownProperty(envelope, 'version');
  const issuer = ownProperty(envelope, 'issuer');
  const subject = ownProperty(envelope, 'subject');
  const authorizationRoot = assertCanonicalDigest(
    ownProperty(envelope, 'authorizationRoot'),
    'V5 authority'
  );
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(envelope, 'keyringRoot'),
    'V5 authority keyringRoot'
  );
  const issuedAt = ownProperty(envelope, 'issuedAt');
  const expiresAt = ownProperty(envelope, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 authority');
  const algorithm = ownProperty(envelope, 'algorithm');
  const keyId = ownProperty(envelope, 'keyId');
  const rawDelegations = ownProperty(envelope, 'delegations');
  if (!Array.isArray(rawDelegations)) {
    throw new Error('Malformed V5 authority envelope.');
  }
  const delegations: KnowledgeDelegationV1[] = [];
  for (let i = 0; i < rawDelegations.length; i += 1) {
    if (!hasOwn(rawDelegations, String(i))) {
      throw new Error('Malformed V5 delegation.');
    }
    const delegation = rawDelegations[i];
    if (
      !delegation ||
      typeof delegation !== 'object' ||
      Array.isArray(delegation)
    ) {
      throw new Error('Malformed V5 delegation.');
    }
    const delegationVersion = ownProperty(delegation, 'version');
    const delegator = ownProperty(delegation, 'delegator');
    const delegatee = ownProperty(delegation, 'delegatee');
    const action = ownProperty(delegation, 'action');
    const delegationIssuedAt = ownProperty(delegation, 'issuedAt');
    const delegationExpiresAt = ownProperty(delegation, 'expiresAt');
    assertValidMessageWindow(
      delegationIssuedAt,
      delegationExpiresAt,
      'V5 delegation'
    );
    const delegationAlgorithm = ownProperty(delegation, 'algorithm');
    const delegationKeyId = ownProperty(delegation, 'keyId');
    const delegationSignature = snapshotSignature(
      ownProperty(delegation, 'signature'),
      'V5 authority'
    );
    delegations.push(
      nullProtoRecord<KnowledgeDelegationV1>({
        version: delegationVersion,
        delegator,
        delegatee,
        action,
        issuedAt: delegationIssuedAt,
        expiresAt: delegationExpiresAt,
        algorithm: delegationAlgorithm,
        keyId: delegationKeyId,
        signature: delegationSignature,
      })
    );
  }
  const signature = snapshotSignature(
    ownProperty(envelope, 'signature'),
    'V5 authority'
  );
  return nullProtoRecord<KnowledgeAuthorityEnvelopeV1>({
    version,
    issuer,
    subject,
    authorizationRoot,
    keyringRoot,
    issuedAt,
    expiresAt,
    algorithm,
    keyId,
    delegations,
    signature,
  });
}

export async function verifyKnowledgeAuthorityEnvelopeWithEd25519(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeAuthorityVerificationV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 authority');
  const normalizedEnvelope = normalizeAuthorityEnvelope(envelope);
  return verifyKnowledgeAuthorityEnvelopeV5Async(
    input,
    queryResult,
    policy,
    authorization,
    normalizedEnvelope,
    { now, expectedKeyringRoot, resolveKey, verifySignature }
  );
}

function extractKeyRotationRecord(
  record: UnsignedKnowledgeKeyRotationV1 | KnowledgeKeyRotationRecordV1,
  requireSignature: boolean
): KnowledgeKeyRotationRecordV1 {
  if (
    !record ||
    typeof record !== 'object' ||
    Array.isArray(record) ||
    ownProperty(record, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error(
      'V5 key rotation algorithm must be Ed25519 for this adapter.'
    );
  }
  const publicKey = assertEd25519PublicKey(
    ownProperty(record, 'publicKey'),
    'V5 key rotation'
  );
  const signature = requireSignature
    ? snapshotSignature(
        ownProperty(record as KnowledgeKeyRotationRecordV1, 'signature'),
        'V5 key rotation'
      )
    : new Uint8Array([0]);
  const version = ownProperty(record, 'version');
  const kind = ownProperty(record, 'kind');
  const issuer = ownProperty(record, 'issuer');
  const issuerKeyId = ownProperty(record, 'issuerKeyId');
  const principal = ownProperty(record, 'principal');
  const previousKeyId = ownProperty(record, 'previousKeyId');
  const keyId = ownProperty(record, 'keyId');
  const notBefore = ownProperty(record, 'notBefore');
  const notAfter = ownProperty(record, 'notAfter');
  const revokedAt = ownProperty(record, 'revokedAt');
  const issuedAt = ownProperty(record, 'issuedAt');
  const expiresAt = ownProperty(record, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 key rotation');
  return nullProtoRecord<KnowledgeKeyRotationRecordV1>({
    version,
    kind,
    issuer,
    issuerKeyId,
    principal,
    previousKeyId,
    keyId,
    algorithm: 'Ed25519',
    publicKey,
    notBefore,
    notAfter,
    revokedAt,
    issuedAt,
    expiresAt,
    signature,
  });
}

export async function signKnowledgeKeyRotationWithEd25519(
  record: UnsignedKnowledgeKeyRotationV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeKeyRotationRecordV1> {
  const internal = extractKeyRotationRecord(record, false);
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  }
  const signature = await signEd25519Bytes(
    keyRotationPayloadV1(internal),
    privateKey,
    subtle
  );
  return toPlainKeyRotationRecord(internal, signature);
}

function normalizeKeyRotationRecord(
  record: KnowledgeKeyRotationRecordV1
): KnowledgeKeyRotationRecordV1 {
  return extractKeyRotationRecord(record, true);
}

export async function verifyKnowledgeKeyRotationWithEd25519(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeAuthorityKeyringV1> {
  const normalizedRecord = normalizeKeyRotationRecord(record);
  assertValidNow(now, 'V5 key rotation');
  const normalizedKeyring = normalizeAuthorityKeyring(keyring);
  const { resolveKey, verifySignature } = ed25519KeyRotationVerifier(
    normalizedKeyring,
    now,
    cryptoLike
  );
  await verifyKnowledgeKeyRotationV5Async(normalizedKeyring, normalizedRecord, {
    now,
    resolveKey,
    verifySignature,
  });
  return toPlainAuthorityKeyring(normalizedKeyring);
}

export async function applyKnowledgeKeyRotationWithEd25519(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeAuthorityKeyringV1> {
  const normalizedRecord = normalizeKeyRotationRecord(record);
  assertValidNow(now, 'V5 key rotation');
  const normalizedKeyring = normalizeAuthorityKeyring(keyring);
  const { resolveKey, verifySignature } = ed25519KeyRotationVerifier(
    normalizedKeyring,
    now,
    cryptoLike
  );
  const applied = await applyKnowledgeKeyRotationV5Async(
    normalizedKeyring,
    normalizedRecord,
    {
      now,
      resolveKey,
      verifySignature,
    }
  );
  return toPlainAuthorityKeyring(applied);
}

function extractSyncRequest(
  request: KnowledgeSyncRequestV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeSyncRequestV1 {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('Malformed V5 sync request.');
  }
  const version = ownProperty(request, 'version');
  const kind = ownProperty(request, 'kind');
  const requestId = assertCanonicalDigest(
    ownProperty(request, 'requestId'),
    'V5 sync request'
  );
  const sender = ownProperty(request, 'sender');
  const summary = normalizeSyncSummary(
    ownProperty(request, 'summary'),
    'V5 sync'
  );
  const wantObjectIds = assertCanonicalDigestList(
    ownProperty(request, 'wantObjectIds'),
    'V5 sync request'
  );
  const wantEventIds = assertCanonicalDigestList(
    ownProperty(request, 'wantEventIds'),
    'V5 sync request'
  );
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(request, 'algorithm');
  const keyId = ownProperty(request, 'keyId');
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(request, 'keyringRoot'),
    'V5 sync request keyringRoot'
  );
  const nonce = snapshotNonce(ownProperty(request, 'nonce'), 'V5 sync request');
  const issuedAt = ownProperty(request, 'issuedAt');
  const expiresAt = ownProperty(request, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 sync request');
  const signature = requireSignature
    ? snapshotSignature(ownProperty(request, 'signature'), 'V5 sync request')
    : new Uint8Array();
  return nullProtoRecord<KnowledgeSyncRequestV1>({
    version,
    kind,
    requestId,
    sender,
    summary,
    wantObjectIds,
    wantEventIds,
    algorithm,
    keyId,
    keyringRoot,
    nonce,
    issuedAt,
    expiresAt,
    signature,
  });
}

function toPlainSyncRequest(
  request: KnowledgeSyncRequestV1,
  signature: Uint8Array = request.signature.slice()
): KnowledgeSyncRequestV1 {
  return plainRecord<KnowledgeSyncRequestV1>({
    version: request.version,
    kind: request.kind,
    requestId: request.requestId,
    sender: request.sender,
    summary: toPlainSyncSummary(request.summary),
    wantObjectIds: [...request.wantObjectIds],
    wantEventIds: [...request.wantEventIds],
    algorithm: request.algorithm,
    keyId: request.keyId,
    keyringRoot: request.keyringRoot,
    nonce: request.nonce.slice(),
    issuedAt: request.issuedAt,
    expiresAt: request.expiresAt,
    signature,
  });
}

function extractSyncResponse(
  response: KnowledgeSyncResponseV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeSyncResponseV1 {
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    throw new Error('Malformed V5 sync response.');
  }
  const version = ownProperty(response, 'version');
  const kind = ownProperty(response, 'kind');
  const requestRoot = assertCanonicalDigest(
    ownProperty(response, 'requestRoot'),
    'V5 sync response'
  );
  const responder = ownProperty(response, 'responder');
  const summary = normalizeSyncSummary(
    ownProperty(response, 'summary'),
    'V5 sync'
  );
  const relation = ownProperty(response, 'relation') as KnowledgeSyncRelationV1;
  const objectIds = assertCanonicalDigestList(
    ownProperty(response, 'objectIds'),
    'V5 sync response'
  );
  const eventIds = assertCanonicalDigestList(
    ownProperty(response, 'eventIds'),
    'V5 sync response'
  );
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(response, 'algorithm');
  const keyId = ownProperty(response, 'keyId');
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(response, 'keyringRoot'),
    'V5 sync response keyringRoot'
  );
  const issuedAt = ownProperty(response, 'issuedAt');
  const expiresAt = ownProperty(response, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 sync response');
  const signature = requireSignature
    ? snapshotSignature(ownProperty(response, 'signature'), 'V5 sync response')
    : new Uint8Array();
  return nullProtoRecord<KnowledgeSyncResponseV1>({
    version,
    kind,
    requestRoot,
    responder,
    summary,
    relation,
    objectIds,
    eventIds,
    algorithm,
    keyId,
    keyringRoot,
    issuedAt,
    expiresAt,
    signature,
  });
}

function toPlainSyncResponse(
  response: KnowledgeSyncResponseV1,
  signature: Uint8Array = response.signature.slice()
): KnowledgeSyncResponseV1 {
  return plainRecord<KnowledgeSyncResponseV1>({
    version: response.version,
    kind: response.kind,
    requestRoot: response.requestRoot,
    responder: response.responder,
    summary: toPlainSyncSummary(response.summary),
    relation: response.relation,
    objectIds: [...response.objectIds],
    eventIds: [...response.eventIds],
    algorithm: response.algorithm,
    keyId: response.keyId,
    keyringRoot: response.keyringRoot,
    issuedAt: response.issuedAt,
    expiresAt: response.expiresAt,
    signature,
  });
}

export async function signKnowledgeSyncRequestWithEd25519(
  request: KnowledgeSyncRequestV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeSyncRequestV1> {
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  }
  if (
    !request ||
    typeof request !== 'object' ||
    Array.isArray(request) ||
    ownProperty(request, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error(
      'V5 sync request algorithm must be Ed25519 for this adapter.'
    );
  }
  const internal = extractSyncRequest(request, false, 'Ed25519');
  const signature = await signEd25519Bytes(
    syncRequestPayloadV1(internal),
    privateKey,
    subtle
  );
  return toPlainSyncRequest(internal, signature);
}

export async function signKnowledgeSyncResponseWithEd25519(
  response: KnowledgeSyncResponseV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeSyncResponseV1> {
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  }
  if (
    !response ||
    typeof response !== 'object' ||
    Array.isArray(response) ||
    ownProperty(response, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error(
      'V5 sync response algorithm must be Ed25519 for this adapter.'
    );
  }
  const internal = extractSyncResponse(response, false, 'Ed25519');
  const signature = await signEd25519Bytes(
    syncResponsePayloadV1(internal),
    privateKey,
    subtle
  );
  return toPlainSyncResponse(internal, signature);
}

function extractRunAuthorityEnvelope(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeRunAuthorityEnvelopeV1 {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('Malformed V5 run authority envelope.');
  }
  const version = ownProperty(envelope, 'version');
  const issuer = ownProperty(envelope, 'issuer');
  const subject = ownProperty(envelope, 'subject');
  const runId = assertCanonicalDigest(
    ownProperty(envelope, 'runId'),
    'V5 run authority'
  );
  const runRoot = assertCanonicalDigest(
    ownProperty(envelope, 'runRoot'),
    'V5 run authority'
  );
  const imageStateRoot = assertCanonicalDigest(
    ownProperty(envelope, 'imageStateRoot'),
    'V5 run authority'
  );
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(envelope, 'keyringRoot'),
    'V5 run authority keyringRoot'
  );
  const issuedAt = ownProperty(envelope, 'issuedAt');
  const expiresAt = ownProperty(envelope, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 run authority');
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(envelope, 'algorithm');
  const keyId = ownProperty(envelope, 'keyId');
  const signature = requireSignature
    ? snapshotSignature(ownProperty(envelope, 'signature'), 'V5 run authority')
    : new Uint8Array();
  if (
    !requireSignature &&
    (version !== 1 ||
      typeof issuer !== 'string' ||
      !issuer ||
      typeof subject !== 'string' ||
      !subject ||
      (keyId !== undefined && (typeof keyId !== 'string' || !keyId)))
  ) {
    throw new Error('Malformed V5 run authority envelope.');
  }
  return nullProtoRecord<KnowledgeRunAuthorityEnvelopeV1>({
    version,
    issuer,
    subject,
    runId,
    runRoot,
    imageStateRoot,
    keyringRoot,
    issuedAt,
    expiresAt,
    algorithm,
    keyId,
    signature,
  });
}

function toPlainRunAuthorityEnvelope(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  signature: Uint8Array = envelope.signature.slice()
): KnowledgeRunAuthorityEnvelopeV1 {
  return plainRecord<KnowledgeRunAuthorityEnvelopeV1>({
    version: envelope.version,
    issuer: envelope.issuer,
    subject: envelope.subject,
    runId: envelope.runId,
    runRoot: envelope.runRoot,
    imageStateRoot: envelope.imageStateRoot,
    keyringRoot: envelope.keyringRoot,
    issuedAt: envelope.issuedAt,
    expiresAt: envelope.expiresAt,
    algorithm: envelope.algorithm,
    keyId: envelope.keyId,
    signature,
  });
}

export async function signKnowledgeRunAuthorityWithEd25519(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeRunAuthorityEnvelopeV1> {
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  }
  if (
    !envelope ||
    typeof envelope !== 'object' ||
    Array.isArray(envelope) ||
    ownProperty(envelope, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error(
      'V5 run authority algorithm must be Ed25519 for this adapter.'
    );
  }
  const internal = extractRunAuthorityEnvelope(envelope, false, 'Ed25519');
  const signature = await signEd25519Bytes(
    runAuthorityPayloadV1(internal),
    privateKey,
    subtle
  );
  return toPlainRunAuthorityEnvelope(internal, signature);
}

function normalizeRunAuthorityEnvelope(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): KnowledgeRunAuthorityEnvelopeV1 {
  return extractRunAuthorityEnvelope(envelope, true);
}

export async function verifyKnowledgeRunAuthorityWithEd25519(
  run: KnowledgeRunV1,
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeRunAuthorityVerificationV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 run authority');
  const normalizedEnvelope = normalizeRunAuthorityEnvelope(envelope);
  return verifyKnowledgeRunAuthorityV5Async(run, normalizedEnvelope, {
    now,
    expectedKeyringRoot,
    resolveKey,
    verifySignature,
  });
}

function normalizeSyncRequest(
  request: KnowledgeSyncRequestV1
): KnowledgeSyncRequestV1 {
  return extractSyncRequest(request, true);
}

function normalizeSyncResponse(
  response: KnowledgeSyncResponseV1
): KnowledgeSyncResponseV1 {
  return extractSyncResponse(response, true);
}

export async function verifyKnowledgeSyncRequestWithEd25519(
  request: KnowledgeSyncRequestV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519SyncVerifier(keyring, now, cryptoLike);
  const normalizedRequest = normalizeSyncRequest(request);
  await verifyKnowledgeSyncRequestV5Async(normalizedRequest, {
    now,
    expectedKeyringRoot,
    resolveKey,
    verifySignature,
  });
}

export async function verifyKnowledgeSyncResponseWithEd25519(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519SyncVerifier(keyring, now, cryptoLike);
  const normalizedRequest = normalizeSyncRequest(request);
  const normalizedResponse = normalizeSyncResponse(response);
  await verifyKnowledgeSyncResponseV5Async(
    normalizedRequest,
    normalizedResponse,
    {
      now,
      expectedKeyringRoot,
      resolveKey,
      verifySignature,
    }
  );
}

export async function verifyKnowledgeSyncExchangeWithEd25519(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  replayCache: KnowledgeSyncReplayCacheV1,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519SyncVerifier(keyring, now, cryptoLike);
  const normalizedRequest = normalizeSyncRequest(request);
  const normalizedResponse = normalizeSyncResponse(response);
  await verifyKnowledgeSyncExchangeV5Async(
    normalizedRequest,
    normalizedResponse,
    {
      now,
      expectedKeyringRoot,
      resolveKey,
      verifySignature,
      replayCache,
    }
  );
}

export async function exchangeKnowledgeSyncOverTransportWithEd25519(
  request: KnowledgeSyncRequestV1,
  keyring: Ed25519AuthorityKeyringV1,
  replayCache: KnowledgeSyncReplayCacheV1,
  transport: KnowledgeSyncTransportV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeSyncTransportExchangeResultV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519SyncVerifier(keyring, now, cryptoLike);
  const normalizedRequest = normalizeSyncRequest(request);
  if (
    !transport ||
    typeof transport !== 'object' ||
    typeof transport.request !== 'function'
  ) {
    throw new TypeError('Expected V5 sync transport.');
  }
  const guardedTransport: KnowledgeSyncTransportV1 = {
    async request(requestBytes) {
      const responseBytes = await transport.request(requestBytes);
      const ownedResponse = snapshotByteContainer(responseBytes);
      if (!ownedResponse) {
        throw new TypeError('Expected V5 sync response bytes.');
      }
      normalizeSyncResponse(decodeKnowledgeSyncResponseV1(ownedResponse));
      return ownedResponse;
    },
  };
  const result = await exchangeKnowledgeSyncOverTransportV5(normalizedRequest, {
    now,
    expectedKeyringRoot,
    resolveKey,
    verifySignature,
    replayCache,
    transport: guardedTransport,
  });
  return {
    request: toPlainSyncRequest(normalizedRequest),
    response: toPlainSyncResponse(normalizeSyncResponse(result.response)),
    requestBytes: result.requestBytes,
    responseBytes: result.responseBytes,
  };
}

function extractExchangeOffer(
  offer: KnowledgeExchangeOfferV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeExchangeOfferV1 {
  if (!offer || typeof offer !== 'object' || Array.isArray(offer)) {
    throw new Error('Malformed V5 exchange offer.');
  }
  const version = ownProperty(offer, 'version');
  const kind = ownProperty(offer, 'kind');
  const offerId = assertCanonicalDigest(
    ownProperty(offer, 'offerId'),
    'V5 exchange offer'
  );
  const sender = ownProperty(offer, 'sender');
  const recipient = ownProperty(offer, 'recipient');
  const artifactKind = ownProperty(offer, 'artifactKind');
  const sha256 = ownProperty(offer, 'sha256');
  const stateRoot = assertCanonicalDigest(
    ownProperty(offer, 'stateRoot'),
    'V5 exchange offer'
  );
  const sizeBytes = ownProperty(offer, 'sizeBytes');
  const namespace = ownProperty(offer, 'namespace');
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(offer, 'algorithm');
  const keyId = ownProperty(offer, 'keyId');
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(offer, 'keyringRoot'),
    'V5 exchange offer keyringRoot'
  );
  const nonce = snapshotNonce(ownProperty(offer, 'nonce'), 'V5 exchange offer');
  const issuedAt = ownProperty(offer, 'issuedAt');
  const expiresAt = ownProperty(offer, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 exchange offer');
  const signature = requireSignature
    ? snapshotSignature(ownProperty(offer, 'signature'), 'V5 exchange offer')
    : new Uint8Array();
  return nullProtoRecord<KnowledgeExchangeOfferV1>({
    version,
    kind,
    offerId,
    sender,
    recipient,
    artifactKind,
    sha256,
    stateRoot,
    sizeBytes,
    namespace,
    algorithm,
    keyId,
    keyringRoot,
    nonce,
    issuedAt,
    expiresAt,
    signature,
  });
}

function toPlainExchangeOffer(
  offer: KnowledgeExchangeOfferV1,
  signature: Uint8Array = offer.signature.slice()
): KnowledgeExchangeOfferV1 {
  return plainRecord<KnowledgeExchangeOfferV1>({
    version: offer.version,
    kind: offer.kind,
    offerId: offer.offerId,
    sender: offer.sender,
    recipient: offer.recipient,
    artifactKind: offer.artifactKind,
    sha256: offer.sha256,
    stateRoot: offer.stateRoot,
    sizeBytes: offer.sizeBytes,
    namespace: offer.namespace,
    algorithm: offer.algorithm,
    keyId: offer.keyId,
    keyringRoot: offer.keyringRoot,
    nonce: offer.nonce.slice(),
    issuedAt: offer.issuedAt,
    expiresAt: offer.expiresAt,
    signature,
  });
}

function extractExchangeDecision(
  decision: KnowledgeExchangeDecisionV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeExchangeDecisionV1 {
  if (!decision || typeof decision !== 'object' || Array.isArray(decision)) {
    throw new Error('Malformed V5 exchange decision.');
  }
  const version = ownProperty(decision, 'version');
  const kind = ownProperty(decision, 'kind');
  const decisionId = assertCanonicalDigest(
    ownProperty(decision, 'decisionId'),
    'V5 exchange decision'
  );
  const decisionValue = ownProperty(decision, 'decision');
  const offerId = assertCanonicalDigest(
    ownProperty(decision, 'offerId'),
    'V5 exchange decision'
  );
  const offerRoot = assertCanonicalDigest(
    ownProperty(decision, 'offerRoot'),
    'V5 exchange decision'
  );
  const sender = ownProperty(decision, 'sender');
  const recipient = ownProperty(decision, 'recipient');
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(decision, 'algorithm');
  const keyId = ownProperty(decision, 'keyId');
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(decision, 'keyringRoot'),
    'V5 exchange decision keyringRoot'
  );
  const nonce = snapshotNonce(
    ownProperty(decision, 'nonce'),
    'V5 exchange decision'
  );
  const issuedAt = ownProperty(decision, 'issuedAt');
  const expiresAt = ownProperty(decision, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 exchange decision');
  const signature = requireSignature
    ? snapshotSignature(
        ownProperty(decision, 'signature'),
        'V5 exchange decision'
      )
    : new Uint8Array();
  return nullProtoRecord<KnowledgeExchangeDecisionV1>({
    version,
    kind,
    decisionId,
    decision: decisionValue,
    offerId,
    offerRoot,
    sender,
    recipient,
    algorithm,
    keyId,
    keyringRoot,
    nonce,
    issuedAt,
    expiresAt,
    signature,
  });
}

function toPlainExchangeDecision(
  decision: KnowledgeExchangeDecisionV1,
  signature: Uint8Array = decision.signature.slice()
): KnowledgeExchangeDecisionV1 {
  return plainRecord<KnowledgeExchangeDecisionV1>({
    version: decision.version,
    kind: decision.kind,
    decisionId: decision.decisionId,
    decision: decision.decision,
    offerId: decision.offerId,
    offerRoot: decision.offerRoot,
    sender: decision.sender,
    recipient: decision.recipient,
    algorithm: decision.algorithm,
    keyId: decision.keyId,
    keyringRoot: decision.keyringRoot,
    nonce: decision.nonce.slice(),
    issuedAt: decision.issuedAt,
    expiresAt: decision.expiresAt,
    signature,
  });
}

function extractExchangeReceipt(
  receipt: KnowledgeExchangeReceiptV1,
  requireSignature: boolean,
  preValidatedAlgorithm?: string
): KnowledgeExchangeReceiptV1 {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('Malformed V5 exchange receipt.');
  }
  const version = ownProperty(receipt, 'version');
  const kind = ownProperty(receipt, 'kind');
  const receiptId = assertCanonicalDigest(
    ownProperty(receipt, 'receiptId'),
    'V5 exchange receipt'
  );
  const role = ownProperty(receipt, 'role');
  const offerId = assertCanonicalDigest(
    ownProperty(receipt, 'offerId'),
    'V5 exchange receipt'
  );
  const decision = ownProperty(receipt, 'decision');
  const sha256 = ownProperty(receipt, 'sha256');
  const stateRoot = assertCanonicalDigest(
    ownProperty(receipt, 'stateRoot'),
    'V5 exchange receipt'
  );
  const sizeBytes = ownProperty(receipt, 'sizeBytes');
  const sender = ownProperty(receipt, 'sender');
  const recipient = ownProperty(receipt, 'recipient');
  const verification = ownProperty(receipt, 'verification');
  const policy = ownProperty(receipt, 'policy');
  const algorithm =
    preValidatedAlgorithm !== undefined
      ? preValidatedAlgorithm
      : ownProperty(receipt, 'algorithm');
  const keyId = ownProperty(receipt, 'keyId');
  const keyringRoot = assertOptionalCanonicalDigest(
    ownProperty(receipt, 'keyringRoot'),
    'V5 exchange receipt keyringRoot'
  );
  const nonce = snapshotNonce(
    ownProperty(receipt, 'nonce'),
    'V5 exchange receipt'
  );
  const issuedAt = ownProperty(receipt, 'issuedAt');
  const expiresAt = ownProperty(receipt, 'expiresAt');
  assertValidMessageWindow(issuedAt, expiresAt, 'V5 exchange receipt');
  const signature = requireSignature
    ? snapshotSignature(
        ownProperty(receipt, 'signature'),
        'V5 exchange receipt'
      )
    : new Uint8Array();
  return nullProtoRecord<KnowledgeExchangeReceiptV1>({
    version,
    kind,
    receiptId,
    role,
    offerId,
    decision,
    sha256,
    stateRoot,
    sizeBytes,
    sender,
    recipient,
    verification,
    policy,
    algorithm,
    keyId,
    keyringRoot,
    nonce,
    issuedAt,
    expiresAt,
    signature,
  });
}

function toPlainExchangeReceipt(
  receipt: KnowledgeExchangeReceiptV1,
  signature: Uint8Array = receipt.signature.slice()
): KnowledgeExchangeReceiptV1 {
  return plainRecord<KnowledgeExchangeReceiptV1>({
    version: receipt.version,
    kind: receipt.kind,
    receiptId: receipt.receiptId,
    role: receipt.role,
    offerId: receipt.offerId,
    decision: receipt.decision,
    sha256: receipt.sha256,
    stateRoot: receipt.stateRoot,
    sizeBytes: receipt.sizeBytes,
    sender: receipt.sender,
    recipient: receipt.recipient,
    verification: receipt.verification,
    policy: receipt.policy,
    algorithm: receipt.algorithm,
    keyId: receipt.keyId,
    keyringRoot: receipt.keyringRoot,
    nonce: receipt.nonce.slice(),
    issuedAt: receipt.issuedAt,
    expiresAt: receipt.expiresAt,
    signature,
  });
}

export async function signKnowledgeExchangeOfferWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeExchangeOfferV1> {
  if (
    !offer ||
    typeof offer !== 'object' ||
    Array.isArray(offer) ||
    ownProperty(offer, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error('V5 exchange algorithm must be Ed25519 for this adapter.');
  }
  const internal = extractExchangeOffer(offer, false, 'Ed25519');
  const signature = await signExchangePayload(
    'Ed25519',
    exchangeOfferPayloadV1(internal),
    privateKey,
    cryptoLike
  );
  return toPlainExchangeOffer(internal, signature);
}

export async function signKnowledgeExchangeDecisionWithEd25519(
  decision: KnowledgeExchangeDecisionV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeExchangeDecisionV1> {
  if (
    !decision ||
    typeof decision !== 'object' ||
    Array.isArray(decision) ||
    ownProperty(decision, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error('V5 exchange algorithm must be Ed25519 for this adapter.');
  }
  const internal = extractExchangeDecision(decision, false, 'Ed25519');
  const signature = await signExchangePayload(
    'Ed25519',
    exchangeDecisionPayloadV1(internal),
    privateKey,
    cryptoLike
  );
  return toPlainExchangeDecision(internal, signature);
}

export async function signKnowledgeExchangeReceiptWithEd25519(
  receipt: KnowledgeExchangeReceiptV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<KnowledgeExchangeReceiptV1> {
  if (
    !receipt ||
    typeof receipt !== 'object' ||
    Array.isArray(receipt) ||
    ownProperty(receipt, 'algorithm') !== 'Ed25519'
  ) {
    throw new Error('V5 exchange algorithm must be Ed25519 for this adapter.');
  }
  const internal = extractExchangeReceipt(receipt, false, 'Ed25519');
  const signature = await signExchangePayload(
    'Ed25519',
    exchangeReceiptPayloadV1(internal),
    privateKey,
    cryptoLike
  );
  return toPlainExchangeReceipt(internal, signature);
}

function normalizeExchangeOffer(
  offer: KnowledgeExchangeOfferV1
): KnowledgeExchangeOfferV1 {
  return extractExchangeOffer(offer, true);
}

function normalizeExchangeDecision(
  decision: KnowledgeExchangeDecisionV1
): KnowledgeExchangeDecisionV1 {
  return extractExchangeDecision(decision, true);
}

function normalizeExchangeReceipt(
  receipt: KnowledgeExchangeReceiptV1
): KnowledgeExchangeReceiptV1 {
  return extractExchangeReceipt(receipt, true);
}

export async function verifyKnowledgeExchangeOfferWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
  expectedRecipient?: string
): Promise<void> {
  const options = exchangeVerificationOptions(
    keyring,
    now,
    cryptoLike,
    expectedRecipient
  );
  await verifyKnowledgeExchangeOfferV1(normalizeExchangeOffer(offer), options);
}

export async function verifyKnowledgeExchangeDecisionWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  decision: KnowledgeExchangeDecisionV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<void> {
  const options = exchangeVerificationOptions(keyring, now, cryptoLike);
  await verifyKnowledgeExchangeDecisionV1(
    normalizeExchangeOffer(offer),
    normalizeExchangeDecision(decision),
    options
  );
}

export async function verifyKnowledgeExchangeReceiptWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  receipt: KnowledgeExchangeReceiptV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<void> {
  const options = exchangeVerificationOptions(keyring, now, cryptoLike);
  await verifyKnowledgeExchangeReceiptV1(
    normalizeExchangeOffer(offer),
    normalizeExchangeReceipt(receipt),
    options
  );
}

export async function acceptKnowledgeExchangeTransferWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  imageBytes: Uint8Array,
  keyring: Ed25519AuthorityKeyringV1,
  replayCache: KnowledgeSyncReplayCacheV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
  expectedRecipient?: string
): Promise<KnowledgeImageV5> {
  const options = exchangeVerificationOptions(
    keyring,
    now,
    cryptoLike,
    expectedRecipient
  );
  const normalizedOffer = normalizeExchangeOffer(offer);
  const ownedImageBytes = snapshotUint8Array(imageBytes);
  if (!ownedImageBytes) {
    throw new Error('V5 exchange artifact bytes are required.');
  }
  return acceptKnowledgeExchangeTransferV1(normalizedOffer, ownedImageBytes, {
    ...options,
    replayCache,
  });
}

function exchangeVerificationOptions(
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike: { subtle: SubtleCrypto } | undefined,
  expectedRecipient?: string
): KnowledgeExchangeVerificationOptionsV1 {
  const { expectedKeyringRoot, resolveKey, verifySignature } =
    ed25519ExchangeVerifier(keyring, now, cryptoLike);
  return {
    now,
    expectedKeyringRoot,
    ...(expectedRecipient === undefined ? {} : { expectedRecipient }),
    resolveKey,
    verifySignature,
  };
}

async function signExchangePayload(
  algorithm: string,
  payload: Uint8Array,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto }
): Promise<Uint8Array> {
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 signing.'
    );
  }
  if (algorithm !== 'Ed25519') {
    throw new Error('V5 exchange algorithm must be Ed25519 for this adapter.');
  }
  return signEd25519Bytes(payload, privateKey, subtle);
}

function isValidExchangeKeyTimestamp(
  value: unknown
): value is number | undefined {
  return value === undefined || isNonNegativeSafeInteger(value);
}

function assertValidSnapshotKeyTimestamps(
  key: SnapshotAuthorityKeyEntry,
  label: string
): {
  revokedAt: number | undefined;
  notBefore: number | undefined;
  notAfter: number | undefined;
} {
  const { revokedAt, notBefore, notAfter } = key;
  if (!isValidExchangeKeyTimestamp(revokedAt)) {
    throw new Error(`${label} keyring revokedAt is malformed.`);
  }
  if (!isValidExchangeKeyTimestamp(notBefore)) {
    throw new Error(`${label} keyring notBefore is malformed.`);
  }
  if (!isValidExchangeKeyTimestamp(notAfter)) {
    throw new Error(`${label} keyring notAfter is malformed.`);
  }
  if (
    notBefore !== undefined &&
    notAfter !== undefined &&
    notBefore >= notAfter
  ) {
    throw new Error(`${label} keyring notBefore must be before notAfter.`);
  }
  return { revokedAt, notBefore, notAfter };
}

function isEd25519SnapshotAlgorithm(key: SnapshotAuthorityKeyEntry): boolean {
  return key.algorithm === undefined || key.algorithm === 'Ed25519';
}

function ed25519ExchangeVerifier(
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): {
  expectedKeyringRoot: Digest | undefined;
  resolveKey: KnowledgeExchangeVerificationOptionsV1['resolveKey'];
  verifySignature: KnowledgeExchangeVerificationOptionsV1['verifySignature'];
} {
  assertValidNow(now, 'V5 exchange');
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 verification.'
    );
  }
  const expectedKeyringRoot = readExpectedKeyringRoot(keyring);
  const keys = snapshotAuthorityKeyEntries(keyring);
  const resolveKey = (
    principal: string,
    algorithm: string,
    keyId?: string
  ): Uint8Array | undefined => {
    assertValidExpectedKeyringRoot(expectedKeyringRoot, 'V5 exchange');
    if (
      algorithm !== 'Ed25519' ||
      typeof principal !== 'string' ||
      !principal ||
      typeof keyId !== 'string' ||
      !keyId ||
      !keys
    ) {
      return undefined;
    }
    const matches = keys.filter(
      (key) => key.principal === principal && key.keyId === keyId
    );
    if (matches.length !== 1) return undefined;
    const key = matches[0];
    if (!isEd25519SnapshotAlgorithm(key)) return undefined;
    const { revokedAt, notBefore, notAfter } = assertValidSnapshotKeyTimestamps(
      key,
      'V5 exchange'
    );
    if (!key.publicKey || key.publicKey.length !== 32) return undefined;
    if (revokedAt !== undefined && now >= revokedAt) {
      throw new Error('V5 exchange key is revoked.');
    }
    if (
      (notBefore !== undefined && now < notBefore) ||
      (notAfter !== undefined && now >= notAfter)
    ) {
      throw new Error('V5 exchange key is outside its validity window.');
    }
    return key.publicKey.slice();
  };
  return {
    expectedKeyringRoot,
    resolveKey,
    verifySignature: createEd25519SignatureVerifier(subtle),
  };
}

function ed25519AuthorityVerifier(
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike: { subtle: SubtleCrypto } | undefined,
  label: string
): {
  subtle: SubtleCrypto;
  expectedKeyringRoot: Digest | undefined;
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: KnowledgeSyncMessageAsyncVerificationOptionsV1['verifySignature'];
} {
  assertValidNow(now, label);
  const subtle = cryptoLike?.subtle ?? globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto is unavailable for Ed25519 verification.'
    );
  }
  const expectedKeyringRoot = readExpectedKeyringRoot(keyring);
  const keys = snapshotAuthorityKeyEntries(keyring);
  const resolveKey = (
    principal: string,
    algorithm: string,
    keyId?: string
  ): Uint8Array | undefined => {
    assertValidExpectedKeyringRoot(expectedKeyringRoot, label);
    if (
      algorithm !== 'Ed25519' ||
      typeof principal !== 'string' ||
      !principal ||
      !keys
    ) {
      return undefined;
    }
    if (keyId !== undefined) {
      if (typeof keyId !== 'string' || keyId.length === 0) return undefined;
      const matches = keys.filter(
        (key) => key.principal === principal && key.keyId === keyId
      );
      if (matches.length !== 1) return undefined;
      const key = matches[0];
      if (!isEd25519SnapshotAlgorithm(key)) return undefined;
      const { revokedAt, notBefore, notAfter } =
        assertValidSnapshotKeyTimestamps(key, label);
      if (!key.publicKey || key.publicKey.length !== 32) return undefined;
      if (revokedAt !== undefined && now >= revokedAt) return undefined;
      if (
        (notBefore !== undefined && now < notBefore) ||
        (notAfter !== undefined && now >= notAfter)
      ) {
        return undefined;
      }
      return key.publicKey.slice();
    }
    const principalKeys = keys.filter((key) => key.principal === principal);
    const seenKeyIds = new Set<string>();
    const active: Uint8Array[] = [];
    for (const key of principalKeys) {
      if (
        typeof key.keyId !== 'string' ||
        key.keyId.length === 0 ||
        seenKeyIds.has(key.keyId)
      ) {
        return undefined;
      }
      seenKeyIds.add(key.keyId);
      if (!isEd25519SnapshotAlgorithm(key)) continue;
      const { revokedAt, notBefore, notAfter } =
        assertValidSnapshotKeyTimestamps(key, label);
      if (!key.publicKey || key.publicKey.length !== 32) return undefined;
      const isActive =
        (revokedAt === undefined || now < revokedAt) &&
        (notBefore === undefined || notBefore <= now) &&
        (notAfter === undefined || now < notAfter);
      if (isActive) active.push(key.publicKey);
    }
    return active.length === 1 ? active[0].slice() : undefined;
  };
  return {
    subtle,
    expectedKeyringRoot,
    resolveKey,
    verifySignature: createEd25519SignatureVerifier(subtle),
  };
}

function ed25519SyncVerifier(
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto }
): {
  subtle: SubtleCrypto;
  expectedKeyringRoot: Digest | undefined;
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: KnowledgeSyncMessageAsyncVerificationOptionsV1['verifySignature'];
} {
  return ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 sync');
}

export type { KnowledgeDelegationV1 };
