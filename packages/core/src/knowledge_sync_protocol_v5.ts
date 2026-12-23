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
  if (!isPlainObject(input)) throw new Error('Malformed V5 sync response.');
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
  if (opts.expectedKeyringRoot !== undefined) validateDigest(opts.expectedKeyringRoot as Digest);
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync request keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(
    Reflect.apply(opts.resolveKey as (...args: unknown[]) => unknown, undefined, [
      requestSnap.sender,
      requestSnap.algorithm,
      requestSnap.keyId,
    ])
  );
  if (!key || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = Reflect.apply(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [requestSnap.algorithm, key, syncRequestPayloadFromSnapshot(requestSnap), requestSnap.signature.slice()]
  );
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export async function verifyKnowledgeSyncRequestV5Async(request: KnowledgeSyncRequestV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const requestSnap = snapshotRequest(request, true, true, true);
  validateMessageTime(requestSnap.issuedAt, requestSnap.expiresAt, opts.now as number);
  if (opts.expectedKeyringRoot !== undefined) validateDigest(opts.expectedKeyringRoot as Digest);
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync request keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(
    Reflect.apply(opts.resolveKey as (...args: unknown[]) => unknown, undefined, [
      requestSnap.sender,
      requestSnap.algorithm,
      requestSnap.keyId,
    ])
  );
  if (!key || key.length === 0) throw new Error('V5 sync request signature verification failed.');
  const verified = await Reflect.apply(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [requestSnap.algorithm, key, syncRequestPayloadFromSnapshot(requestSnap), requestSnap.signature.slice()]
  );
  if (verified !== true) throw new Error('V5 sync request signature verification failed.');
}

export function verifyKnowledgeSyncResponseV5(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageVerificationOptionsV1): void {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(responseSnap.issuedAt, responseSnap.expiresAt, opts.now as number);
  const requestSnap = snapshotRequest(request, true, true, true);
  if (opts.expectedKeyringRoot !== undefined) validateDigest(opts.expectedKeyringRoot as Digest);
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap)) throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(
    Reflect.apply(opts.resolveKey as (...args: unknown[]) => unknown, undefined, [
      responseSnap.responder,
      responseSnap.algorithm,
      responseSnap.keyId,
    ])
  );
  if (!key || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = Reflect.apply(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [responseSnap.algorithm, key, syncResponsePayloadFromSnapshot(responseSnap), responseSnap.signature.slice()]
  );
  if (verified !== true) throw new Error('V5 sync response signature verification failed.');
}

export async function verifyKnowledgeSyncResponseV5Async(request: KnowledgeSyncRequestV1, response: KnowledgeSyncResponseV1, options: KnowledgeSyncMessageAsyncVerificationOptionsV1): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(responseSnap.issuedAt, responseSnap.expiresAt, opts.now as number);
  const requestSnap = snapshotRequest(request, true, true, true);
  if (opts.expectedKeyringRoot !== undefined) validateDigest(opts.expectedKeyringRoot as Digest);
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap)) throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 sync response keyring root mismatch.');
  if (typeof opts.resolveKey !== 'function' || typeof opts.verifySignature !== 'function') throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(
    Reflect.apply(opts.resolveKey as (...args: unknown[]) => unknown, undefined, [
      responseSnap.responder,
      responseSnap.algorithm,
      responseSnap.keyId,
    ])
  );
  if (!key || key.length === 0) throw new Error('V5 sync response signature verification failed.');
  const verified = await Reflect.apply(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [responseSnap.algorithm, key, syncResponsePayloadFromSnapshot(responseSnap), responseSnap.signature.slice()]
  );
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
  if (errorIsError?.(value)) return true;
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
  try { weakMapHas.call(value, value); return true; } catch { /* not a WeakMap */ }
  try { weakSetHas.call(value, value); return true; } catch { /* not a WeakSet */ }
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
    const byteOffset = typedArrayByteOffsetGetter
      ? (typedArrayByteOffsetGetter.call(value) as number)
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? (typedArrayByteLengthGetter.call(value) as number)
      : value.byteLength;
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0 ||
      Object.is(byteOffset, -0) ||
      Object.is(byteLength, -0)
    ) {
      return null;
    }
    if (arrayBufferByteLengthGetter) {
      try {
        const backingLen = arrayBufferByteLengthGetter.call(buffer) as number;
        if ((buffer as { detached?: unknown }).detached === true) return null;
        if (backingLen === 0) {
          try {
            new Uint8Array(buffer as ArrayBuffer);
          } catch {
            return null;
          }
        }
        if (byteOffset + byteLength > backingLen) return null;
      } catch {
        if (sharedArrayBufferByteLengthGetter) {
          const sharedLen = sharedArrayBufferByteLengthGetter.call(buffer) as number;
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
  } catch {
    return null;
  }
}

function isValidProtocolToken(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.includes('\u0000')) {
    return false;
  }
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return false;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function assertDenseArrayFast(value: unknown, message: string): void {
  if (!Array.isArray(value)) throw new Error(message);
  const len = value.length;
  if (!isNonNegativeSafeInt(len) || Object.keys(value).length < len) {
    throw new Error(message);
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

function snapshotRequest(request: unknown, requireSignature: boolean, requireRequestId: boolean, requireSignatureType: boolean): KnowledgeSyncRequestV1 {
  if (!isPlainObject(request)) throw new Error('Malformed V5 sync request.');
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
    if (!copied || (requireSignature && copied.length === 0)) throw new Error('Malformed V5 sync request.');
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw new Error('Malformed V5 sync request.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (
    version !== 1 ||
    kind !== 'sync-request' ||
    (requireRequestId && (typeof requestId !== 'string' || !requestId)) ||
    !isValidProtocolToken(sender) ||
    !isValidProtocolToken(algorithm) ||
    (keyId !== undefined && !isValidProtocolToken(keyId)) ||
    !nonce ||
    nonce.length === 0 ||
    nonce.length > 64
  ) {
    throw new Error('Malformed V5 sync request.');
  }
  assertDenseArrayFast(rawWantObjectIds, 'Invalid V5 sync digest list.');
  assertDenseArrayFast(rawWantEventIds, 'Invalid V5 sync digest list.');
  const summary = snapshotSummary(rawSummary);
  const wantObjectIds = snapshotIds(rawWantObjectIds as Digest[]);
  const wantEventIds = snapshotIds(rawWantEventIds as Digest[]);
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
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
    validateDigest(requestId as Digest);
    if (requestId !== expectedRequestId(snap)) throw new Error('V5 sync request ID mismatch.');
  }
  return snap;
}

function snapshotResponse(response: unknown, requireSignature: boolean, requireSignatureType: boolean, overrideRequestRoot?: Digest): KnowledgeSyncResponseV1 {
  if (!isPlainObject(response)) throw new Error('Malformed V5 sync response.');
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
    if (!copied || (requireSignature && copied.length === 0)) throw new Error('Malformed V5 sync response.');
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw new Error('Malformed V5 sync response.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (
    version !== 1 ||
    kind !== 'sync-response' ||
    typeof requestRoot !== 'string' ||
    !requestRoot ||
    !isValidProtocolToken(responder) ||
    !isValidProtocolToken(algorithm) ||
    typeof relation !== 'string' ||
    !['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation) ||
    (keyId !== undefined && !isValidProtocolToken(keyId))
  ) {
    throw new Error('Malformed V5 sync response.');
  }
  assertDenseArrayFast(rawObjectIds, 'Invalid V5 sync digest list.');
  assertDenseArrayFast(rawEventIds, 'Invalid V5 sync digest list.');
  const summary = snapshotSummary(rawSummary);
  validateDigest(requestRoot as Digest);
  const objectIds = snapshotIds(rawObjectIds as Digest[]);
  const eventIds = snapshotIds(rawEventIds as Digest[]);
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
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
  if (!isPlainObject(summary)) throw new Error('Malformed V5 sync summary.');
  const version = ownField(summary, 'version');
  const sequence = ownField(summary, 'sequence');
  const rawParents = ownField(summary, 'parents');
  const stateRoot = ownField(summary, 'stateRoot');
  const commitDigest = ownField(summary, 'commitDigest');
  const objectRoot = ownField(summary, 'objectRoot');
  const eventRoot = ownField(summary, 'eventRoot');
  const summaryRoot = ownField(summary, 'summaryRoot');
  const keyringRoot = ownField(summary, 'keyringRoot');
  if (version !== 1 || !isNonNegativeSafeInt(sequence) || sequence < 1 || !Array.isArray(rawParents)) throw new Error('Malformed V5 sync summary.');
  assertDenseArrayFast(rawParents, 'Malformed V5 sync summary.');
  const parents: Digest[] = [];
  try {
    validateDigest(stateRoot as Digest);
    validateDigest(commitDigest as Digest);
    validateDigest(objectRoot as Digest);
    validateDigest(eventRoot as Digest);
    validateDigest(summaryRoot as Digest);
    if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
    const seenParents = new Set<string>();
    for (let index = 0; index < rawParents.length; index += 1) {
      if (!hasOwn(rawParents, String(index))) throw new Error('Sparse V5 sync summary parents.');
      const parent = rawParents[index];
      validateDigest(parent);
      if (seenParents.has(parent)) throw new Error('Duplicate V5 sync summary parent.');
      seenParents.add(parent);
      parents.push(parent);
    }
  } catch {
    throw new Error('Malformed V5 sync summary.');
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
  if (syncSummaryRootV1(snap) !== summaryRoot) throw new Error('Malformed V5 sync summary.');
  return snap;
}
function snapshotIds(ids: Digest[]): Digest[] {
  if (!Array.isArray(ids)) throw new Error('Invalid V5 sync digest list.');
  const copied: Digest[] = [];
  for (let index = 0; index < ids.length; index += 1) {
    if (!hasOwn(ids, String(index))) throw new Error('Invalid V5 sync digest list.');
    const item = ids[index];
    try {
      validateDigest(item);
    } catch {
      throw new Error('Invalid V5 sync digest list.');
    }
    if (index > 0 && compareUtf8(copied[index - 1], item) >= 0) throw new Error('Invalid V5 sync digest list.');
    copied.push(item);
  }
  return copied;
}
function validateDigest(digest: Digest): void {
  if (typeof digest !== 'string') throw new Error('Invalid V5 sync digest.');
  digestBytes(digest);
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
function validateWindow(issuedAt: number, expiresAt: number): void { if (!isNonNegativeSafeInt(issuedAt) || !isNonNegativeSafeInt(expiresAt) || issuedAt >= expiresAt) throw new Error('Invalid V5 sync message window.'); }
function validateMessageTime(issuedAt: number, expiresAt: number, now: number): void { if (!isNonNegativeSafeInt(now) || issuedAt > now || now >= expiresAt) throw new Error('V5 sync message is outside its validity window.'); }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
