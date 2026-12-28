import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  syncRequestPayloadV1,
  syncResponsePayloadV1,
  type KnowledgeSyncRequestV1,
  type KnowledgeSyncResponseV1,
} from './knowledge_sync_protocol_v5.js';
import {
  syncSummaryRootV1,
  type KnowledgeSyncRelationV1,
  type KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';

export const KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1 = 1024 * 1024;

/** Encode a signed request as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncRequestV1(request: KnowledgeSyncRequestV1): Uint8Array {
  validateSignedRequest(request);
  return boundedEncode(requestToCbor(request));
}

/** Decode and structurally validate a canonical signed request. */
export function decodeKnowledgeSyncRequestV1(input: ArrayBufferLike | Uint8Array): KnowledgeSyncRequestV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(record, ['algorithm', 'expiresAt', 'issuedAt', 'keyId', 'keyringRoot', 'kind', 'nonce', 'requestId', 'sender', 'signature', 'summary', 'version', 'wantEventIds', 'wantObjectIds'], []);
  const request: KnowledgeSyncRequestV1 = {
    version: asVersion(record.version),
    kind: asLiteral(record.kind, 'sync-request'),
    requestId: asDigest(record.requestId),
    sender: asText(record.sender),
    summary: asSummary(record.summary),
    wantObjectIds: asDigestArray(record.wantObjectIds),
    wantEventIds: asDigestArray(record.wantEventIds),
    algorithm: asText(record.algorithm),
    ...asOptionalText('keyId', record.keyId),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    nonce: asBytes(record.nonce),
    issuedAt: asSafeNumber(record.issuedAt),
    expiresAt: asSafeNumber(record.expiresAt),
    signature: asBytes(record.signature),
  };
  validateSignedRequest(request);
  return request;
}

/** Encode a signed response as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncResponseV1(response: KnowledgeSyncResponseV1): Uint8Array {
  validateSignedResponse(response);
  return boundedEncode(responseToCbor(response));
}

/** Decode and structurally validate a canonical signed response. */
export function decodeKnowledgeSyncResponseV1(input: ArrayBufferLike | Uint8Array): KnowledgeSyncResponseV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(record, ['algorithm', 'eventIds', 'expiresAt', 'issuedAt', 'keyId', 'keyringRoot', 'kind', 'objectIds', 'relation', 'requestRoot', 'responder', 'signature', 'summary', 'version'], []);
  const response: KnowledgeSyncResponseV1 = {
    version: asVersion(record.version),
    kind: asLiteral(record.kind, 'sync-response'),
    requestRoot: asDigest(record.requestRoot),
    responder: asText(record.responder),
    summary: asSummary(record.summary),
    relation: asRelation(record.relation),
    objectIds: asDigestArray(record.objectIds),
    eventIds: asDigestArray(record.eventIds),
    algorithm: asText(record.algorithm),
    ...asOptionalText('keyId', record.keyId),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    issuedAt: asSafeNumber(record.issuedAt),
    expiresAt: asSafeNumber(record.expiresAt),
    signature: asBytes(record.signature),
  };
  validateSignedResponse(response);
  return response;
}

function requestToCbor(request: KnowledgeSyncRequestV1): CborValue {
  return {
    algorithm: request.algorithm,
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    keyId: request.keyId ?? null,
    keyringRoot: request.keyringRoot ?? null,
    kind: request.kind,
    nonce: toAttachedUint8Array(request.nonce) ?? request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    signature: toAttachedUint8Array(request.signature) ?? request.signature,
    summary: summaryToCbor(request.summary),
    version: request.version,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
  };
}

function responseToCbor(response: KnowledgeSyncResponseV1): CborValue {
  return {
    algorithm: response.algorithm,
    eventIds: response.eventIds,
    expiresAt: response.expiresAt,
    issuedAt: response.issuedAt,
    keyId: response.keyId ?? null,
    keyringRoot: response.keyringRoot ?? null,
    kind: response.kind,
    objectIds: response.objectIds,
    relation: response.relation,
    requestRoot: response.requestRoot,
    responder: response.responder,
    signature: toAttachedUint8Array(response.signature) ?? response.signature,
    summary: summaryToCbor(response.summary),
    version: response.version,
  };
}

function summaryToCbor(summary: KnowledgeSyncSummaryV1): CborValue {
  return {
    commitDigest: summary.commitDigest,
    eventRoot: summary.eventRoot,
    keyringRoot: summary.keyringRoot ?? null,
    objectRoot: summary.objectRoot,
    parents: summary.parents,
    sequence: summary.sequence,
    stateRoot: summary.stateRoot,
    summaryRoot: summary.summaryRoot,
    version: summary.version,
  };
}

function asSummary(value: CborValue | undefined): KnowledgeSyncSummaryV1 {
  const record = asRecord(value);
  assertKeys(record, ['commitDigest', 'eventRoot', 'keyringRoot', 'objectRoot', 'parents', 'sequence', 'stateRoot', 'summaryRoot', 'version'], []);
  const summary: KnowledgeSyncSummaryV1 = {
    version: asVersion(record.version),
    stateRoot: asDigest(record.stateRoot),
    commitDigest: asDigest(record.commitDigest),
    sequence: asSafeNumber(record.sequence),
    parents: asDigestArray(record.parents),
    objectRoot: asDigest(record.objectRoot),
    eventRoot: asDigest(record.eventRoot),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    summaryRoot: asDigest(record.summaryRoot),
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot) throw new Error('Malformed V5 sync summary wire value.');
  return summary;
}

const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_SLICE = ArrayBuffer.prototype.slice;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;

function isUint8ArrayValue(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
    if (TYPED_ARRAY_TAG) {
      return Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array';
    }
    return value instanceof Uint8Array;
  } catch {
    return false;
  }
}

function getArrayBufferLikeLength(value: unknown): { byteLength: number; isShared: boolean } | null {
  if (!value || typeof value !== 'object') return null;
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []) as number;
      return { byteLength, isShared: true };
    } catch {
      // not a SharedArrayBuffer
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH, value, []) as number;
      Reflect.apply(ARRAY_BUFFER_SLICE, value, [0, 0]);
      return { byteLength, isShared: false };
    } catch {
      // not an attached ArrayBuffer
    }
  }
  return null;
}

function toAttachedUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8ArrayValue(value)) return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : value.buffer;
    if (!getArrayBufferLikeLength(buffer)) return null;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []) as number)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []) as number)
      : value.byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    return null;
  }
}

function assertStrictDigest(value: unknown): Digest {
  if (typeof value !== 'string' || !STRICT_DIGEST_RE.test(value)) {
    throw new Error(`Invalid digest: ${String(value)}`);
  }
  digestBytes(value);
  return value;
}

function validateSummaryDigests(summary: KnowledgeSyncSummaryV1): void {
  assertStrictDigest(summary.stateRoot);
  assertStrictDigest(summary.commitDigest);
  assertStrictDigest(summary.objectRoot);
  assertStrictDigest(summary.eventRoot);
  assertStrictDigest(summary.summaryRoot);
  if (summary.keyringRoot !== undefined) assertStrictDigest(summary.keyringRoot);
  for (const parent of summary.parents) assertStrictDigest(parent);
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  syncRequestPayloadV1(request);
  assertStrictDigest(request.requestId);
  if (request.keyringRoot !== undefined) assertStrictDigest(request.keyringRoot);
  for (const id of request.wantObjectIds) assertStrictDigest(id);
  for (const id of request.wantEventIds) assertStrictDigest(id);
  validateSummaryDigests(request.summary);
  const sig = toAttachedUint8Array(request.signature);
  if (!sig || sig.byteLength === 0) throw new Error('V5 sync request wire message must be signed.');
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  syncResponsePayloadV1(response);
  assertStrictDigest(response.requestRoot);
  if (response.keyringRoot !== undefined) assertStrictDigest(response.keyringRoot);
  for (const id of response.objectIds) assertStrictDigest(id);
  for (const id of response.eventIds) assertStrictDigest(id);
  validateSummaryDigests(response.summary);
  const sig = toAttachedUint8Array(response.signature);
  if (!sig || sig.byteLength === 0) throw new Error('V5 sync response wire message must be signed.');
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) throw new Error('V5 sync wire message exceeds the size limit.');
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  let bytes: Uint8Array;
  const view = toAttachedUint8Array(input);
  if (view) {
    if (view.byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) throw new Error('V5 sync wire message exceeds the size limit.');
    bytes = view;
  } else {
    const bufInfo = getArrayBufferLikeLength(input);
    if (!bufInfo) {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    if (bufInfo.byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) throw new Error('V5 sync wire message exceeds the size limit.');
    bytes = new Uint8Array(input as ArrayBufferLike);
  }
  return decodeCanonicalCbor(bytes);
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || isUint8ArrayValue(value)) throw new Error('Malformed V5 sync wire map.');
  return value as Record<string, CborValue>;
}
function assertKeys(record: Record<string, CborValue>, required: string[], optional: string[]): void {
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(record);
  if (keys.length !== required.length + keys.filter((key) => optional.includes(key)).length || required.some((key) => !Object.prototype.hasOwnProperty.call(record, key)) || keys.some((key) => !allowed.has(key))) throw new Error('Malformed V5 sync wire fields.');
}
function asText(value: CborValue | undefined): string { if (typeof value !== 'string' || !value) throw new Error('Malformed V5 sync wire text.'); return value; }
function asLiteral<T extends string>(value: CborValue | undefined, expected: T): T { return asText(value) === expected ? expected : (() => { throw new Error('Malformed V5 sync wire kind.'); })(); }
function asVersion(value: CborValue | undefined): 1 { return asSafeNumber(value) === 1 ? 1 : (() => { throw new Error('Unsupported V5 sync wire version.'); })(); }
function asSafeNumber(value: CborValue | undefined): number { const number = typeof value === 'bigint' ? Number(value) : value; if (typeof number !== 'number' || !Number.isSafeInteger(number)) throw new Error('Malformed V5 sync wire integer.'); return number; }
function asBytes(value: CborValue | undefined): Uint8Array { const bytes = toAttachedUint8Array(value); if (!bytes) throw new Error('Malformed V5 sync wire bytes.'); return bytes; }
function asDigest(value: CborValue | undefined): Digest { return assertStrictDigest(asText(value)); }
function asDigestArray(value: CborValue | undefined): Digest[] { if (!Array.isArray(value)) throw new Error('Malformed V5 sync wire digest list.'); return value.map((item) => asDigest(item)); }
function asRelation(value: CborValue | undefined): KnowledgeSyncRelationV1 { const relation = asText(value); if (!['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation)) throw new Error('Malformed V5 sync wire relation.'); return relation as KnowledgeSyncRelationV1; }
function asOptionalText(key: string, value: CborValue | undefined): { [key: string]: string | undefined } { if (value === null) return {}; return { [key]: asText(value) }; }
function asOptionalDigest(key: string, value: CborValue | undefined): { [key: string]: Digest | undefined } { if (value === null) return {}; return { [key]: asDigest(value) }; }
