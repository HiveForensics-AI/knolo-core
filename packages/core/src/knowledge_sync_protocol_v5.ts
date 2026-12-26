import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  syncSummaryRootV1,
  type KnowledgeSyncRelationV1,
  type KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';
import type { Ed25519AuthorityKeyringV1 } from './knowledge_crypto_v5.js';

export type KnowledgeSyncRequestV1 = {
  version: 1;
  kind: 'sync-request';
  requestId: Digest;
  sender: string;
  summary: KnowledgeSyncSummaryV1;
  wantObjectIds: Digest[];
  wantEventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncResponseV1 = {
  version: 1;
  kind: 'sync-response';
  requestRoot: Digest;
  responder: string;
  summary: KnowledgeSyncSummaryV1;
  relation: KnowledgeSyncRelationV1;
  objectIds: Digest[];
  eventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncMessageVerificationOptionsV1 = {
  now: number;
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeSyncMessageAsyncVerificationOptionsV1 = Omit<KnowledgeSyncMessageVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

export function createKnowledgeSyncRequestV1(input: Omit<KnowledgeSyncRequestV1, 'requestId' | 'signature'>): KnowledgeSyncRequestV1 {
  const snap = snapshotRequest(input, false, false, false);
  const requestId = expectedRequestId(snap);
  return { ...snap, requestId, signature: new Uint8Array() };
}

export function createKnowledgeSyncResponseV1(input: Omit<KnowledgeSyncResponseV1, 'requestRoot' | 'signature'> & { request: KnowledgeSyncRequestV1 }): KnowledgeSyncResponseV1 {
  if (!isPlainObject(input)) throw malformed('response', 'It must be a plain object.');
  const rawRequest = ownField(input, 'request');
  const requestRoot = syncRequestRootV1(rawRequest as KnowledgeSyncRequestV1);
  const snap = snapshotResponse(input, false, false, requestRoot);
  return { ...snap, signature: new Uint8Array() };
}

export function syncRequestPayloadV1(request: KnowledgeSyncRequestV1): Uint8Array {
  return syncRequestPayloadFromSnapshot(snapshotRequest(request, false, true, false));
}

export function syncResponsePayloadV1(response: KnowledgeSyncResponseV1): Uint8Array {
  return syncResponsePayloadFromSnapshot(snapshotResponse(response, false, false));
}

export function syncRequestRootV1(request: KnowledgeSyncRequestV1): Digest {
  return syncRequestRootFromSnapshot(snapshotRequest(request, false, true, true));
}

export function syncResponseRootV1(response: KnowledgeSyncResponseV1): Digest {
  return syncResponseRootFromSnapshot(snapshotResponse(response, false, true));
}

export function verifyKnowledgeSyncRequestV5(request: KnowledgeSyncRequestV1, options: KnowledgeSyncMessageVerificationOptionsV1): void {
  const opts = snapshotVerificationOptions(options);
  const requestSnap = snapshotRequest(request, true, true, true);
  validateMessageTime(requestSnap.issuedAt, requestSnap.expiresAt, opts.now as number);
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync request keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(opts.resolveKey(requestSnap.sender, requestSnap.algorithm, requestSnap.keyId));
  if (!key || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = opts.verifySignature(requestSnap.algorithm, key, syncRequestPayloadFromSnapshot(requestSnap), requestSnap.signature.slice());
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export async function verifyKnowledgeSyncRequestV5Async(request: KnowledgeSyncRequestV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const requestSnap = snapshotRequest(request, true, true, true);
  validateMessageTime(requestSnap.issuedAt, requestSnap.expiresAt, opts.now as number);
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync request keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(opts.resolveKey(requestSnap.sender, requestSnap.algorithm, requestSnap.keyId));
  if (!key || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = await opts.verifySignature(requestSnap.algorithm, key, syncRequestPayloadFromSnapshot(requestSnap), requestSnap.signature.slice());
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export function verifyKnowledgeSyncResponseV5(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageVerificationOptionsV1): void {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(responseSnap.issuedAt, responseSnap.expiresAt, opts.now as number);
  const requestSnap = snapshotRequest(request, true, true, true);
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap)) throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(opts.resolveKey(responseSnap.responder, responseSnap.algorithm, responseSnap.keyId));
  if (!key || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = opts.verifySignature(responseSnap.algorithm, key, syncResponsePayloadFromSnapshot(responseSnap), responseSnap.signature.slice());
  if (verified !== true) throw new Error('V5 sync response signature verification failed.');
}

export async function verifyKnowledgeSyncResponseV5Async(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(responseSnap.issuedAt, responseSnap.expiresAt, opts.now as number);
  const requestSnap = snapshotRequest(request, true, true, true);
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap)) throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(opts.resolveKey(responseSnap.responder, responseSnap.algorithm, responseSnap.keyId));
  if (!key || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = await opts.verifySignature(responseSnap.algorithm, key, syncResponsePayloadFromSnapshot(responseSnap), responseSnap.signature.slice());
  if (verified !== true) throw new Error('V5 sync response signature verification failed.');
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const weakRefDeref = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationRegistryUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const objectToString = Object.prototype.toString;
const errorIsError = (Error as { isError?: (value: unknown) => boolean }).isError;
const noop = (): void => {};

function hasErrorBrand(value: object): boolean {
  if (errorIsError?.(value) || value instanceof Error) return true;
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) return true;
    return objectToString.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasInternalSlot(fn: (() => unknown) | undefined, value: unknown): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typedArrayTagGetter) {
    try {
      if (typedArrayTagGetter.call(value) !== undefined) return true;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(dataViewByteLengthGetter, value)) return true;
  if (hasInternalSlot(arrayBufferByteLengthGetter, value)) return true;
  if (hasInternalSlot(sharedArrayBufferByteLengthGetter, value)) return true;
  if (hasInternalSlot(mapSizeGetter, value)) return true;
  if (hasInternalSlot(setSizeGetter, value)) return true;
  if (hasInternalSlot(dateValueOf, value)) return true;
  if (hasInternalSlot(regExpSourceGetter, value)) return true;
  if (hasInternalSlot(numberValueOf, value)) return true;
  if (hasInternalSlot(stringValueOf, value)) return true;
  if (hasInternalSlot(booleanValueOf, value)) return true;
  if (hasInternalSlot(symbolValueOf, value)) return true;
  if (hasInternalSlot(bigIntValueOf, value)) return true;
  if (value instanceof Array || value instanceof Date || value instanceof RegExp) return true;
  try { weakMapHas.call(value, value); return true; } catch { /* not a WeakMap */ }
  try { weakSetHas.call(value, value); return true; } catch { /* not a WeakSet */ }
  if (weakRefDeref) {
    try { weakRefDeref.call(value); return true; } catch { /* not a WeakRef */ }
  }
  if (finalizationRegistryUnregister) {
    try { finalizationRegistryUnregister.call(value, SENTINEL_TARGET); return true; } catch { /* not a FinalizationRegistry */ }
  }
  try { promiseThen.call(value, noop, noop); return true; } catch { /* not a Promise */ }
  if (hasErrorBrand(value)) return true;
  const tag = objectToString.call(value);
  if (tag === '[object Arguments]') return true;
  return false;
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T extends object, K extends keyof T>(value: T, key: K): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !isBuiltInExotic(value);
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (typedArrayTagGetter) {
    try {
      return typedArrayTagGetter.call(value) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  return value instanceof Uint8Array;
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : value.buffer;
    if (arrayBufferDetachedGetter) {
      try {
        if (arrayBufferDetachedGetter.call(buffer) === true) return null;
      } catch {
        /* SharedArrayBuffer has no detached getter */
      }
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? (typedArrayByteOffsetGetter.call(value) as number)
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? (typedArrayByteLengthGetter.call(value) as number)
      : value.byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    return null;
  }
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function snapshotVerificationOptions<T extends KnowledgeSyncMessageVerificationOptionsV1 | KnowledgeSyncMessageAsyncVerificationOptionsV1>(options: T): {
  now: unknown;
  expectedKeyringRoot: unknown;
  resolveKey: unknown;
  verifySignature: unknown;
} {
  if (!isPlainObject(options)) throw new Error('V5 sync verification options must be an object.');
  return {
    now: ownField(options, 'now'),
    expectedKeyringRoot: ownField(options, 'expectedKeyringRoot'),
    resolveKey: ownField(options, 'resolveKey'),
    verifySignature: ownField(options, 'verifySignature'),
  };
}

function syncRequestPayloadFromSnapshot(request: KnowledgeSyncRequestV1): Uint8Array {
  return canonicalCbor({
    algorithm: request.algorithm,
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    keyringRoot: request.keyringRoot ?? null,
    keyId: request.keyId ?? null,
    kind: request.kind,
    nonce: request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    summary: request.summary.summaryRoot,
    version: request.version,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
  } as unknown as CborValue);
}

function syncResponsePayloadFromSnapshot(response: KnowledgeSyncResponseV1): Uint8Array {
  return canonicalCbor({
    algorithm: response.algorithm,
    eventIds: response.eventIds,
    expiresAt: response.expiresAt,
    issuedAt: response.issuedAt,
    keyringRoot: response.keyringRoot ?? null,
    keyId: response.keyId ?? null,
    kind: response.kind,
    objectIds: response.objectIds,
    relation: response.relation,
    requestRoot: response.requestRoot,
    responder: response.responder,
    summary: response.summary.summaryRoot,
    version: response.version,
  } as unknown as CborValue);
}

function syncRequestRootFromSnapshot(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain('sync-request', canonicalCbor({ payload: syncRequestPayloadFromSnapshot(request), signature: request.signature } as unknown as CborValue));
}

function syncResponseRootFromSnapshot(response: KnowledgeSyncResponseV1): Digest {
  return digestDomain('sync-response', canonicalCbor({ payload: syncResponsePayloadFromSnapshot(response), signature: response.signature } as unknown as CborValue));
}

const TEXT = 'a string that is not blank.';
const DIGEST = '"sha256-" and 64 lowercase hex digits.';
const TIME = `a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`;
const RELATIONS = ['equal', 'local-ahead', 'remote-ahead', 'diverged'];
const SUMMARY = 'It must come from createKnowledgeSyncSummaryV1().';

function malformed(record: 'request' | 'response' | 'summary', reason: string): Error {
  return new Error(`Malformed V5 sync ${record}. ${reason}`);
}

function snapshotRequest(request: unknown, requireSignature: boolean, requireRequestId: boolean, requireSignatureType: boolean): KnowledgeSyncRequestV1 {
  if (!isPlainObject(request)) throw malformed('request', 'It must be a plain object.');
  const version = ownField(request, 'version');
  const kind = ownField(request, 'kind');
  const requestId = ownField(request, 'requestId');
  const sender = ownField(request, 'sender');
  const algorithm = ownField(request, 'algorithm');
  const keyId = ownField(request, 'keyId');
  const rawNonce = ownField(request, 'nonce');
  const rawSignature = ownField(request, 'signature');
  const rawSummary = ownField(request, 'summary');
  const rawWantObjectIds = ownField(request, 'wantObjectIds');
  const rawWantEventIds = ownField(request, 'wantEventIds');
  const issuedAt = ownField(request, 'issuedAt');
  const expiresAt = ownField(request, 'expiresAt');
  const keyringRoot = ownField(request, 'keyringRoot');
  const nonce = copyNonDetachedBytes(rawNonce);
  let signature: Uint8Array;
  if (requireSignature || requireSignatureType) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied || (requireSignature && copied.length === 0)) throw malformed('request', `signature must be ${requireSignature ? 'a Uint8Array that is not empty' : 'a Uint8Array'}.`);
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw malformed('request', 'signature must be a Uint8Array.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (version !== 1) throw malformed('request', 'version must be 1.');
  if (kind !== 'sync-request') throw malformed('request', 'kind must be "sync-request".');
  if (requireRequestId && (typeof requestId !== 'string' || !requestId)) throw malformed('request', `requestId must be ${DIGEST}`);
  if (typeof sender !== 'string' || !sender.trim()) throw malformed('request', `sender must be ${TEXT}`);
  if (typeof algorithm !== 'string' || !algorithm.trim()) throw malformed('request', `algorithm must be ${TEXT}`);
  if (keyId !== undefined && (typeof keyId !== 'string' || !keyId.trim())) throw malformed('request', `keyId must be ${TEXT}`);
  if (!nonce || nonce.length === 0 || nonce.length > 64) throw malformed('request', 'nonce must be a Uint8Array with 1 to 64 bytes.');
  const summary = snapshotSummary(rawSummary);
  const wantObjectIds = snapshotIds(rawWantObjectIds as Digest[], 'wantObjectIds');
  const wantEventIds = snapshotIds(rawWantEventIds as Digest[], 'wantEventIds');
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest, 'keyringRoot');
  const snap: KnowledgeSyncRequestV1 = {
    version: 1,
    kind: 'sync-request',
    requestId: requireRequestId ? (requestId as Digest) : '',
    sender,
    summary,
    wantObjectIds,
    wantEventIds,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    ...(keyringRoot !== undefined ? { keyringRoot: keyringRoot as Digest } : {}),
    nonce,
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
  if (requireRequestId) {
    validateDigest(requestId as Digest, 'requestId');
    if (requestId !== expectedRequestId(snap)) throw new Error('V5 sync request ID mismatch.');
  }
  return snap;
}

function snapshotResponse(response: unknown, requireSignature: boolean, requireSignatureType: boolean, overrideRequestRoot?: Digest): KnowledgeSyncResponseV1 {
  if (!isPlainObject(response)) throw malformed('response', 'It must be a plain object.');
  const version = ownField(response, 'version');
  const kind = ownField(response, 'kind');
  const requestRoot = overrideRequestRoot !== undefined ? overrideRequestRoot : ownField(response, 'requestRoot');
  const responder = ownField(response, 'responder');
  const algorithm = ownField(response, 'algorithm');
  const relation = ownField(response, 'relation');
  const keyId = ownField(response, 'keyId');
  const rawSignature = ownField(response, 'signature');
  const rawSummary = ownField(response, 'summary');
  const rawObjectIds = ownField(response, 'objectIds');
  const rawEventIds = ownField(response, 'eventIds');
  const issuedAt = ownField(response, 'issuedAt');
  const expiresAt = ownField(response, 'expiresAt');
  const keyringRoot = ownField(response, 'keyringRoot');
  let signature: Uint8Array;
  if (requireSignature || requireSignatureType) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied || (requireSignature && copied.length === 0)) throw malformed('response', `signature must be ${requireSignature ? 'a Uint8Array that is not empty' : 'a Uint8Array'}.`);
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw malformed('response', 'signature must be a Uint8Array.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (version !== 1) throw malformed('response', 'version must be 1.');
  if (kind !== 'sync-response') throw malformed('response', 'kind must be "sync-response".');
  if (typeof requestRoot !== 'string' || !requestRoot) throw malformed('response', `requestRoot must be ${DIGEST}`);
  if (typeof responder !== 'string' || !responder.trim()) throw malformed('response', `responder must be ${TEXT}`);
  if (typeof algorithm !== 'string' || !algorithm.trim()) throw malformed('response', `algorithm must be ${TEXT}`);
  if (typeof relation !== 'string' || !RELATIONS.includes(relation)) throw malformed('response', `relation must be one of ${RELATIONS.join(', ')}.`);
  if (keyId !== undefined && (typeof keyId !== 'string' || !keyId.trim())) throw malformed('response', `keyId must be ${TEXT}`);
  const summary = snapshotSummary(rawSummary);
  validateDigest(requestRoot as Digest, 'requestRoot');
  const objectIds = snapshotIds(rawObjectIds as Digest[], 'objectIds');
  const eventIds = snapshotIds(rawEventIds as Digest[], 'eventIds');
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest, 'keyringRoot');
  return {
    version: 1,
    kind: 'sync-response',
    requestRoot: requestRoot as Digest,
    responder,
    summary,
    relation: relation as KnowledgeSyncRelationV1,
    objectIds,
    eventIds,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    ...(keyringRoot !== undefined ? { keyringRoot: keyringRoot as Digest } : {}),
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
}

function snapshotSummary(summary: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(summary)) throw malformed('summary', SUMMARY);
  const version = ownField(summary, 'version');
  const sequence = ownField(summary, 'sequence');
  const rawParents = ownField(summary, 'parents');
  const stateRoot = ownField(summary, 'stateRoot');
  const commitDigest = ownField(summary, 'commitDigest');
  const objectRoot = ownField(summary, 'objectRoot');
  const eventRoot = ownField(summary, 'eventRoot');
  const summaryRoot = ownField(summary, 'summaryRoot');
  const keyringRoot = ownField(summary, 'keyringRoot');
  if (version !== 1 || !isNonNegativeSafeInt(sequence) || sequence < 1 || !Array.isArray(rawParents)) throw malformed('summary', SUMMARY);
  const parents: Digest[] = [];
  try {
    validateDigest(stateRoot as Digest);
    validateDigest(commitDigest as Digest);
    validateDigest(objectRoot as Digest);
    validateDigest(eventRoot as Digest);
    validateDigest(summaryRoot as Digest);
    if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
    const parentCount = rawParents.length;
    if (!isNonNegativeSafeInt(parentCount)) throw new Error('Malformed V5 sync summary parents.');
    const seenParents = new Set<string>();
    for (let index = 0; index < parentCount; index += 1) {
      if (!hasOwn(rawParents, String(index))) throw new Error('Sparse V5 sync summary parents.');
      const parent = rawParents[index];
      validateDigest(parent);
      if (seenParents.has(parent)) throw new Error('Duplicate V5 sync summary parent.');
      seenParents.add(parent);
      parents.push(parent);
    }
  } catch {
    throw malformed('summary', SUMMARY);
  }
  const snap: KnowledgeSyncSummaryV1 = {
    version: 1,
    sequence,
    parents,
    stateRoot: stateRoot as Digest,
    commitDigest: commitDigest as Digest,
    objectRoot: objectRoot as Digest,
    eventRoot: eventRoot as Digest,
    summaryRoot: summaryRoot as Digest,
    ...(keyringRoot !== undefined ? { keyringRoot: keyringRoot as Digest } : {}),
  };
  if (syncSummaryRootV1(snap) !== summaryRoot) throw malformed('summary', 'Its summaryRoot does not fit the other fields.');
  return snap;
}
function snapshotIds(ids: Digest[], name: string): Digest[] {
  const invalid = (reason: string): Error => new Error(`Invalid V5 sync digest list. ${name}${reason}`);
  if (!Array.isArray(ids)) throw invalid(' must be an array.');
  const length = ids.length;
  if (!isNonNegativeSafeInt(length)) throw invalid(' must be an array.');
  const copied: Digest[] = [];
  for (let index = 0; index < length; index += 1) {
    if (!hasOwn(ids, String(index))) throw invalid(`[${index}] is missing.`);
    const item = ids[index];
    try {
      validateDigest(item);
    } catch {
      throw invalid(`[${index}] must be ${DIGEST}`);
    }
    if (index > 0) {
      const order = compareUtf8(copied[index - 1], item);
      if (order === 0) throw invalid(`[${index}] is the same as the one before it.`);
      if (order > 0) throw invalid(` must be sorted: entry ${index} must come before entry ${index - 1}.`);
    }
    copied.push(item);
  }
  return copied;
}
function validateDigest(digest: Digest, name?: string): void {
  try {
    // digestBytes calls String() on a wrong value for its own message.
    if (typeof digest !== 'string') throw new Error('Not a string.');
    digestBytes(digest);
  } catch {
    throw new Error(`Invalid V5 sync digest.${name === undefined ? '' : ` ${name} must be ${DIGEST}`}`);
  }
}
function expectedRequestId(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain('sync-request-id', canonicalCbor({
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    nonce: request.nonce,
    sender: request.sender,
    summaryRoot: request.summary.summaryRoot,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
    version: 1,
  } as unknown as CborValue));
}
function validateWindow(issuedAt: number, expiresAt: number): void {
  const invalid = (reason: string): Error => new Error(`Invalid V5 sync message window. ${reason}`);
  if (!isNonNegativeSafeInt(issuedAt)) throw invalid(`issuedAt must be ${TIME}`);
  if (!isNonNegativeSafeInt(expiresAt)) throw invalid(`expiresAt must be ${TIME}`);
  if (issuedAt >= expiresAt) throw invalid('expiresAt must be later than issuedAt.');
}
function validateMessageTime(issuedAt: number, expiresAt: number, now: number): void {
  const outside = (reason: string): Error => new Error(`V5 sync message is outside its validity window. ${reason}`);
  if (!isNonNegativeSafeInt(now)) throw outside(`now must be ${TIME}`);
  if (issuedAt > now || now >= expiresAt) throw outside(`It was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`);
}
function compareUtf8(left: string, right: string): number {
  if (left === right) return 0;
  let i = 0;
  let j = 0;
  const leftLen = left.length;
  const rightLen = right.length;
  while (i < leftLen && j < rightLen) {
    let lc = left.charCodeAt(i);
    let rc = right.charCodeAt(j);
    if (lc === rc && (lc < 0xd800 || lc > 0xdfff)) {
      i++;
      j++;
      continue;
    }
    if (lc >= 0xd800 && lc <= 0xdfff) {
      if (lc <= 0xdbff && i + 1 < leftLen) {
        const low = left.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          lc = ((lc - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
          i += 2;
        } else {
          lc = 0xfffd;
          i++;
        }
      } else {
        lc = 0xfffd;
        i++;
      }
    } else {
      i++;
    }
    if (rc >= 0xd800 && rc <= 0xdfff) {
      if (rc <= 0xdbff && j + 1 < rightLen) {
        const low = right.charCodeAt(j + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          rc = ((rc - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
          j += 2;
        } else {
          rc = 0xfffd;
          j++;
        }
      } else {
        rc = 0xfffd;
        j++;
      }
    } else {
      j++;
    }
    if (lc !== rc) return lc < rc ? -1 : 1;
  }
  return i < leftLen ? 1 : j < rightLen ? -1 : 0;
}
