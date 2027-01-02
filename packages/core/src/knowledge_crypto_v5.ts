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
import type {
  KnowledgeSyncReplayCacheV1,
  KnowledgeSyncTransportExchangeResultV1,
  KnowledgeSyncTransportV1,
} from './knowledge_sync_exchange_v5.js';
import type { KnowledgeAuthorizationResultV1 } from './knowledge_policy_v5.js';
import type { KnowledgeImageV5, KnowledgePolicyV1 } from './knowledge_image_v5.js';
import type { KnowledgeQueryResultV1 } from './knowledge_query_v5.js';
import type { Digest } from './knowledge_image_v5.js';
import {
  assertRunAuthorityEnvelopeFields,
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

export type UnsignedKnowledgeKeyRotationV1 = Omit<KnowledgeKeyRotationRecordV1, 'signature'>;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag,
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer',
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset',
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength',
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached',
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError === 'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : undefined;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    isArrayBuffer(value) ||
    isSharedArrayBuffer(value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_REGISTRY_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    (ERROR_IS_ERROR ? ERROR_IS_ERROR(value) : value instanceof Error)
  );
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key) ? (value as Record<string | number, unknown>)[key] : undefined;
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  if (isExoticBuiltinObject(value)) {
    return false;
  }
  return true;
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return ARRAY_BUFFER_DETACHED.call(buffer) === true;
    } catch {
      return true;
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotUint8Array(value: unknown): Uint8Array | undefined {
  if (!ArrayBuffer.isView(value) || TYPED_ARRAY_TO_STRING_TAG?.call(value) !== 'Uint8Array') {
    return undefined;
  }
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return undefined;
    } else if (!isSharedArrayBuffer(buffer)) {
      return undefined;
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(TYPED_ARRAY_BYTE_OFFSET.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(TYPED_ARRAY_BYTE_LENGTH.call(value))
      : (value as Uint8Array).byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return undefined;
  }
}

function toOwnedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function resolveSubtle(
  cryptoLike: { subtle: SubtleCrypto } | undefined,
  purpose: 'signing' | 'verification',
): SubtleCrypto {
  if (cryptoLike !== undefined) {
    if (!cryptoLike || typeof cryptoLike !== 'object') {
      throw new Error(`WebCrypto SubtleCrypto is unavailable for Ed25519 ${purpose}.`);
    }
    const subtle = (cryptoLike as { subtle?: unknown }).subtle;
    if (!subtle || typeof subtle !== 'object') {
      throw new Error(`WebCrypto SubtleCrypto is unavailable for Ed25519 ${purpose}.`);
    }
    return subtle as SubtleCrypto;
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle !== 'object') {
    throw new Error(`WebCrypto SubtleCrypto is unavailable for Ed25519 ${purpose}.`);
  }
  return subtle;
}

function snapshotOwnFields<T extends object>(value: unknown, label: string): T {
  if (!isRecordObject(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const field = value[key];
    if (ArrayBuffer.isView(field) && TYPED_ARRAY_TO_STRING_TAG?.call(field) === 'Uint8Array') {
      const snapped = snapshotUint8Array(field);
      if (!snapped) throw new Error(`${label}.${key} buffer must not be detached.`);
      out[key] = snapped;
    } else {
      out[key] = field;
    }
  }
  return out as T;
}

type SnappedAuthorityKey = {
  principal: unknown;
  keyId: unknown;
  publicKey: Uint8Array | undefined;
  revokedAt: unknown;
  notBefore: unknown;
  notAfter: unknown;
};

type SnappedAuthorityKeyring = {
  keyringRoot: Digest | undefined;
  keys: SnappedAuthorityKey[] | null;
};

function snapshotAuthorityKeyring(keyring: unknown): SnappedAuthorityKeyring {
  let keyringRoot: Digest | undefined;
  let rawKeys: unknown;
  try {
    if (!isRecordObject(keyring)) {
      return { keyringRoot: undefined, keys: null };
    }
    keyringRoot = ownField(keyring, 'keyringRoot') as Digest | undefined;
    rawKeys = ownField(keyring, 'keys');
    if (!Array.isArray(rawKeys)) {
      return { keyringRoot, keys: null };
    }
  } catch {
    return { keyringRoot: undefined, keys: null };
  }
  const keys: SnappedAuthorityKey[] = [];
  try {
    const length = rawKeys.length;
    for (let i = 0; i < length; i += 1) {
      if (!own(rawKeys, i)) {
        return { keyringRoot, keys: null };
      }
      const entry = rawKeys[i];
      if (!isRecordObject(entry)) {
        continue;
      }
      const rawPublicKey = ownField(entry, 'publicKey');
      const snappedKey = snapshotUint8Array(rawPublicKey);
      keys.push({
        principal: ownField(entry, 'principal'),
        keyId: ownField(entry, 'keyId'),
        publicKey: snappedKey && snappedKey.byteLength === 32 ? snappedKey : undefined,
        revokedAt: ownField(entry, 'revokedAt'),
        notBefore: ownField(entry, 'notBefore'),
        notAfter: ownField(entry, 'notAfter'),
      });
    }
  } catch {
    return { keyringRoot, keys: null };
  }
  return { keyringRoot, keys };
}

function makeEd25519VerifySignature(
  subtle: SubtleCrypto,
): (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => Promise<boolean> {
  return async (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array): Promise<boolean> => {
    if (algorithm !== 'Ed25519') return false;
    const snappedKey = snapshotUint8Array(key);
    const snappedSig = snapshotUint8Array(signature);
    const snappedMsg = snapshotUint8Array(message);
    if (!snappedKey || snappedKey.byteLength !== 32 || !snappedSig || snappedSig.byteLength !== 64 || !snappedMsg) {
      return false;
    }
    try {
      const publicKey = await subtle.importKey('raw', toOwnedArrayBuffer(snappedKey), { name: 'Ed25519' }, false, ['verify']);
      return await subtle.verify({ name: 'Ed25519' }, publicKey, toOwnedArrayBuffer(snappedSig), toOwnedArrayBuffer(snappedMsg));
    } catch {
      return false;
    }
  };
}

function snapshotRotationRecord<T extends UnsignedKnowledgeKeyRotationV1>(
  record: unknown,
  requireSignature: boolean,
): T {
  const snapped = snapshotOwnFields<T & { publicKey?: unknown; signature?: unknown; algorithm?: unknown }>(
    record,
    'V5 key rotation record',
  );
  if (snapped.algorithm !== 'Ed25519') {
    throw new Error('V5 key rotation algorithm must be Ed25519 for this adapter.');
  }
  const publicKey = snapshotUint8Array(snapped.publicKey);
  if (!publicKey || publicKey.byteLength !== 32) {
    throw new Error('V5 key rotation Ed25519 publicKey must be a 32-byte Uint8Array.');
  }
  snapped.publicKey = publicKey;
  if (requireSignature) {
    const sig = snapshotUint8Array(snapped.signature);
    if (!sig) {
      throw new Error('V5 key rotation signature must be a valid Uint8Array.');
    }
    snapped.signature = sig;
  }
  return snapped as T;
}

function snapshotRotationKeyring(keyring: unknown): KnowledgeAuthorityKeyringV1 {
  let rawKeys: unknown;
  let rawRotations: unknown;
  try {
    if (!isRecordObject(keyring)) {
      throw new Error('V5 authority keyring must be an object.');
    }
    rawKeys = ownField(keyring, 'keys');
    rawRotations = ownField(keyring, 'rotations');
    if (!Array.isArray(rawKeys) || !Array.isArray(rawRotations)) {
      throw new Error('V5 authority keyring keys and rotations must be arrays.');
    }
  } catch {
    throw new Error('V5 authority keyring must be an object.');
  }
  const keys: KnowledgeAuthorityKeyringV1['keys'] = [];
  const rotations: KnowledgeAuthorityKeyringV1['rotations'] = [];
  try {
    for (let i = 0; i < rawKeys.length; i += 1) {
      if (!own(rawKeys, i)) {
        throw new Error('V5 authority keyring keys must not be sparse.');
      }
      const entry = snapshotOwnFields<KnowledgeAuthorityKeyringV1['keys'][number]>(
        rawKeys[i],
        'V5 authority keyring key',
      );
      keys.push(entry);
    }
    for (let i = 0; i < rawRotations.length; i += 1) {
      if (!own(rawRotations, i)) {
        throw new Error('V5 authority keyring rotations must not be sparse.');
      }
      const entry = snapshotOwnFields<KnowledgeAuthorityKeyringV1['rotations'][number]>(
        rawRotations[i],
        'V5 authority keyring rotation',
      );
      rotations.push(entry);
    }
    const out = snapshotOwnFields<KnowledgeAuthorityKeyringV1>(keyring, 'V5 authority keyring');
    return { ...out, keys, rotations };
  } catch (error) {
    if (error instanceof Error && /^V5 authority keyring/.test(error.message)) {
      throw error;
    }
    throw new Error('V5 authority keyring must be an object.');
  }
}

function makeRotationResolver(
  keys: KnowledgeAuthorityKeyringV1['keys'],
  now: number,
): (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined {
  return (principal: string, algorithm: string, keyId?: string): Uint8Array | undefined => {
    if (
      typeof now !== 'number' ||
      !Number.isSafeInteger(now) ||
      now < 0 ||
      Object.is(now, -0)
    ) {
      return undefined;
    }
    if (algorithm !== 'Ed25519' || !keyId) return undefined;
    const matches = keys.filter(
      (key) => key.principal === principal && key.algorithm === algorithm && key.keyId === keyId,
    );
    if (matches.length !== 1) return undefined;
    const key = matches[0];
    const snappedKey = snapshotUint8Array(key.publicKey);
    if (!snappedKey || snappedKey.byteLength !== 32) return undefined;
    assertValidAuthorityKeyTimestamps(key, 'V5 key rotation');
    if (key.revokedAt !== undefined && now >= key.revokedAt) return undefined;
    if ((key.notBefore !== undefined && now < key.notBefore) || (key.notAfter !== undefined && now >= key.notAfter)) {
      return undefined;
    }
    return snappedKey;
  };
}

export async function verifyKnowledgeAuthorityEnvelopeWithEd25519(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeAuthorityVerificationV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 authority');
  return verifyKnowledgeAuthorityEnvelopeV5Async(input, queryResult, policy, authorization, envelope, { now, expectedKeyringRoot, resolveKey, verifySignature });
}

export async function signKnowledgeKeyRotationWithEd25519(
  record: UnsignedKnowledgeKeyRotationV1,
  privateKey: CryptoKey,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeKeyRotationRecordV1> {
  const snapped = snapshotRotationRecord<UnsignedKnowledgeKeyRotationV1>(record, false);
  const subtle = resolveSubtle(cryptoLike, 'signing');
  const payload = keyRotationPayloadV1({ ...snapped, signature: new Uint8Array([0]) });
  const signature = await subtle.sign({ name: 'Ed25519' }, privateKey, toOwnedArrayBuffer(payload));
  return { ...snapped, publicKey: new Uint8Array(snapped.publicKey), signature: new Uint8Array(signature) };
}

export async function verifyKnowledgeKeyRotationWithEd25519(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeAuthorityKeyringV1> {
  const subtle = resolveSubtle(cryptoLike, 'verification');
  const snappedKeyring = snapshotRotationKeyring(keyring);
  const snappedRecord = snapshotRotationRecord<KnowledgeKeyRotationRecordV1>(record, true);
  const resolveKey = makeRotationResolver(snappedKeyring.keys, now);
  const verifySignature = makeEd25519VerifySignature(subtle);
  await verifyKnowledgeKeyRotationV5Async(snappedKeyring, snappedRecord, { now, resolveKey, verifySignature });
  return {
    ...snappedKeyring,
    keys: snappedKeyring.keys.map((entry) => ({ ...entry, publicKey: new Uint8Array(entry.publicKey) })),
    rotations: snappedKeyring.rotations.map((entry) => ({
      ...entry,
      publicKey: new Uint8Array(entry.publicKey),
      signature: new Uint8Array(entry.signature),
    })),
  };
}

export async function applyKnowledgeKeyRotationWithEd25519(
  keyring: KnowledgeAuthorityKeyringV1,
  record: KnowledgeKeyRotationRecordV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeAuthorityKeyringV1> {
  const subtle = resolveSubtle(cryptoLike, 'verification');
  const snappedKeyring = snapshotRotationKeyring(keyring);
  const snappedRecord = snapshotRotationRecord<KnowledgeKeyRotationRecordV1>(record, true);
  const resolveKey = makeRotationResolver(snappedKeyring.keys, now);
  const verifySignature = makeEd25519VerifySignature(subtle);
  return applyKnowledgeKeyRotationV5Async(snappedKeyring, snappedRecord, { now, resolveKey, verifySignature });
}

export async function signKnowledgeSyncRequestWithEd25519(request: KnowledgeSyncRequestV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeSyncRequestV1> {
  const subtle = resolveSubtle(cryptoLike, 'signing');
  const snapped = snapshotOwnFields<KnowledgeSyncRequestV1>(request, 'V5 sync request');
  if (snapped.algorithm !== 'Ed25519') throw new Error('V5 sync request algorithm must be Ed25519 for this adapter.');
  const payload = syncRequestPayloadV1(snapped);
  const signature = await subtle.sign({ name: 'Ed25519' }, privateKey, toOwnedArrayBuffer(payload));
  return { ...snapped, signature: new Uint8Array(signature) };
}

export async function signKnowledgeSyncResponseWithEd25519(response: KnowledgeSyncResponseV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeSyncResponseV1> {
  const subtle = resolveSubtle(cryptoLike, 'signing');
  const snapped = snapshotOwnFields<KnowledgeSyncResponseV1>(response, 'V5 sync response');
  if (snapped.algorithm !== 'Ed25519') throw new Error('V5 sync response algorithm must be Ed25519 for this adapter.');
  const payload = syncResponsePayloadV1(snapped);
  const signature = await subtle.sign({ name: 'Ed25519' }, privateKey, toOwnedArrayBuffer(payload));
  return { ...snapped, signature: new Uint8Array(signature) };
}

export async function signKnowledgeRunAuthorityWithEd25519(envelope: KnowledgeRunAuthorityEnvelopeV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeRunAuthorityEnvelopeV1> {
  const subtle = resolveSubtle(cryptoLike, 'signing');
  const snapped = snapshotOwnFields<KnowledgeRunAuthorityEnvelopeV1>(envelope, 'V5 run authority envelope');
  if (snapped.algorithm !== 'Ed25519') throw new Error('V5 run authority algorithm must be Ed25519 for this adapter.');
  assertRunAuthorityEnvelopeFields(snapped);
  const payload = runAuthorityPayloadV1(snapped);
  const signature = await subtle.sign({ name: 'Ed25519' }, privateKey, toOwnedArrayBuffer(payload));
  return { ...snapped, signature: new Uint8Array(signature) };
}

export async function verifyKnowledgeRunAuthorityWithEd25519(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeRunAuthorityVerificationV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 run authority');
  return verifyKnowledgeRunAuthorityV5Async(run, envelope, { now, expectedKeyringRoot, resolveKey, verifySignature });
}

export async function verifyKnowledgeSyncRequestWithEd25519(request: KnowledgeSyncRequestV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519SyncVerifier(keyring, now, cryptoLike);
  await verifyKnowledgeSyncRequestV5Async(request, { now, expectedKeyringRoot, resolveKey, verifySignature });
}

export async function verifyKnowledgeSyncResponseWithEd25519(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519SyncVerifier(keyring, now, cryptoLike);
  await verifyKnowledgeSyncResponseV5Async(request, response, { now, expectedKeyringRoot, resolveKey, verifySignature });
}

export async function verifyKnowledgeSyncExchangeWithEd25519(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  keyring: Ed25519AuthorityKeyringV1,
  now: number,
  replayCache: KnowledgeSyncReplayCacheV1,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<void> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519SyncVerifier(keyring, now, cryptoLike);
  await verifyKnowledgeSyncExchangeV5Async(request, response, {
    now,
    expectedKeyringRoot,
    resolveKey,
    verifySignature,
    replayCache,
  });
}

export async function exchangeKnowledgeSyncOverTransportWithEd25519(
  request: KnowledgeSyncRequestV1,
  keyring: Ed25519AuthorityKeyringV1,
  replayCache: KnowledgeSyncReplayCacheV1,
  transport: KnowledgeSyncTransportV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeSyncTransportExchangeResultV1> {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519SyncVerifier(keyring, now, cryptoLike);
  return exchangeKnowledgeSyncOverTransportV5(request, {
    now,
    expectedKeyringRoot,
    resolveKey,
    verifySignature,
    replayCache,
    transport,
  });
}

export async function signKnowledgeExchangeOfferWithEd25519(offer: KnowledgeExchangeOfferV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeExchangeOfferV1> {
  const snapped = snapshotOwnFields<KnowledgeExchangeOfferV1>(offer, 'V5 exchange offer');
  return { ...snapped, signature: await signExchangePayload(snapped.algorithm, exchangeOfferPayloadV1(snapped), privateKey, cryptoLike) };
}

export async function signKnowledgeExchangeDecisionWithEd25519(decision: KnowledgeExchangeDecisionV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeExchangeDecisionV1> {
  const snapped = snapshotOwnFields<KnowledgeExchangeDecisionV1>(decision, 'V5 exchange decision');
  return { ...snapped, signature: await signExchangePayload(snapped.algorithm, exchangeDecisionPayloadV1(snapped), privateKey, cryptoLike) };
}

export async function signKnowledgeExchangeReceiptWithEd25519(receipt: KnowledgeExchangeReceiptV1, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<KnowledgeExchangeReceiptV1> {
  const snapped = snapshotOwnFields<KnowledgeExchangeReceiptV1>(receipt, 'V5 exchange receipt');
  return { ...snapped, signature: await signExchangePayload(snapped.algorithm, exchangeReceiptPayloadV1(snapped), privateKey, cryptoLike) };
}

export async function verifyKnowledgeExchangeOfferWithEd25519(offer: KnowledgeExchangeOfferV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }, expectedRecipient?: string): Promise<void> {
  await verifyKnowledgeExchangeOfferV1(offer, exchangeVerificationOptions(keyring, now, cryptoLike, expectedRecipient));
}

export async function verifyKnowledgeExchangeDecisionWithEd25519(offer: KnowledgeExchangeOfferV1, decision: KnowledgeExchangeDecisionV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): Promise<void> {
  await verifyKnowledgeExchangeDecisionV1(offer, decision, exchangeVerificationOptions(keyring, now, cryptoLike));
}

export async function verifyKnowledgeExchangeReceiptWithEd25519(offer: KnowledgeExchangeOfferV1, receipt: KnowledgeExchangeReceiptV1, keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): Promise<void> {
  await verifyKnowledgeExchangeReceiptV1(offer, receipt, exchangeVerificationOptions(keyring, now, cryptoLike));
}

export async function acceptKnowledgeExchangeTransferWithEd25519(
  offer: KnowledgeExchangeOfferV1,
  imageBytes: Uint8Array,
  keyring: Ed25519AuthorityKeyringV1,
  replayCache: KnowledgeSyncReplayCacheV1,
  now: number,
  cryptoLike?: { subtle: SubtleCrypto },
  expectedRecipient?: string,
): Promise<KnowledgeImageV5> {
  return acceptKnowledgeExchangeTransferV1(offer, imageBytes, { ...exchangeVerificationOptions(keyring, now, cryptoLike, expectedRecipient), replayCache });
}

function exchangeVerificationOptions(keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike: { subtle: SubtleCrypto } | undefined, expectedRecipient?: string): KnowledgeExchangeVerificationOptionsV1 {
  const { expectedKeyringRoot, resolveKey, verifySignature } = ed25519ExchangeVerifier(keyring, now, cryptoLike);
  return { now, expectedKeyringRoot, ...(expectedRecipient === undefined ? {} : { expectedRecipient }), resolveKey, verifySignature };
}

async function signExchangePayload(algorithm: string, payload: Uint8Array, privateKey: CryptoKey, cryptoLike?: { subtle: SubtleCrypto }): Promise<Uint8Array> {
  const subtle = resolveSubtle(cryptoLike, 'signing');
  if (algorithm !== 'Ed25519') throw new Error('V5 exchange algorithm must be Ed25519 for this adapter.');
  return new Uint8Array(await subtle.sign({ name: 'Ed25519' }, privateKey, toOwnedArrayBuffer(payload)));
}

function isValidExchangeKeyTimestamp(value: unknown): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0))
  );
}

function isValidVerificationNow(now: unknown): now is number {
  return typeof now === 'number' && Number.isSafeInteger(now) && now >= 0 && !Object.is(now, -0);
}

function ed25519ExchangeVerifier(keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): { expectedKeyringRoot: Digest | undefined; resolveKey: KnowledgeExchangeVerificationOptionsV1['resolveKey']; verifySignature: KnowledgeExchangeVerificationOptionsV1['verifySignature'] } {
  const subtle = resolveSubtle(cryptoLike, 'verification');
  const snapped = snapshotAuthorityKeyring(keyring);
  // No reason here: the server of @knolo/exchange sends the error to the peer
  // and picks the HTTP status from its words. A name from the record could change
  // the status, and the peer could find out which keys this keyring has.
  const resolveKey = (principal: string, algorithm: string, keyId?: string): Uint8Array | undefined => {
    if (!isValidVerificationNow(now)) throw new Error('V5 exchange verification timestamp is invalid.');
    if (algorithm !== 'Ed25519' || !keyId || !snapped.keys) return undefined;
    const matches = snapped.keys.filter((key) => key.principal === principal && key.keyId === keyId);
    if (matches.length !== 1) return undefined;
    const key = matches[0];
    if (!key.publicKey || key.publicKey.byteLength !== 32) return undefined;
    if (!isValidExchangeKeyTimestamp(key.revokedAt)) throw new Error('V5 exchange keyring revokedAt is malformed.');
    if (!isValidExchangeKeyTimestamp(key.notBefore)) throw new Error('V5 exchange keyring notBefore is malformed.');
    if (!isValidExchangeKeyTimestamp(key.notAfter)) throw new Error('V5 exchange keyring notAfter is malformed.');
    if (key.notBefore !== undefined && key.notAfter !== undefined && key.notBefore >= key.notAfter) throw new Error('V5 exchange keyring notBefore must be before notAfter.');
    if (key.revokedAt !== undefined && now >= key.revokedAt) throw new Error('V5 exchange key is revoked.');
    if ((key.notBefore !== undefined && now < key.notBefore) || (key.notAfter !== undefined && now >= key.notAfter)) throw new Error('V5 exchange key is outside its validity window.');
    return new Uint8Array(key.publicKey);
  };
  const verifySignature = makeEd25519VerifySignature(subtle);
  return { expectedKeyringRoot: snapped.keyringRoot, resolveKey, verifySignature };
}

/** There is no key to check the signature with. The words after it say why. */
function noKeyError(label: string, reason: string): Error {
  return new Error(`${label} signature verification failed. ${reason}`);
}

/** A name from a signed record, when it can be shown in one line of text. */
function shownName(name: string, other: string): string {
  return /^[\w@.:/+-]{1,100}$/.test(name) ? name : other;
}

/** The keys of a signer. With a keyId there is exactly one. */
function signerKeys(
  keyring: SnappedAuthorityKeyring,
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  label: string,
): SnappedAuthorityKey[] {
  const signer = shownName(principal, 'this signer');
  if (algorithm !== 'Ed25519') throw noKeyError(label, `The algorithm of ${signer} must be "Ed25519".`);
  if (!keyring.keys) throw noKeyError(label, 'The keyring must be an object with a keys array without holes.');
  const found = keyring.keys.filter((key) => key.principal === principal && (keyId === undefined || key.keyId === keyId));
  const which = keyId === undefined ? signer : `${signer} with keyId ${shownName(keyId, 'of the signed record')}`;
  if (found.length === 0) throw noKeyError(label, `The keyring has no key of ${which}.`);
  if (keyId !== undefined && found.length > 1) throw noKeyError(label, `The keyring has more than one key of ${which}.`);
  return found;
}

function publicKeyBytes(key: SnappedAuthorityKey, signer: string, label: string): Uint8Array {
  if (!key.publicKey) throw noKeyError(label, `The publicKey of ${signer} in the keyring must be a Uint8Array with 32 bytes.`);
  return new Uint8Array(key.publicKey);
}

function assertValidAuthorityKeyTimestamps(
  key: { revokedAt?: unknown; notBefore?: unknown; notAfter?: unknown },
  label: string,
): void {
  if (!isValidExchangeKeyTimestamp(key.revokedAt)) throw new Error(`${label} keyring revokedAt is malformed.`);
  if (!isValidExchangeKeyTimestamp(key.notBefore)) throw new Error(`${label} keyring notBefore is malformed.`);
  if (!isValidExchangeKeyTimestamp(key.notAfter)) throw new Error(`${label} keyring notAfter is malformed.`);
  if (key.notBefore !== undefined && key.notAfter !== undefined && key.notBefore >= key.notAfter) throw new Error(`${label} keyring notBefore must be before notAfter.`);
}

function ed25519AuthorityVerifier(keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike: { subtle: SubtleCrypto } | undefined, label: string): { subtle: SubtleCrypto; expectedKeyringRoot: Digest | undefined; resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined; verifySignature: KnowledgeSyncMessageAsyncVerificationOptionsV1['verifySignature'] } {
  const subtle = resolveSubtle(cryptoLike, 'verification');
  const snapped = snapshotAuthorityKeyring(keyring);
  const resolveKey = (principal: string, algorithm: string, keyId?: string): Uint8Array | undefined => {
    if (!isValidVerificationNow(now)) return undefined;
    const principalKeys = signerKeys(snapped, principal, algorithm, keyId, label);
    const signer = shownName(principal, 'this signer');
    if (keyId !== undefined) {
      const key = principalKeys[0];
      const publicKey = publicKeyBytes(key, signer, label);
      assertValidAuthorityKeyTimestamps(key, label);
      const revokedAt = key.revokedAt as number | undefined;
      const notBefore = key.notBefore as number | undefined;
      const notAfter = key.notAfter as number | undefined;
      if (revokedAt !== undefined && now >= revokedAt) throw noKeyError(label, `The key of ${signer} was revoked at ${revokedAt}, and now is ${now}.`);
      if (notBefore !== undefined && now < notBefore) throw noKeyError(label, `The key of ${signer} is valid from ${notBefore}, and now is ${now}.`);
      if (notAfter !== undefined && now >= notAfter) throw noKeyError(label, `The key of ${signer} expired at ${notAfter}, and now is ${now}.`);
      return publicKey;
    }
    const seenKeyIds = new Set<string>();
    const active: Uint8Array[] = [];
    for (const key of principalKeys) {
      if (typeof key.keyId !== 'string' || key.keyId.length === 0 || seenKeyIds.has(key.keyId)) throw noKeyError(label, `Every key of ${signer} in the keyring needs its own keyId.`);
      seenKeyIds.add(key.keyId);
      assertValidAuthorityKeyTimestamps(key, label);
      const publicKey = publicKeyBytes(key, signer, label);
      const revokedAt = key.revokedAt as number | undefined;
      const notBefore = key.notBefore as number | undefined;
      const notAfter = key.notAfter as number | undefined;
      const isActive = (revokedAt === undefined || now < revokedAt) && (notBefore === undefined || notBefore <= now) && (notAfter === undefined || now < notAfter);
      if (isActive) active.push(publicKey);
    }
    if (active.length === 0) throw noKeyError(label, `No key of ${signer} in the keyring is valid at ${now}.`);
    if (active.length > 1) throw noKeyError(label, `The keyring has ${active.length} valid keys of ${signer}, so the signed record needs a keyId.`);
    return active[0];
  };
  const verifySignature = makeEd25519VerifySignature(subtle);
  return { subtle, expectedKeyringRoot: snapped.keyringRoot, resolveKey, verifySignature };
}

function ed25519SyncVerifier(keyring: Ed25519AuthorityKeyringV1, now: number, cryptoLike?: { subtle: SubtleCrypto }): { subtle: SubtleCrypto; expectedKeyringRoot: Digest | undefined; resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined; verifySignature: KnowledgeSyncMessageAsyncVerificationOptionsV1['verifySignature'] } {
  return ed25519AuthorityVerifier(keyring, now, cryptoLike, 'V5 sync');
}

export type { KnowledgeDelegationV1 };
