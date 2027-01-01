import {
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
} from './knowledge_sync_wire_v5.js';
import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type KnowledgeImageV5,
  type Digest,
} from './knowledge_image_v5.js';
import {
  verifyKnowledgeSyncSummaryV5,
} from './knowledge_sync_v5.js';
import {
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
  type KnowledgeSyncMessageAsyncVerificationOptionsV1,
  type KnowledgeSyncMessageVerificationOptionsV1,
  type KnowledgeSyncRequestV1,
  type KnowledgeSyncResponseV1,
} from './knowledge_sync_protocol_v5.js';

// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export type KnowledgeSyncReplayCacheOptionsV1 = {
  maxEntries?: number;
  onChange?: (state: KnowledgeSyncReplayStateV1) => void;
};

export type KnowledgeSyncReplayEntryV1 = { requestId: Digest; expiresAt: number };
export type KnowledgeSyncReplayStateV1 = { version: 1; maxEntries: number; entries: KnowledgeSyncReplayEntryV1[]; cacheRoot: Digest };

/**
 * A bounded request replay cache. Entries are admitted only after the signed
 * request and its response have both been verified by an exchange helper.
 */
export class KnowledgeSyncReplayCacheV1 {
  private readonly maxEntries: number;
  private readonly onChange?: (state: KnowledgeSyncReplayStateV1) => void;
  private readonly entries = new Map<Digest, number>();

  constructor(options: KnowledgeSyncReplayCacheOptionsV1 = {}, initialEntries: KnowledgeSyncReplayEntryV1[] = []) {
    if (!isRecord(options)) throw new Error('Malformed V5 sync replay cache options.');
    const rawMax = ownField(options, 'maxEntries');
    const maxEntries = rawMax === undefined ? 1024 : rawMax;
    if (typeof maxEntries !== 'number' || !Number.isSafeInteger(maxEntries) || maxEntries < 1) throw new Error('V5 sync replay cache capacity must be a positive safe integer.');
    const rawOnChange = ownField(options, 'onChange');
    if (rawOnChange !== undefined && typeof rawOnChange !== 'function') throw new Error('V5 sync replay cache onChange must be a function.');
    this.maxEntries = maxEntries;
    this.onChange = rawOnChange as ((state: KnowledgeSyncReplayStateV1) => void) | undefined;
    if (!Array.isArray(initialEntries) || initialEntries.length > maxEntries) throw new Error('Malformed V5 sync replay state entries.');
    const seen = new Set<string>();
    for (let i = 0; i < initialEntries.length; i += 1) {
      if (!hasOwn(initialEntries, i)) throw new Error('Malformed V5 sync replay state entries.');
      const entry = initialEntries[i];
      if (!isRecord(entry)) throw new Error('Malformed V5 sync replay state entries.');
      const requestId = ownField(entry, 'requestId');
      const expiresAt = ownField(entry, 'expiresAt');
      if (!isDigest(requestId) || !isNonNegativeSafeInteger(expiresAt) || seen.has(requestId)) throw new Error('Malformed V5 sync replay state entries.');
      seen.add(requestId);
      this.entries.set(requestId, expiresAt);
    }
  }

  static fromState(state: KnowledgeSyncReplayStateV1, options: Omit<KnowledgeSyncReplayCacheOptionsV1, 'maxEntries'> = {}): KnowledgeSyncReplayCacheV1 {
    if (!isRecord(options)) throw new Error('Malformed V5 sync replay cache options.');
    const snapped = validateReplayState(state);
    const onChange = ownField(options, 'onChange');
    return new KnowledgeSyncReplayCacheV1(
      { ...(onChange === undefined ? {} : { onChange: onChange as (state: KnowledgeSyncReplayStateV1) => void }), maxEntries: snapped.maxEntries },
      snapped.entries,
    );
  }

  get size(): number { return this.entries.size; }

  has(requestId: Digest, now: number): boolean {
    validateNow(now);
    validateDigest(requestId);
    const next = this.entriesAt(now);
    if (next.size !== this.entries.size) this.commit(next);
    return next.has(requestId);
  }

  /** Record a request only after its authenticated exchange has succeeded. */
  acceptVerifiedRequest(request: Pick<KnowledgeSyncRequestV1, 'requestId' | 'expiresAt'>, now: number): void {
    validateNow(now);
    if (!isRecord(request)) throw new Error('Malformed V5 sync request.');
    const requestId = ownField(request, 'requestId');
    const expiresAt = ownField(request, 'expiresAt');
    if (!isDigest(requestId)) throw new Error(`Invalid digest: ${describeValue(requestId)}`);
    if (!isNonNegativeSafeInteger(expiresAt) || now >= expiresAt) throw new Error('V5 sync request is outside its validity window.');
    const next = this.entriesAt(now);
    if (next.has(requestId)) throw new Error('V5 sync request replay detected.');
    if (next.size >= this.maxEntries) throw new Error('V5 sync replay cache capacity exhausted.');
    next.set(requestId, expiresAt);
    this.commit(next);
  }

  clear(): void { this.commit(new Map()); }

  snapshot(): KnowledgeSyncReplayStateV1 { return replayState(this.maxEntries, this.entries); }

  private entriesAt(now: number): Map<Digest, number> {
    const next = new Map<Digest, number>();
    for (const [requestId, expiresAt] of this.entries) if (expiresAt > now) next.set(requestId, expiresAt);
    return next;
  }

  private commit(next: Map<Digest, number>): void {
    if (this.onChange) this.onChange(replayState(this.maxEntries, next));
    this.entries.clear();
    for (const [requestId, expiresAt] of next) this.entries.set(requestId, expiresAt);
  }
}

export function serializeKnowledgeSyncReplayStateV1(state: KnowledgeSyncReplayStateV1): Uint8Array {
  const snapped = validateReplayState(state);
  return encodeReplayStateSnapshot(snapped);
}

/**
 * Internal, for the durable replay store: `state` comes from a KnowledgeSyncReplayCacheV1, which makes a new object for
 * each entry. So only the slow test for built-in objects is left out. Every value, the order, and the root are checked.
 */
export function serializeCachedKnowledgeSyncReplayStateV1(state: KnowledgeSyncReplayStateV1): Uint8Array {
  return encodeReplayStateSnapshot(validateReplayState(state, isObject));
}

export function deserializeKnowledgeSyncReplayStateV1(bytes: Uint8Array): KnowledgeSyncReplayStateV1 {
  const rawBytes = asUint8ArrayBytes(bytes);
  const record = asRecord(decodeCanonicalCbor(rawBytes));
  const rawEntries = ownField(record, 'entries');
  if (!Array.isArray(rawEntries)) throw new Error('Malformed V5 sync replay state entries.');
  const entries: KnowledgeSyncReplayEntryV1[] = [];
  for (let i = 0; i < rawEntries.length; i += 1) {
    if (!hasOwn(rawEntries, i)) throw new Error('Malformed V5 sync replay state entries.');
    const item = asRecord(rawEntries[i]);
    entries.push({
      requestId: asDigest(ownField(item, 'requestId') as CborValue | undefined),
      expiresAt: asNumber(ownField(item, 'expiresAt') as CborValue | undefined),
    });
  }
  const state: KnowledgeSyncReplayStateV1 = {
    version: asNumber(ownField(record, 'version') as CborValue | undefined) as 1,
    maxEntries: asNumber(ownField(record, 'maxEntries') as CborValue | undefined),
    entries,
    cacheRoot: asDigest(ownField(record, 'cacheRoot') as CborValue | undefined),
  };
  const snapped = validateReplayState(state);
  if (!bytesEqual(encodeReplayStateSnapshot(snapped), rawBytes)) throw new Error('Non-canonical V5 sync replay state.');
  return snapped;
}

export type KnowledgeSyncExchangeVerificationOptionsV1 = KnowledgeSyncMessageVerificationOptionsV1 & {
  replayCache: KnowledgeSyncReplayCacheV1;
};

export type KnowledgeSyncExchangeAsyncVerificationOptionsV1 = KnowledgeSyncMessageAsyncVerificationOptionsV1 & {
  replayCache: KnowledgeSyncReplayCacheV1;
};

export type KnowledgeSyncTransportV1 = {
  request: (requestBytes: Uint8Array) => ArrayBufferLike | Uint8Array | Promise<ArrayBufferLike | Uint8Array>;
};

export type KnowledgeSyncTransportExchangeOptionsV1 = Omit<KnowledgeSyncExchangeAsyncVerificationOptionsV1, 'now'> & {
  /** A clock is read once for the request and again when the transport returns. */
  now: number | (() => number);
  transport: KnowledgeSyncTransportV1;
};

export type KnowledgeSyncTransportExchangeResultV1 = {
  request: KnowledgeSyncRequestV1;
  response: KnowledgeSyncResponseV1;
  requestBytes: Uint8Array;
  responseBytes: Uint8Array;
};

export type KnowledgeSyncImageTransportV1 = {
  requestImage: (requestBytes: Uint8Array) => { responseBytes: ArrayBufferLike | Uint8Array; imageBytes: ArrayBufferLike | Uint8Array } | Promise<{ responseBytes: ArrayBufferLike | Uint8Array; imageBytes: ArrayBufferLike | Uint8Array }>;
};

export type KnowledgeSyncImageTransportExchangeOptionsV1 = Omit<KnowledgeSyncExchangeAsyncVerificationOptionsV1, 'now'> & {
  /** A clock is read once for the request and again when the transport returns. */
  now: number | (() => number);
  transport: KnowledgeSyncImageTransportV1;
};

export type KnowledgeSyncImageTransportExchangeResultV1 = KnowledgeSyncTransportExchangeResultV1 & { image: KnowledgeImageV5; imageBytes: Uint8Array };

/** Verify both signed messages, then atomically admit the request to replay protection. */
export function verifyKnowledgeSyncExchangeV5(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeVerificationOptionsV1,
): void {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const boundRequest = snapshotSyncRequest(request);
  verifyKnowledgeSyncRequestV5(boundRequest, verificationOptions);
  verifyKnowledgeSyncResponseV5(boundRequest, response, verificationOptions);
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
}

/** Async counterpart for WebCrypto and other asynchronous signature providers. */
export async function verifyKnowledgeSyncExchangeV5Async(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeAsyncVerificationOptionsV1,
): Promise<void> {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const boundRequest = snapshotSyncRequest(request);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  await verifyKnowledgeSyncResponseV5Async(boundRequest, response, verificationOptions);
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
}

/**
 * Carry one signed exchange over a host-provided byte transport. The adapter
 * verifies the outbound request before sending and admits replay state only
 * after the returned response has passed all checks.
 */
export async function exchangeKnowledgeSyncOverTransportV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncTransportExchangeOptionsV1,
): Promise<KnowledgeSyncTransportExchangeResultV1> {
  const { replayCache, verificationOptions, responseOptions } = snapshotTransportExchangeOptions(options);
  const transport = ownField(options as unknown as Record<string, unknown>, 'transport');
  const requestFn = isRecord(transport) ? ownField(transport, 'request') : undefined;
  if (!isRecord(transport) || typeof requestFn !== 'function') {
    throw new Error('Malformed V5 sync transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  if (replayCache.has(boundRequest.requestId, verificationOptions.now)) throw new Error('V5 sync request replay detected.');
  const responseBytes = asTransportBytes(
    await (requestFn as KnowledgeSyncTransportV1['request']).call(transport, requestBytes.slice()),
  );
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncResponseV5Async(boundRequest, response, responseOptions());
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
  return { request: boundRequest, response, requestBytes, responseBytes };
}

/** Exchange signed metadata and a complete verified Knowledge Image over a host transport. */
export async function exchangeKnowledgeSyncImageOverTransportV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncImageTransportExchangeOptionsV1,
): Promise<KnowledgeSyncImageTransportExchangeResultV1> {
  const { replayCache, verificationOptions, responseOptions } = snapshotTransportExchangeOptions(options);
  const transport = ownField(options as unknown as Record<string, unknown>, 'transport');
  const requestImageFn = isRecord(transport) ? ownField(transport, 'requestImage') : undefined;
  if (!isRecord(transport) || typeof requestImageFn !== 'function') {
    throw new Error('Malformed V5 sync image transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  if (replayCache.has(boundRequest.requestId, verificationOptions.now)) throw new Error('V5 sync request replay detected.');
  const transfer = await (requestImageFn as KnowledgeSyncImageTransportV1['requestImage']).call(
    transport,
    requestBytes.slice(),
  );
  if (!isRecord(transfer)) throw new Error('Malformed V5 sync transfer payload.');
  const responseBytes = asTransportBytes(ownField(transfer, 'responseBytes'));
  const imageBytes = asTransportBytes(ownField(transfer, 'imageBytes'));
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncResponseV5Async(boundRequest, response, responseOptions());
  const image = mountKnowledgeImageV5(imageBytes);
  if (image.stateRoot !== response.summary.stateRoot) throw new Error('V5 sync transfer image state root mismatch.');
  verifyKnowledgeSyncSummaryV5(image, response.summary);
  if (response.objectIds.some((id) => !image.objects.some((object) => object.id === id)) || response.eventIds.some((id) => !image.events.some((event) => event.id === id))) throw new Error('V5 sync transfer response references missing image records.');
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
  return { request: boundRequest, response, requestBytes, responseBytes, image, imageBytes };
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH = typeof SharedArrayBuffer === 'function' ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (hasOwn(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) return true;
    return OBJECT_TO_STRING.call(value) === '[object Error]';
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

const NOOP = (): void => {};

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE, value)) return true;
  if (hasInternalSlot(SET_SIZE, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not a WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not a WeakSet */ }
  if (WEAK_REF_DEREF) {
    try { WEAK_REF_DEREF.call(value); return true; } catch { /* not a WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { FINALIZATION_REGISTRY_UNREGISTER.call(value, value); return true; } catch { /* not a FinalizationRegistry */ }
  }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not a Promise */ }
  if (hasErrorBrand(value)) return true;
  const tag = OBJECT_TO_STRING.call(value);
  if (tag === '[object Arguments]') return true;
  return false;
}

function hasOwn(value: object, key: PropertyKey): boolean { return Object.prototype.hasOwnProperty.call(value, key); }
function ownField(record: Record<string, unknown>, key: string): unknown { return hasOwn(record, key) ? record[key] : undefined; }
function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !isBuiltInExotic(value);
}
function snapshotExchangeOptions<
  T extends KnowledgeSyncExchangeVerificationOptionsV1 | KnowledgeSyncExchangeAsyncVerificationOptionsV1,
>(options: T): {
  replayCache: KnowledgeSyncReplayCacheV1;
  verificationOptions: Omit<T, 'replayCache'>;
} {
  if (!isRecord(options)) throw new Error('Malformed V5 sync exchange options.');
  const cache = ownField(options, 'replayCache');
  if (!cache || typeof cache !== 'object' || typeof (cache as KnowledgeSyncReplayCacheV1).acceptVerifiedRequest !== 'function' || typeof (cache as KnowledgeSyncReplayCacheV1).has !== 'function') {
    throw new Error('Malformed V5 sync replay cache.');
  }
  const optRecord = options as unknown as Record<string, unknown>;
  const verificationOptions: Record<string, unknown> = {};
  for (const key of ['now', 'resolveKey', 'verifySignature', 'expectedKeyringRoot']) {
    if (hasOwn(optRecord, key)) {
      Object.defineProperty(verificationOptions, key, {
        value: optRecord[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return {
    replayCache: cache as KnowledgeSyncReplayCacheV1,
    verificationOptions: verificationOptions as unknown as Omit<T, 'replayCache'>,
  };
}
function snapshotTransportExchangeOptions(options: KnowledgeSyncTransportExchangeOptionsV1 | KnowledgeSyncImageTransportExchangeOptionsV1): {
  replayCache: KnowledgeSyncReplayCacheV1;
  verificationOptions: KnowledgeSyncMessageAsyncVerificationOptionsV1;
  responseOptions: () => KnowledgeSyncMessageAsyncVerificationOptionsV1;
} {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options as KnowledgeSyncExchangeAsyncVerificationOptionsV1);
  const now = verificationOptions.now as number | (() => number);
  // The peer signs its response after the request leaves, so a response checked
  // against the time the request was checked at looks like one from the future.
  const optionsNow = () => ({ ...verificationOptions, now: typeof now === 'function' ? now() : now });
  return { replayCache, verificationOptions: optionsNow(), responseOptions: optionsNow };
}
function copyOwnUint8Array(value: unknown): Uint8Array | undefined {
  if (!value || typeof value !== 'object') return undefined;
  let isU8 = false;
  if (TYPED_ARRAY_TAG) {
    try { isU8 = TYPED_ARRAY_TAG.call(value) === 'Uint8Array'; } catch { isU8 = false; }
  } else {
    isU8 = value instanceof Uint8Array;
  }
  if (!isU8) return undefined;
  try {
    const buffer = TYPED_ARRAY_BUFFER ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike) : (value as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number) : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number) : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    throw new Error('Malformed V5 sync request.');
  }
}
function snapshotDenseArray(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const copied: unknown[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i)) throw new Error('Invalid V5 sync digest list.');
    copied.push(value[i]);
  }
  return copied;
}
function snapshotSummaryRecord(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of ['version', 'sequence', 'parents', 'stateRoot', 'commitDigest', 'objectRoot', 'eventRoot', 'summaryRoot', 'keyringRoot']) {
    if (!hasOwn(value, key)) continue;
    const raw = value[key];
    const copied = key === 'parents' ? snapshotDenseArray(raw) : raw;
    Object.defineProperty(out, key, {
      value: copied,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
function snapshotSyncRequest(request: KnowledgeSyncRequestV1): KnowledgeSyncRequestV1 {
  if (!isRecord(request)) throw new Error('Malformed V5 sync request.');
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(request)) {
    const val = (request as unknown as Record<string, unknown>)[key];
    let snapped: unknown = val;
    if (key === 'nonce' || key === 'signature') {
      const bytes = copyOwnUint8Array(val);
      if (bytes !== undefined) snapped = bytes;
    } else if (key === 'summary') {
      snapped = snapshotSummaryRecord(val);
    } else if (key === 'wantObjectIds' || key === 'wantEventIds') {
      snapped = snapshotDenseArray(val);
    }
    Object.defineProperty(out, key, {
      value: snapped,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as unknown as KnowledgeSyncRequestV1;
}
function asUint8ArrayBytes(input: unknown): Uint8Array {
  if (ArrayBuffer.isView(input)) {
    let isU8 = false;
    if (TYPED_ARRAY_TAG) {
      try { isU8 = TYPED_ARRAY_TAG.call(input) === 'Uint8Array'; } catch { isU8 = false; }
    } else {
      isU8 = input instanceof Uint8Array;
    }
    if (!isU8) throw new Error('Malformed V5 sync replay state bytes.');
    try {
      const buffer = TYPED_ARRAY_BUFFER ? (TYPED_ARRAY_BUFFER.call(input) as ArrayBufferLike) : (input as Uint8Array).buffer;
      const byteOffset = TYPED_ARRAY_BYTE_OFFSET ? (TYPED_ARRAY_BYTE_OFFSET.call(input) as number) : (input as Uint8Array).byteOffset;
      const byteLength = TYPED_ARRAY_BYTE_LENGTH ? (TYPED_ARRAY_BYTE_LENGTH.call(input) as number) : (input as Uint8Array).byteLength;
      return new Uint8Array(buffer, byteOffset, byteLength).slice();
    } catch {
      throw new Error('Malformed V5 sync replay state bytes.');
    }
  }
  throw new Error('Malformed V5 sync replay state bytes.');
}
function encodeReplayStateSnapshot(state: KnowledgeSyncReplayStateV1): Uint8Array {
  return canonicalCbor({ cacheRoot: state.cacheRoot, entries: state.entries, maxEntries: state.maxEntries, version: state.version } as unknown as CborValue);
}
function validateDigest(value: Digest): void { digestBytes(value); }
function validateNow(now: number): void { if (!isNonNegativeSafeInteger(now)) throw new Error('V5 sync replay cache time must be a non-negative safe integer.'); }
function isNonNegativeSafeInteger(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0); }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { if (left.length !== right.length) return false; for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false; return true; }
function asTransportBytes(input: unknown): Uint8Array {
  if (ArrayBuffer.isView(input)) {
    let isU8 = false;
    if (TYPED_ARRAY_TAG) {
      try { isU8 = TYPED_ARRAY_TAG.call(input) === 'Uint8Array'; } catch { isU8 = false; }
    } else {
      isU8 = input instanceof Uint8Array;
    }
    if (!isU8) throw new Error('Malformed V5 sync transport bytes.');
    try {
      const buffer = TYPED_ARRAY_BUFFER ? (TYPED_ARRAY_BUFFER.call(input) as ArrayBufferLike) : (input as Uint8Array).buffer;
      const byteOffset = TYPED_ARRAY_BYTE_OFFSET ? (TYPED_ARRAY_BYTE_OFFSET.call(input) as number) : (input as Uint8Array).byteOffset;
      const byteLength = TYPED_ARRAY_BYTE_LENGTH ? (TYPED_ARRAY_BYTE_LENGTH.call(input) as number) : (input as Uint8Array).byteLength;
      return new Uint8Array(buffer, byteOffset, byteLength).slice();
    } catch {
      throw new Error('Malformed V5 sync transport bytes.');
    }
  }
  if (input && typeof input === 'object') {
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        ARRAY_BUFFER_BYTE_LENGTH.call(input);
        return new Uint8Array(input as ArrayBuffer).slice();
      } catch {
        // Not a live ArrayBuffer.
      }
    } else if (input instanceof ArrayBuffer) {
      try { return new Uint8Array(input).slice(); } catch { throw new Error('Malformed V5 sync transport bytes.'); }
    }
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(input);
        return new Uint8Array(input as SharedArrayBuffer).slice();
      } catch {
        // Not a SharedArrayBuffer.
      }
    }
  }
  throw new Error('Malformed V5 sync transport bytes.');
}
function replayState(maxEntries: number, entries: Map<Digest, number>): KnowledgeSyncReplayStateV1 { const ordered = [...entries].map(([requestId, expiresAt]) => ({ requestId, expiresAt })).sort((left, right) => compareUtf8(left.requestId, right.requestId)); const body = { entries: ordered, maxEntries, version: 1 as const }; return { ...body, cacheRoot: digestDomain('sync-replay-cache', canonicalCbor(body as unknown as CborValue)) }; }
function isObject(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }
function validateReplayState(state: KnowledgeSyncReplayStateV1, isEntry = isRecord): KnowledgeSyncReplayStateV1 {
  if (!isRecord(state)) throw new Error('Malformed V5 sync replay state.');
  const version = ownField(state, 'version');
  const maxEntries = ownField(state, 'maxEntries');
  const entries = ownField(state, 'entries');
  const cacheRoot = ownField(state, 'cacheRoot');
  if (version !== 1 || typeof maxEntries !== 'number' || !Number.isSafeInteger(maxEntries) || maxEntries < 1 || !Array.isArray(entries) || entries.length > maxEntries || !isDigest(cacheRoot)) throw new Error('Malformed V5 sync replay state.');
  const normalizedEntries: KnowledgeSyncReplayEntryV1[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (!hasOwn(entries, i)) throw new Error('Malformed V5 sync replay state entries.');
    const entry = entries[i];
    if (!isEntry(entry)) throw new Error('Malformed V5 sync replay state entries.');
    const requestId = ownField(entry, 'requestId');
    const expiresAt = ownField(entry, 'expiresAt');
    if (!isDigest(requestId) || !isNonNegativeSafeInteger(expiresAt) || (i > 0 && compareUtf8(normalizedEntries[i - 1].requestId, requestId) >= 0)) throw new Error('Malformed V5 sync replay state entries.');
    normalizedEntries.push({ requestId, expiresAt });
  }
  const body = { entries: normalizedEntries, maxEntries, version: 1 as const };
  if (digestDomain('sync-replay-cache', canonicalCbor(body as unknown as CborValue)) !== cacheRoot) throw new Error('V5 sync replay state root mismatch.');
  return { ...body, cacheRoot };
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) throw new Error('Malformed V5 sync replay state map.'); return value as Record<string, CborValue>; }
function asNumber(value: CborValue | undefined): number { const number = typeof value === 'bigint' ? Number(value) : value; if (typeof number !== 'number' || !Number.isSafeInteger(number)) throw new Error('Malformed V5 sync replay state integer.'); return number; }
function asDigest(value: CborValue | undefined): Digest { if (typeof value !== 'string' || !isDigest(value)) throw new Error('Malformed V5 sync replay state digest.'); return value; }
