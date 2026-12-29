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

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayToStringTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)!.get!;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)!.get!;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)!.get!;
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/** Encode a signed request as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncRequestV1(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  const snapshot = snapshotRequestForWire(request);
  validateSignedRequest(snapshot);
  return boundedEncode(requestToCbor(snapshot));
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
  const snapshot = snapshotResponseForWire(response);
  validateSignedResponse(snapshot);
  return boundedEncode(responseToCbor(snapshot));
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (arrayBufferDetached) {
    try {
      return arrayBufferDetached.call(buffer) === true;
    } catch {
      // SharedArrayBuffer does not have ArrayBuffer internal slot.
      return false;
    }
  }
  return false;
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  let tag: unknown;
  try {
    tag = typedArrayToStringTag.call(value);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') return null;
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = typedArrayBuffer.call(value) as ArrayBufferLike;
    byteOffset = typedArrayByteOffset.call(value) as number;
    byteLength = typedArrayByteLength.call(value) as number;
  } catch {
    return null;
  }
  if (isDetachedArrayBuffer(buffer)) return null;
  try {
    return Uint8Array.prototype.slice.call(
      new Uint8Array(buffer, byteOffset, byteLength)
    );
  } catch {
    return null;
  }
}

function snapshotDigestArray(value: unknown): Digest[] {
  if (!Array.isArray(value)) {
    throw new Error('Malformed V5 sync wire digest list.');
  }
  const out: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error('Malformed V5 sync wire digest list.');
    }
    out.push(asDigest(value[i] as CborValue | undefined));
  }
  return out;
}

function snapshotSummaryForWire(value: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(value)) {
    throw new Error('Malformed V5 sync summary wire value.');
  }
  const version = asVersion(
    ownField(value, 'version') as CborValue | undefined
  );
  const stateRoot = asDigest(
    ownField(value, 'stateRoot') as CborValue | undefined
  );
  const commitDigest = asDigest(
    ownField(value, 'commitDigest') as CborValue | undefined
  );
  const sequence = asSafeNumber(
    ownField(value, 'sequence') as CborValue | undefined
  );
  const parents = snapshotDigestArray(ownField(value, 'parents'));
  const objectRoot = asDigest(
    ownField(value, 'objectRoot') as CborValue | undefined
  );
  const eventRoot = asDigest(
    ownField(value, 'eventRoot') as CborValue | undefined
  );
  const rawKeyringRoot = ownField(value, 'keyringRoot');
  const summaryRoot = asDigest(
    ownField(value, 'summaryRoot') as CborValue | undefined
  );
  const summary: KnowledgeSyncSummaryV1 = {
    version,
    stateRoot,
    commitDigest,
    sequence,
    parents,
    objectRoot,
    eventRoot,
    ...(rawKeyringRoot !== undefined
      ? { keyringRoot: asDigest(rawKeyringRoot as CborValue | undefined) }
      : {}),
    summaryRoot,
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot) {
    throw new Error('Malformed V5 sync summary wire value.');
  }
  return summary;
}

function snapshotRequestForWire(value: unknown): KnowledgeSyncRequestV1 {
  if (!isPlainObject(value)) {
    throw new Error('Malformed V5 sync request.');
  }
  const version = asVersion(
    ownField(value, 'version') as CborValue | undefined
  );
  const kind = asLiteral(
    ownField(value, 'kind') as CborValue | undefined,
    'sync-request'
  );
  const requestId = asDigest(
    ownField(value, 'requestId') as CborValue | undefined
  );
  const sender = asText(ownField(value, 'sender') as CborValue | undefined);
  const summary = snapshotSummaryForWire(ownField(value, 'summary'));
  const wantObjectIds = snapshotDigestArray(ownField(value, 'wantObjectIds'));
  const wantEventIds = snapshotDigestArray(ownField(value, 'wantEventIds'));
  const algorithm = asText(
    ownField(value, 'algorithm') as CborValue | undefined
  );
  const rawKeyId = ownField(value, 'keyId');
  const rawKeyringRoot = ownField(value, 'keyringRoot');
  const nonce = copyNonDetachedBytes(ownField(value, 'nonce'));
  if (!nonce) {
    throw new Error('Malformed V5 sync wire bytes.');
  }
  const issuedAt = asSafeNumber(
    ownField(value, 'issuedAt') as CborValue | undefined
  );
  const expiresAt = asSafeNumber(
    ownField(value, 'expiresAt') as CborValue | undefined
  );
  const signature = copyNonDetachedBytes(ownField(value, 'signature'));
  if (!signature || signature.length === 0) {
    throw new Error('V5 sync request wire message must be signed.');
  }
  return {
    version,
    kind,
    requestId,
    sender,
    summary,
    wantObjectIds,
    wantEventIds,
    algorithm,
    ...(rawKeyId !== undefined
      ? { keyId: asText(rawKeyId as CborValue | undefined) }
      : {}),
    ...(rawKeyringRoot !== undefined
      ? { keyringRoot: asDigest(rawKeyringRoot as CborValue | undefined) }
      : {}),
    nonce,
    issuedAt,
    expiresAt,
    signature,
  };
}

function snapshotResponseForWire(value: unknown): KnowledgeSyncResponseV1 {
  if (!isPlainObject(value)) {
    throw new Error('Malformed V5 sync response.');
  }
  const version = asVersion(
    ownField(value, 'version') as CborValue | undefined
  );
  const kind = asLiteral(
    ownField(value, 'kind') as CborValue | undefined,
    'sync-response'
  );
  const requestRoot = asDigest(
    ownField(value, 'requestRoot') as CborValue | undefined
  );
  const responder = asText(
    ownField(value, 'responder') as CborValue | undefined
  );
  const summary = snapshotSummaryForWire(ownField(value, 'summary'));
  const relation = asRelation(
    ownField(value, 'relation') as CborValue | undefined
  );
  const objectIds = snapshotDigestArray(ownField(value, 'objectIds'));
  const eventIds = snapshotDigestArray(ownField(value, 'eventIds'));
  const algorithm = asText(
    ownField(value, 'algorithm') as CborValue | undefined
  );
  const rawKeyId = ownField(value, 'keyId');
  const rawKeyringRoot = ownField(value, 'keyringRoot');
  const issuedAt = asSafeNumber(
    ownField(value, 'issuedAt') as CborValue | undefined
  );
  const expiresAt = asSafeNumber(
    ownField(value, 'expiresAt') as CborValue | undefined
  );
  const signature = copyNonDetachedBytes(ownField(value, 'signature'));
  if (!signature || signature.length === 0) {
    throw new Error('V5 sync response wire message must be signed.');
  }
  return {
    version,
    kind,
    requestRoot,
    responder,
    summary,
    relation,
    objectIds,
    eventIds,
    algorithm,
    ...(rawKeyId !== undefined
      ? { keyId: asText(rawKeyId as CborValue | undefined) }
      : {}),
    ...(rawKeyringRoot !== undefined
      ? { keyringRoot: asDigest(rawKeyringRoot as CborValue | undefined) }
      : {}),
    issuedAt,
    expiresAt,
    signature,
  };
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
  if (syncSummaryRootV1(summary) !== summary.summaryRoot) {
    throw new Error('Malformed V5 sync summary wire value.');
  }
  return summary;
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  syncRequestPayloadV1(request);
  digestBytes(request.requestId);
  if (
    !(request.signature instanceof Uint8Array) ||
    request.signature.length === 0
  ) {
    throw new Error('V5 sync request wire message must be signed.');
  }
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  syncResponsePayloadV1(response);
  if (
    !(response.signature instanceof Uint8Array) ||
    response.signature.length === 0
  ) {
    throw new Error('V5 sync response wire message must be signed.');
  }
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 sync wire message exceeds the size limit.');
  }
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  const bytes = copyBoundedWireInput(input);
  return decodeCanonicalCbor(bytes);
}

function copyBoundedWireInput(input: unknown): Uint8Array {
  if (!input || typeof input !== 'object') {
    throw new Error('Malformed V5 sync wire bytes.');
  }
  // 1. Uint8Array (checked via intrinsic TypedArray internal slot).
  let isUint8 = false;
  try {
    isUint8 = typedArrayToStringTag.call(input) === 'Uint8Array';
  } catch {
    isUint8 = false;
  }
  if (isUint8) {
    let buffer: ArrayBufferLike;
    let byteOffset: number;
    let byteLength: number;
    try {
      buffer = typedArrayBuffer.call(input) as ArrayBufferLike;
      byteOffset = typedArrayByteOffset.call(input) as number;
      byteLength = typedArrayByteLength.call(input) as number;
    } catch {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    if (isDetachedArrayBuffer(buffer)) {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    try {
      return Uint8Array.prototype.slice.call(
        new Uint8Array(buffer, byteOffset, byteLength)
      );
    } catch {
      throw new Error('Malformed V5 sync wire bytes.');
    }
  }
  // 2. ArrayBuffer (checked via intrinsic ArrayBuffer internal slot).
  try {
    const byteLength = arrayBufferByteLength.call(input) as number;
    if (isDetachedArrayBuffer(input as ArrayBuffer)) {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    return Uint8Array.prototype.slice.call(
      new Uint8Array(input as ArrayBuffer)
    );
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'V5 sync wire message exceeds the size limit.' ||
        err.message === 'Malformed V5 sync wire bytes.')
    ) {
      throw err;
    }
  }
  // 3. SharedArrayBuffer (when supported by runtime).
  if (sharedArrayBufferByteLength) {
    try {
      const byteLength = sharedArrayBufferByteLength.call(input) as number;
      if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
        throw new Error('V5 sync wire message exceeds the size limit.');
      }
      return Uint8Array.prototype.slice.call(
        new Uint8Array(input as SharedArrayBuffer)
      );
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === 'V5 sync wire message exceeds the size limit.'
      ) {
        throw err;
      }
    }
  }
  throw new Error('Malformed V5 sync wire bytes.');
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (!isPlainObject(value)) {
    throw new Error('Malformed V5 sync wire map.');
  }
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
  ) {
    throw new Error('Malformed V5 sync wire fields.');
  }
}

function asText(value: CborValue | undefined): string {
  if (typeof value !== 'string' || !value) {
    throw new Error('Malformed V5 sync wire text.');
  }
  return value;
}

function asLiteral<T extends string>(
  value: CborValue | undefined,
  expected: T
): T {
  if (asText(value) !== expected) {
    throw new Error('Malformed V5 sync wire kind.');
  }
  return expected;
}

function asVersion(value: CborValue | undefined): 1 {
  if (asSafeNumber(value) !== 1) {
    throw new Error('Unsupported V5 sync wire version.');
  }
  return 1;
}

function asSafeNumber(value: CborValue | undefined): number {
  let number: unknown;
  if (typeof value === 'bigint') {
    if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
      throw new Error('Malformed V5 sync wire integer.');
    }
    number = Number(value);
  } else {
    number = value;
  }
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  ) {
    throw new Error('Malformed V5 sync wire integer.');
  }
  return number;
}

function asBytes(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedBytes(value);
  if (!copied) {
    throw new Error('Malformed V5 sync wire bytes.');
  }
  return copied;
}

function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value);
  digestBytes(text);
  return text;
}

function asDigestArray(value: CborValue | undefined): Digest[] {
  if (!Array.isArray(value)) {
    throw new Error('Malformed V5 sync wire digest list.');
  }
  return value.map((item) => asDigest(item));
}

function asRelation(value: CborValue | undefined): KnowledgeSyncRelationV1 {
  const relation = asText(value);
  if (
    !['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation)
  ) {
    throw new Error('Malformed V5 sync wire relation.');
  }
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
