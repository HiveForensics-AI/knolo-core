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
export function encodeKnowledgeSyncRequestV1(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  validateSignedRequest(request);
  return boundedEncode(requestToCbor(request));
}

/** Decode and structurally validate a canonical signed request. */
export function decodeKnowledgeSyncRequestV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeSyncRequestV1 {
  const record = asRecord(decodeBounded(input), 'sync request');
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
    [],
    'sync request'
  );
  const request: KnowledgeSyncRequestV1 = {
    version: asVersion(record.version, 'version'),
    kind: asLiteral(record.kind, 'sync-request', 'kind'),
    requestId: asDigest(record.requestId, 'requestId'),
    sender: asText(record.sender, 'sender'),
    summary: asSummary(record.summary, 'summary'),
    wantObjectIds: asDigestArray(record.wantObjectIds, 'wantObjectIds'),
    wantEventIds: asDigestArray(record.wantEventIds, 'wantEventIds'),
    algorithm: asText(record.algorithm, 'algorithm'),
    ...asOptionalText('keyId', record.keyId),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    nonce: asBytes(record.nonce, 'nonce'),
    issuedAt: asSafeNumber(record.issuedAt, 'issuedAt'),
    expiresAt: asSafeNumber(record.expiresAt, 'expiresAt'),
    signature: asBytes(record.signature, 'signature'),
  };
  validateSignedRequest(request);
  return request;
}

/** Encode a signed response as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncResponseV1(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  validateSignedResponse(response);
  return boundedEncode(responseToCbor(response));
}

/** Decode and structurally validate a canonical signed response. */
export function decodeKnowledgeSyncResponseV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeSyncResponseV1 {
  const record = asRecord(decodeBounded(input), 'sync response');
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
    [],
    'sync response'
  );
  const response: KnowledgeSyncResponseV1 = {
    version: asVersion(record.version, 'version'),
    kind: asLiteral(record.kind, 'sync-response', 'kind'),
    requestRoot: asDigest(record.requestRoot, 'requestRoot'),
    responder: asText(record.responder, 'responder'),
    summary: asSummary(record.summary, 'summary'),
    relation: asRelation(record.relation, 'relation'),
    objectIds: asDigestArray(record.objectIds, 'objectIds'),
    eventIds: asDigestArray(record.eventIds, 'eventIds'),
    algorithm: asText(record.algorithm, 'algorithm'),
    ...asOptionalText('keyId', record.keyId),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    issuedAt: asSafeNumber(record.issuedAt, 'issuedAt'),
    expiresAt: asSafeNumber(record.expiresAt, 'expiresAt'),
    signature: asBytes(record.signature, 'signature'),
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

function asSummary(
  value: CborValue | undefined,
  prefix: string
): KnowledgeSyncSummaryV1 {
  const record = asRecord(value, prefix);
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
    [],
    prefix
  );
  const summary: KnowledgeSyncSummaryV1 = {
    version: asVersion(record.version, `${prefix}.version`),
    stateRoot: asDigest(record.stateRoot, `${prefix}.stateRoot`),
    commitDigest: asDigest(record.commitDigest, `${prefix}.commitDigest`),
    sequence: asSafeNumber(record.sequence, `${prefix}.sequence`),
    parents: asDigestArray(record.parents, `${prefix}.parents`),
    objectRoot: asDigest(record.objectRoot, `${prefix}.objectRoot`),
    eventRoot: asDigest(record.eventRoot, `${prefix}.eventRoot`),
    ...asOptionalDigest(
      'keyringRoot',
      record.keyringRoot,
      `${prefix}.keyringRoot`
    ),
    summaryRoot: asDigest(record.summaryRoot, `${prefix}.summaryRoot`),
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot) {
    throw new Error(
      `Malformed V5 sync summary wire value. ${prefix}.summaryRoot does not match the summary fields.`
    );
  }
  return summary;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

const UINT8_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;

function uint8ArrayByteLengthSafe(value: unknown): number | null {
  try {
    if (!(value instanceof Uint8Array)) return null;
    const len = UINT8_ARRAY_BYTE_LENGTH
      ? UINT8_ARRAY_BYTE_LENGTH.call(value)
      : value.byteLength;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    return len;
  } catch {
    return null;
  }
}

function isUint8ArraySafe(value: unknown): value is Uint8Array {
  return uint8ArrayByteLengthSafe(value) !== null;
}

function hasOwnSafe(value: object, key: PropertyKey): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function ownValueSafe(value: object, key: PropertyKey): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(value, key)
      ? (value as Record<PropertyKey, unknown>)[key]
      : undefined;
  } catch {
    return undefined;
  }
}

function ownKeysSafe(value: object): string[] | null {
  try {
    return Object.keys(value);
  } catch {
    return null;
  }
}

function arrayLengthSafe(value: unknown[]): number | null {
  try {
    const length = value.length;
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      Object.is(length, -0)
    ) {
      return null;
    }
    return length;
  } catch {
    return null;
  }
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  asRecord(request as unknown as CborValue, 'sync request');
  syncRequestPayloadV1(request);
  const requestId = ownValueSafe(request, 'requestId');
  if (typeof requestId !== 'string') {
    throw new Error(
      'Malformed V5 sync wire text. requestId must be a non-empty string.'
    );
  }
  digestBytes(requestId);
  const sig = ownValueSafe(request, 'signature');
  const sigLen = uint8ArrayByteLengthSafe(sig);
  if (sigLen === null || sigLen === 0) {
    throw new Error(
      'V5 sync request wire message must be signed. signature must be a non-empty Uint8Array.'
    );
  }
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  asRecord(response as unknown as CborValue, 'sync response');
  syncResponsePayloadV1(response);
  const sig = ownValueSafe(response, 'signature');
  const sigLen = uint8ArrayByteLengthSafe(sig);
  if (sigLen === null || sigLen === 0) {
    throw new Error(
      'V5 sync response wire message must be signed. signature must be a non-empty Uint8Array.'
    );
  }
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
    throw new Error(
      `V5 sync wire message exceeds the size limit. Message is ${bytes.length} bytes (limit ${KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1}).`
    );
  }
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  let bytes: Uint8Array;
  let byteLen = uint8ArrayByteLengthSafe(input);
  if (byteLen !== null) {
    bytes = input as Uint8Array;
  } else {
    try {
      bytes = new Uint8Array(input as ArrayBufferLike);
      byteLen = uint8ArrayByteLengthSafe(bytes);
    } catch {
      throw new Error(
        'Malformed V5 sync wire bytes. input must be a Uint8Array or ArrayBuffer.'
      );
    }
  }
  if (byteLen === null) {
    throw new Error(
      'Malformed V5 sync wire bytes. input must be a Uint8Array or ArrayBuffer.'
    );
  }
  if (byteLen > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
    throw new Error(
      `V5 sync wire message exceeds the size limit. Message is ${byteLen} bytes (limit ${KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1}).`
    );
  }
  return decodeCanonicalCbor(bytes);
}

function asRecord(
  value: CborValue | undefined,
  path: string
): Record<string, CborValue> {
  let ok = false;
  try {
    ok =
      Boolean(value) &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !(value instanceof Uint8Array);
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new Error(`Malformed V5 sync wire map. ${path} must be a CBOR map.`);
  }
  return value as Record<string, CborValue>;
}

function assertKeys(
  record: Record<string, CborValue>,
  required: string[],
  optional: string[],
  label: string
): void {
  const allowed = new Set([...required, ...optional]);
  const keys = ownKeysSafe(record);
  if (!keys) {
    throw new Error(`Malformed V5 sync wire map. ${label} must be a CBOR map.`);
  }
  for (const key of required) {
    if (!hasOwnSafe(record, key)) {
      throw new Error(
        `Malformed V5 sync wire fields. ${label} is missing "${key}".`
      );
    }
  }
  for (const key of keys) {
    if (!allowed.has(key)) {
      throw new Error(
        `Malformed V5 sync wire fields. ${label} has unexpected field "${shownName(key, '(unprintable)')}".`
      );
    }
  }
}

function shownName(name: string, fallback: string): string {
  return /^[\w@.:/+-]{1,100}$/.test(name) ? name : fallback;
}

function asText(value: CborValue | undefined, path: string): string {
  if (typeof value !== 'string' || !value) {
    throw new Error(
      `Malformed V5 sync wire text. ${path} must be a non-empty string.`
    );
  }
  return value;
}

function asLiteral<T extends string>(
  value: CborValue | undefined,
  expected: T,
  path: string
): T {
  if (asText(value, path) !== expected) {
    throw new Error(
      `Malformed V5 sync wire kind. ${path} must be "${expected}".`
    );
  }
  return expected;
}

function asVersion(value: CborValue | undefined, path: string): 1 {
  if (asSafeNumber(value, path) !== 1) {
    throw new Error(`Unsupported V5 sync wire version. ${path} must be 1.`);
  }
  return 1;
}

function asSafeNumber(value: CborValue | undefined, path: string): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  ) {
    throw new Error(
      `Malformed V5 sync wire integer. ${path} must be a safe integer.`
    );
  }
  return number;
}

function asBytes(value: CborValue | undefined, path: string): Uint8Array {
  if (!isUint8ArraySafe(value)) {
    throw new Error(
      `Malformed V5 sync wire bytes. ${path} must be a Uint8Array.`
    );
  }
  return value;
}

function asDigest(value: CborValue | undefined, path: string): Digest {
  const text = asText(value, path);
  try {
    digestBytes(text);
  } catch {
    throw new Error(
      `Invalid digest: ${shownName(text, '(unprintable)')}. ${path} must be a sha256 digest.`
    );
  }
  return text;
}

function asDigestArray(value: CborValue | undefined, path: string): Digest[] {
  if (!isArraySafe(value)) {
    throw new Error(
      `Malformed V5 sync wire digest list. ${path} must be an array of digests.`
    );
  }
  const length = arrayLengthSafe(value);
  if (length === null) {
    throw new Error(
      `Malformed V5 sync wire digest list. ${path} must be an array of digests.`
    );
  }
  const out: Digest[] = [];
  for (let index = 0; index < length; index += 1) {
    if (!hasOwnSafe(value, index)) {
      throw new Error(
        `Malformed V5 sync wire text. ${path}[${index}] must be a non-empty string.`
      );
    }
    out.push(
      asDigest(
        ownValueSafe(value, index) as CborValue | undefined,
        `${path}[${index}]`
      )
    );
  }
  return out;
}

function asRelation(
  value: CborValue | undefined,
  path: string
): KnowledgeSyncRelationV1 {
  const relation = asText(value, path);
  if (
    !['equal', 'local-ahead', 'remote-ahead', 'diverged'].includes(relation)
  ) {
    throw new Error(
      `Malformed V5 sync wire relation. ${path} must be "equal", "local-ahead", "remote-ahead", or "diverged".`
    );
  }
  return relation as KnowledgeSyncRelationV1;
}

function asOptionalText(
  key: string,
  value: CborValue | undefined,
  path = key
): { [key: string]: string | undefined } {
  if (value === null) return {};
  return { [key]: asText(value, path) };
}

function asOptionalDigest(
  key: string,
  value: CborValue | undefined,
  path = key
): { [key: string]: Digest | undefined } {
  if (value === null) return {};
  return { [key]: asDigest(value, path) };
}
