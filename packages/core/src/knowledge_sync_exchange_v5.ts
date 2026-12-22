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
    validateReplayState(state);
    const onChange = ownField(options, 'onChange');
    return new KnowledgeSyncReplayCacheV1({ ...(onChange === undefined ? {} : { onChange: onChange as (state: KnowledgeSyncReplayStateV1) => void }), maxEntries: state.maxEntries }, state.entries);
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
  validateReplayState(state);
  return canonicalCbor({ cacheRoot: state.cacheRoot, entries: state.entries, maxEntries: state.maxEntries, version: state.version } as unknown as CborValue);
}

export function deserializeKnowledgeSyncReplayStateV1(bytes: Uint8Array): KnowledgeSyncReplayStateV1 {
  const record = asRecord(decodeCanonicalCbor(bytes));
  const entries = Array.isArray(record.entries) ? record.entries.map((entry) => { const item = asRecord(entry); return { requestId: asDigest(item.requestId), expiresAt: asNumber(item.expiresAt) }; }) : (() => { throw new Error('Malformed V5 sync replay state entries.'); })();
  const state: KnowledgeSyncReplayStateV1 = { version: asNumber(record.version) as 1, maxEntries: asNumber(record.maxEntries), entries, cacheRoot: asDigest(record.cacheRoot) };
  validateReplayState(state);
  if (!bytesEqual(serializeKnowledgeSyncReplayStateV1(state), bytes)) throw new Error('Non-canonical V5 sync replay state.');
  return state;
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

export type KnowledgeSyncTransportExchangeOptionsV1 = KnowledgeSyncExchangeAsyncVerificationOptionsV1 & {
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

export type KnowledgeSyncImageTransportExchangeOptionsV1 = KnowledgeSyncExchangeAsyncVerificationOptionsV1 & { transport: KnowledgeSyncImageTransportV1 };

export type KnowledgeSyncImageTransportExchangeResultV1 = KnowledgeSyncTransportExchangeResultV1 & { image: KnowledgeImageV5; imageBytes: Uint8Array };

/** Verify both signed messages, then atomically admit the request to replay protection. */
export function verifyKnowledgeSyncExchangeV5(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeVerificationOptionsV1,
): void {
  const replayCache = requireReplayCache(options);
  verifyKnowledgeSyncRequestV5(request, options);
  verifyKnowledgeSyncResponseV5(request, response, options);
  replayCache.acceptVerifiedRequest(request, options.now);
}

/** Async counterpart for WebCrypto and other asynchronous signature providers. */
export async function verifyKnowledgeSyncExchangeV5Async(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeAsyncVerificationOptionsV1,
): Promise<void> {
  const replayCache = requireReplayCache(options);
  const boundRequest = snapshotSyncRequest(request);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, options);
  await verifyKnowledgeSyncResponseV5Async(boundRequest, response, options);
  replayCache.acceptVerifiedRequest(boundRequest, options.now);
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
  const replayCache = requireReplayCache(options);
  const transport = ownField(options as unknown as Record<string, unknown>, 'transport');
  if (!isRecord(transport) || typeof ownField(transport, 'request') !== 'function') {
    throw new Error('Malformed V5 sync transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, options);
  if (replayCache.has(boundRequest.requestId, options.now)) throw new Error('V5 sync request replay detected.');
  const responseBytes = asTransportBytes(await (transport.request as KnowledgeSyncTransportV1['request'])(requestBytes.slice()));
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncExchangeV5Async(boundRequest, response, options);
  return { request: boundRequest, response, requestBytes, responseBytes };
}

/** Exchange signed metadata and a complete verified Knowledge Image over a host transport. */
export async function exchangeKnowledgeSyncImageOverTransportV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncImageTransportExchangeOptionsV1,
): Promise<KnowledgeSyncImageTransportExchangeResultV1> {
  const replayCache = requireReplayCache(options);
  const transport = ownField(options as unknown as Record<string, unknown>, 'transport');
  if (!isRecord(transport) || typeof ownField(transport, 'requestImage') !== 'function') {
    throw new Error('Malformed V5 sync image transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, options);
  if (replayCache.has(boundRequest.requestId, options.now)) throw new Error('V5 sync request replay detected.');
  const transfer = await (transport.requestImage as KnowledgeSyncImageTransportV1['requestImage'])(requestBytes.slice());
  if (!isRecord(transfer)) throw new Error('Malformed V5 sync transfer payload.');
  const responseBytes = asTransportBytes(ownField(transfer, 'responseBytes'));
  const imageBytes = asTransportBytes(ownField(transfer, 'imageBytes'));
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncResponseV5Async(boundRequest, response, options);
  const image = mountKnowledgeImageV5(imageBytes);
  if (image.stateRoot !== response.summary.stateRoot) throw new Error('V5 sync transfer image state root mismatch.');
  verifyKnowledgeSyncSummaryV5(image, response.summary);
  if (response.objectIds.some((id) => !image.objects.some((object) => object.id === id)) || response.eventIds.some((id) => !image.events.some((event) => event.id === id))) throw new Error('V5 sync transfer response references missing image records.');
  replayCache.acceptVerifiedRequest(boundRequest, options.now);
  return { request: boundRequest, response, requestBytes, responseBytes, image, imageBytes };
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH = typeof SharedArrayBuffer === 'function' ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get : undefined;

function hasOwn(value: object, key: PropertyKey): boolean { return Object.prototype.hasOwnProperty.call(value, key); }
function ownField(record: Record<string, unknown>, key: string): unknown { return hasOwn(record, key) ? record[key] : undefined; }
function isRecord(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array); }
function requireReplayCache(options: unknown): KnowledgeSyncReplayCacheV1 {
  if (!isRecord(options)) throw new Error('Malformed V5 sync exchange options.');
  const cache = ownField(options, 'replayCache');
  if (!cache || typeof cache !== 'object' || typeof (cache as KnowledgeSyncReplayCacheV1).acceptVerifiedRequest !== 'function' || typeof (cache as KnowledgeSyncReplayCacheV1).has !== 'function') {
    throw new Error('Malformed V5 sync replay cache.');
  }
  return cache as KnowledgeSyncReplayCacheV1;
}
function snapshotSyncRequest(request: KnowledgeSyncRequestV1): KnowledgeSyncRequestV1 {
  if (!isRecord(request)) throw new Error('Malformed V5 sync request.');
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(request)) {
    const val = (request as unknown as Record<string, unknown>)[key];
    Object.defineProperty(out, key, {
      value: val instanceof Uint8Array ? val.slice() : val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as unknown as KnowledgeSyncRequestV1;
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
function validateReplayState(state: KnowledgeSyncReplayStateV1): void {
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
    if (!isRecord(entry)) throw new Error('Malformed V5 sync replay state entries.');
    const requestId = ownField(entry, 'requestId');
    const expiresAt = ownField(entry, 'expiresAt');
    if (!isDigest(requestId) || !isNonNegativeSafeInteger(expiresAt) || (i > 0 && compareUtf8(normalizedEntries[i - 1].requestId, requestId) >= 0)) throw new Error('Malformed V5 sync replay state entries.');
    normalizedEntries.push({ requestId, expiresAt });
  }
  const body = { entries: normalizedEntries, maxEntries, version: 1 as const };
  if (digestDomain('sync-replay-cache', canonicalCbor(body as unknown as CborValue)) !== cacheRoot) throw new Error('V5 sync replay state root mismatch.');
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
function asRecord(value: CborValue): Record<string, CborValue> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) throw new Error('Malformed V5 sync replay state map.'); return value as Record<string, CborValue>; }
function asNumber(value: CborValue | undefined): number { const number = typeof value === 'bigint' ? Number(value) : value; if (typeof number !== 'number' || !Number.isSafeInteger(number)) throw new Error('Malformed V5 sync replay state integer.'); return number; }
function asDigest(value: CborValue | undefined): Digest { if (typeof value !== 'string' || !isDigest(value)) throw new Error('Malformed V5 sync replay state digest.'); return value; }
