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

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function copyWireInputBytes(input: unknown): Uint8Array {
  const copiedU8 = copyNonDetachedUint8Array(input);
  if (copiedU8 !== null) return copiedU8;
  if (isRealArrayBuffer(input)) {
    if (isDetachedArrayBuffer(input)) {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    const len = Number(arrayBufferByteLengthGetter!.call(input));
    if (len > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(input));
    return copy;
  }
  if (isRealSharedArrayBuffer(input)) {
    const len = Number(sharedArrayBufferByteLengthGetter!.call(input));
    if (len > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(input));
    return copy;
  }
  throw new Error('Malformed V5 sync wire bytes.');
}

function snapshotStringArray(value: unknown, label: string): Digest[] {
  if (!Array.isArray(value)) throw new Error(label);
  const out: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error(label);
    }
    out.push(value[i] as Digest);
  }
  return out;
}

function snapshotSummary(value: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(value)) {
    throw new Error('Malformed V5 sync summary.');
  }
  const keyringRoot = ownField(value, 'keyringRoot');
  return {
    version: ownField(value, 'version') as 1,
    stateRoot: ownField(value, 'stateRoot') as Digest,
    commitDigest: ownField(value, 'commitDigest') as Digest,
    sequence: ownField(value, 'sequence') as number,
    parents: snapshotStringArray(
      ownField(value, 'parents'),
      'Malformed V5 sync summary.'
    ),
    objectRoot: ownField(value, 'objectRoot') as Digest,
    eventRoot: ownField(value, 'eventRoot') as Digest,
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: keyringRoot as Digest }),
    summaryRoot: ownField(value, 'summaryRoot') as Digest,
  };
}

function snapshotRequest(request: unknown): KnowledgeSyncRequestV1 {
  if (!isPlainObject(request)) {
    throw new Error('Malformed V5 sync request.');
  }
  const keyId = ownField(request, 'keyId');
  const keyringRoot = ownField(request, 'keyringRoot');
  const nonce = copyNonDetachedUint8Array(ownField(request, 'nonce'));
  if (!nonce) {
    throw new Error('Malformed V5 sync request.');
  }
  const signature = copyNonDetachedUint8Array(ownField(request, 'signature'));
  if (!signature || signature.length === 0) {
    throw new Error('V5 sync request wire message must be signed.');
  }
  return {
    version: ownField(request, 'version') as 1,
    kind: ownField(request, 'kind') as 'sync-request',
    requestId: ownField(request, 'requestId') as Digest,
    sender: ownField(request, 'sender') as string,
    summary: snapshotSummary(ownField(request, 'summary')),
    wantObjectIds: snapshotStringArray(
      ownField(request, 'wantObjectIds'),
      'Malformed V5 sync request.'
    ),
    wantEventIds: snapshotStringArray(
      ownField(request, 'wantEventIds'),
      'Malformed V5 sync request.'
    ),
    algorithm: ownField(request, 'algorithm') as string,
    ...(keyId === undefined ? {} : { keyId: keyId as string }),
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: keyringRoot as Digest }),
    nonce,
    issuedAt: ownField(request, 'issuedAt') as number,
    expiresAt: ownField(request, 'expiresAt') as number,
    signature,
  };
}

function snapshotResponse(response: unknown): KnowledgeSyncResponseV1 {
  if (!isPlainObject(response)) {
    throw new Error('Malformed V5 sync response.');
  }
  const keyId = ownField(response, 'keyId');
  const keyringRoot = ownField(response, 'keyringRoot');
  const signature = copyNonDetachedUint8Array(ownField(response, 'signature'));
  if (!signature || signature.length === 0) {
    throw new Error('V5 sync response wire message must be signed.');
  }
  return {
    version: ownField(response, 'version') as 1,
    kind: ownField(response, 'kind') as 'sync-response',
    requestRoot: ownField(response, 'requestRoot') as Digest,
    responder: ownField(response, 'responder') as string,
    summary: snapshotSummary(ownField(response, 'summary')),
    relation: ownField(response, 'relation') as KnowledgeSyncRelationV1,
    objectIds: snapshotStringArray(
      ownField(response, 'objectIds'),
      'Malformed V5 sync response.'
    ),
    eventIds: snapshotStringArray(
      ownField(response, 'eventIds'),
      'Malformed V5 sync response.'
    ),
    algorithm: ownField(response, 'algorithm') as string,
    ...(keyId === undefined ? {} : { keyId: keyId as string }),
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: keyringRoot as Digest }),
    issuedAt: ownField(response, 'issuedAt') as number,
    expiresAt: ownField(response, 'expiresAt') as number,
    signature,
  };
}

/** Encode a signed request as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncRequestV1(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  const snapped = snapshotRequest(request);
  validateSignedRequest(snapped);
  return boundedEncode(requestToCbor(snapped));
}

/** Decode and structurally validate a canonical signed request. */
export function decodeKnowledgeSyncRequestV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeSyncRequestV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(
    record,
    [
      'algorithm',
      'expiresAt',
      'issuedAt',
      'keyId',
      'keyringRoot',
      'kind',
      'nonce',
      'requestId',
      'sender',
      'signature',
      'summary',
      'version',
      'wantEventIds',
      'wantObjectIds',
    ],
    []
  );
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
export function encodeKnowledgeSyncResponseV1(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  const snapped = snapshotResponse(response);
  validateSignedResponse(snapped);
  return boundedEncode(responseToCbor(snapped));
}

/** Decode and structurally validate a canonical signed response. */
export function decodeKnowledgeSyncResponseV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeSyncResponseV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(
    record,
    [
      'algorithm',
      'eventIds',
      'expiresAt',
      'issuedAt',
      'keyId',
      'keyringRoot',
      'kind',
      'objectIds',
      'relation',
      'requestRoot',
      'responder',
      'signature',
      'summary',
      'version',
    ],
    []
  );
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
    nonce: request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    signature: request.signature,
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
    signature: response.signature,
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
  assertKeys(
    record,
    [
      'commitDigest',
      'eventRoot',
      'keyringRoot',
      'objectRoot',
      'parents',
      'sequence',
      'stateRoot',
      'summaryRoot',
      'version',
    ],
    []
  );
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
  if (syncSummaryRootV1(summary) !== summary.summaryRoot)
    throw new Error('Malformed V5 sync summary wire value.');
  return summary;
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  syncRequestPayloadV1(request);
  digestBytes(request.requestId);
  const sig = copyNonDetachedUint8Array(request.signature);
  if (!sig || sig.length === 0)
    throw new Error('V5 sync request wire message must be signed.');
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  syncResponsePayloadV1(response);
  const sig = copyNonDetachedUint8Array(response.signature);
  if (!sig || sig.length === 0)
    throw new Error('V5 sync response wire message must be signed.');
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1)
    throw new Error('V5 sync wire message exceeds the size limit.');
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  const bytes = copyWireInputBytes(input);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1)
    throw new Error('V5 sync wire message exceeds the size limit.');
  return decodeCanonicalCbor(bytes);
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (!isPlainObject(value)) throw new Error('Malformed V5 sync wire map.');
  return value as Record<string, CborValue>;
}
function assertKeys(
  record: Record<string, CborValue>,
  required: string[],
  optional: string[]
): void {
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(record);
  if (
    keys.length !==
      required.length + keys.filter((key) => optional.includes(key)).length ||
    required.some(
      (key) => !Object.prototype.hasOwnProperty.call(record, key)
    ) ||
    keys.some((key) => !allowed.has(key))
  )
    throw new Error('Malformed V5 sync wire fields.');
}
function asText(value: CborValue | undefined): string {
  if (typeof value !== 'string' || !value)
    throw new Error('Malformed V5 sync wire text.');
  return value;
}
function asLiteral<T extends string>(
  value: CborValue | undefined,
  expected: T
): T {
  return asText(value) === expected
    ? expected
    : (() => {
        throw new Error('Malformed V5 sync wire kind.');
      })();
}
function asVersion(value: CborValue | undefined): 1 {
  return asSafeNumber(value) === 1
    ? 1
    : (() => {
        throw new Error('Unsupported V5 sync wire version.');
      })();
}
function asSafeNumber(value: CborValue | undefined): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  )
    throw new Error('Malformed V5 sync wire integer.');
  return number;
}
function asBytes(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedUint8Array(value);
  if (!copied) throw new Error('Malformed V5 sync wire bytes.');
  return copied;
}
function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value);
  digestBytes(text);
  return text;
}
function asDigestArray(value: CborValue | undefined): Digest[] {
  if (!Array.isArray(value))
    throw new Error('Malformed V5 sync wire digest list.');
  return value.map((item) => asDigest(item));
}
function asRelation(value: CborValue | undefined): KnowledgeSyncRelationV1 {
  const relation = asText(value);
  if (!['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation))
    throw new Error('Malformed V5 sync wire relation.');
  return relation as KnowledgeSyncRelationV1;
}
function asOptionalText(
  key: string,
  value: CborValue | undefined
): { [key: string]: string | undefined } {
  if (value === null) return {};
  return { [key]: asText(value) };
}
function asOptionalDigest(
  key: string,
  value: CborValue | undefined
): { [key: string]: Digest | undefined } {
  if (value === null) return {};
  return { [key]: asDigest(value) };
}
