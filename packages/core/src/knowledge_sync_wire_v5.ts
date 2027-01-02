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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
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
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_PROBE = {};
const NOOP = (): void => {};

function hasOwn(value: object, key: string): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function ownField(value: object, key: string): unknown {
  if (!hasOwn(value, key)) return undefined;
  return (value as Record<string, unknown>)[key];
}

function hasSlot(
  fn: Function | undefined,
  value: object,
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

function isExoticBuiltin(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return true;
  if (value instanceof Error) return true;
  if (hasOwn(value, Symbol.toStringTag as unknown as string)) return true;
  if (Reflect.apply(OBJECT_TO_STRING, value, []) !== '[object Object]')
    return true;
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_GETTER) {
    try {
      if (Reflect.apply(TYPED_ARRAY_TAG_GETTER, value, []) !== undefined)
        return true;
    } catch {
      /* not a TypedArray */
    }
  }
  return (
    hasSlot(DATA_VIEW_BYTE_LENGTH_GETTER, value) ||
    hasSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasSlot(MAP_SIZE_GETTER, value) ||
    hasSlot(SET_SIZE_GETTER, value) ||
    hasSlot(DATE_VALUE_OF, value) ||
    hasSlot(REGEXP_SOURCE_GETTER, value) ||
    hasSlot(WEAK_MAP_HAS, value, WEAK_PROBE) ||
    hasSlot(WEAK_SET_HAS, value, WEAK_PROBE) ||
    hasSlot(WEAK_REF_DEREF, value) ||
    hasSlot(FINALIZATION_REGISTRY_UNREGISTER, value, WEAK_PROBE) ||
    hasSlot(PROMISE_THEN, value, NOOP, NOOP) ||
    hasSlot(NUMBER_VALUE_OF, value) ||
    hasSlot(STRING_VALUE_OF, value) ||
    hasSlot(BOOLEAN_VALUE_OF, value) ||
    hasSlot(SYMBOL_VALUE_OF, value) ||
    hasSlot(BIGINT_VALUE_OF, value)
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag))
      return false;
    return !isExoticBuiltin(value);
  } catch {
    return false;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH_GETTER)
    return false;
  try {
    Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value, []);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER
  )
    return false;
  try {
    Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value, []);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      return Reflect.apply(ARRAY_BUFFER_DETACHED_GETTER, buffer, []) === true;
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

function copyNonDetachedUint8Array(
  value: unknown,
  maxBytes?: number
): Uint8Array | null {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG_GETTER)
    return null;
  try {
    if (!ArrayBuffer.isView(value)) return null;
    if (Reflect.apply(TYPED_ARRAY_TAG_GETTER, value, []) !== 'Uint8Array')
      return null;
    const buffer = TYPED_ARRAY_BUFFER_GETTER
      ? (Reflect.apply(TYPED_ARRAY_BUFFER_GETTER, value, []) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET_GETTER, value, []))
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH_GETTER, value, []))
      : (value as Uint8Array).byteLength;
    if (maxBytes !== undefined && byteLength > maxBytes) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === 'V5 sync wire message exceeds the size limit.'
    ) {
      throw err;
    }
    return null;
  }
}

function copyWireInput(input: ArrayBufferLike | Uint8Array): Uint8Array {
  const uint8 = copyNonDetachedUint8Array(
    input,
    KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1
  );
  if (uint8) return uint8;
  if (isArrayBuffer(input)) {
    if (isDetachedArrayBuffer(input))
      throw new Error('Malformed V5 sync wire bytes.');
    const byteLength = Number(
      Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH_GETTER!, input, [])
    );
    if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(input));
    return copy;
  }
  if (isSharedArrayBuffer(input)) {
    const byteLength = Number(
      Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER!, input, [])
    );
    if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 sync wire message exceeds the size limit.');
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(input));
    return copy;
  }
  throw new Error('Malformed V5 sync wire bytes.');
}

function snapshotDigestList(value: unknown, errorMessage: string): Digest[] {
  if (!Array.isArray(value)) throw new Error(errorMessage);
  const length = value.length;
  if (!Number.isSafeInteger(length) || length < 0)
    throw new Error(errorMessage);
  const out: Digest[] = [];
  for (let i = 0; i < length; i++) {
    if (!hasOwn(value, String(i))) throw new Error(errorMessage);
    out.push(value[i] as Digest);
  }
  return out;
}

function snapshotSummaryObject(summary: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(summary)) throw new Error('Malformed V5 sync summary.');
  const keyringRoot = ownField(summary, 'keyringRoot');
  return {
    version: ownField(summary, 'version') as 1,
    stateRoot: ownField(summary, 'stateRoot') as Digest,
    commitDigest: ownField(summary, 'commitDigest') as Digest,
    sequence: ownField(summary, 'sequence') as number,
    parents: snapshotDigestList(
      ownField(summary, 'parents'),
      'Malformed V5 sync summary.'
    ),
    objectRoot: ownField(summary, 'objectRoot') as Digest,
    eventRoot: ownField(summary, 'eventRoot') as Digest,
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: keyringRoot as Digest }),
    summaryRoot: ownField(summary, 'summaryRoot') as Digest,
  };
}

function snapshotSignedRequest(
  request: KnowledgeSyncRequestV1
): KnowledgeSyncRequestV1 {
  if (!isPlainObject(request)) throw new Error('Malformed V5 sync request.');
  const keyId = ownField(request, 'keyId');
  const keyringRoot = ownField(request, 'keyringRoot');
  const nonce = copyNonDetachedUint8Array(ownField(request, 'nonce'));
  const signature = copyNonDetachedUint8Array(ownField(request, 'signature'));
  if (!signature || signature.byteLength === 0) {
    throw new Error('V5 sync request wire message must be signed.');
  }
  if (!nonce) {
    throw new Error('Malformed V5 sync request.');
  }
  return {
    version: ownField(request, 'version') as 1,
    kind: ownField(request, 'kind') as 'sync-request',
    requestId: ownField(request, 'requestId') as Digest,
    sender: ownField(request, 'sender') as string,
    summary: snapshotSummaryObject(ownField(request, 'summary')),
    wantObjectIds: snapshotDigestList(
      ownField(request, 'wantObjectIds'),
      'Malformed V5 sync request.'
    ),
    wantEventIds: snapshotDigestList(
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

function snapshotSignedResponse(
  response: KnowledgeSyncResponseV1
): KnowledgeSyncResponseV1 {
  if (!isPlainObject(response)) throw new Error('Malformed V5 sync response.');
  const keyId = ownField(response, 'keyId');
  const keyringRoot = ownField(response, 'keyringRoot');
  const signature = copyNonDetachedUint8Array(ownField(response, 'signature'));
  if (!signature || signature.byteLength === 0) {
    throw new Error('V5 sync response wire message must be signed.');
  }
  return {
    version: ownField(response, 'version') as 1,
    kind: ownField(response, 'kind') as 'sync-response',
    requestRoot: ownField(response, 'requestRoot') as Digest,
    responder: ownField(response, 'responder') as string,
    summary: snapshotSummaryObject(ownField(response, 'summary')),
    relation: ownField(response, 'relation') as KnowledgeSyncRelationV1,
    objectIds: snapshotDigestList(
      ownField(response, 'objectIds'),
      'Malformed V5 sync response.'
    ),
    eventIds: snapshotDigestList(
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
  const snapped = snapshotSignedRequest(request);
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
    version: asVersion(ownField(record, 'version') as CborValue | undefined),
    kind: asLiteral(
      ownField(record, 'kind') as CborValue | undefined,
      'sync-request'
    ),
    requestId: asDigest(ownField(record, 'requestId') as CborValue | undefined),
    sender: asText(ownField(record, 'sender') as CborValue | undefined),
    summary: asSummary(ownField(record, 'summary') as CborValue | undefined),
    wantObjectIds: asDigestArray(
      ownField(record, 'wantObjectIds') as CborValue | undefined
    ),
    wantEventIds: asDigestArray(
      ownField(record, 'wantEventIds') as CborValue | undefined
    ),
    algorithm: asText(ownField(record, 'algorithm') as CborValue | undefined),
    ...asOptionalText(
      'keyId',
      ownField(record, 'keyId') as CborValue | undefined
    ),
    ...asOptionalDigest(
      'keyringRoot',
      ownField(record, 'keyringRoot') as CborValue | undefined
    ),
    nonce: asBytes(ownField(record, 'nonce') as CborValue | undefined),
    issuedAt: asSafeNumber(
      ownField(record, 'issuedAt') as CborValue | undefined
    ),
    expiresAt: asSafeNumber(
      ownField(record, 'expiresAt') as CborValue | undefined
    ),
    signature: asBytes(ownField(record, 'signature') as CborValue | undefined),
  };
  validateSignedRequest(request);
  return request;
}

/** Encode a signed response as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncResponseV1(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  const snapped = snapshotSignedResponse(response);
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
    version: asVersion(ownField(record, 'version') as CborValue | undefined),
    kind: asLiteral(
      ownField(record, 'kind') as CborValue | undefined,
      'sync-response'
    ),
    requestRoot: asDigest(
      ownField(record, 'requestRoot') as CborValue | undefined
    ),
    responder: asText(ownField(record, 'responder') as CborValue | undefined),
    summary: asSummary(ownField(record, 'summary') as CborValue | undefined),
    relation: asRelation(ownField(record, 'relation') as CborValue | undefined),
    objectIds: asDigestArray(
      ownField(record, 'objectIds') as CborValue | undefined
    ),
    eventIds: asDigestArray(
      ownField(record, 'eventIds') as CborValue | undefined
    ),
    algorithm: asText(ownField(record, 'algorithm') as CborValue | undefined),
    ...asOptionalText(
      'keyId',
      ownField(record, 'keyId') as CborValue | undefined
    ),
    ...asOptionalDigest(
      'keyringRoot',
      ownField(record, 'keyringRoot') as CborValue | undefined
    ),
    issuedAt: asSafeNumber(
      ownField(record, 'issuedAt') as CborValue | undefined
    ),
    expiresAt: asSafeNumber(
      ownField(record, 'expiresAt') as CborValue | undefined
    ),
    signature: asBytes(ownField(record, 'signature') as CborValue | undefined),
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
    version: asVersion(ownField(record, 'version') as CborValue | undefined),
    stateRoot: asDigest(ownField(record, 'stateRoot') as CborValue | undefined),
    commitDigest: asDigest(
      ownField(record, 'commitDigest') as CborValue | undefined
    ),
    sequence: asSafeNumber(
      ownField(record, 'sequence') as CborValue | undefined
    ),
    parents: asDigestArray(
      ownField(record, 'parents') as CborValue | undefined
    ),
    objectRoot: asDigest(
      ownField(record, 'objectRoot') as CborValue | undefined
    ),
    eventRoot: asDigest(ownField(record, 'eventRoot') as CborValue | undefined),
    ...asOptionalDigest(
      'keyringRoot',
      ownField(record, 'keyringRoot') as CborValue | undefined
    ),
    summaryRoot: asDigest(
      ownField(record, 'summaryRoot') as CborValue | undefined
    ),
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot)
    throw new Error('Malformed V5 sync summary wire value.');
  return summary;
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  syncRequestPayloadV1(request);
  digestBytes(request.requestId);
  const signature = copyNonDetachedUint8Array(request.signature);
  if (!signature || signature.byteLength === 0)
    throw new Error('V5 sync request wire message must be signed.');
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  syncResponsePayloadV1(response);
  const signature = copyNonDetachedUint8Array(response.signature);
  if (!signature || signature.byteLength === 0)
    throw new Error('V5 sync response wire message must be signed.');
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1)
    throw new Error('V5 sync wire message exceeds the size limit.');
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  const bytes = copyWireInput(input);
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
  let keys: string[];
  try {
    keys = Object.keys(record);
  } catch {
    throw new Error('Malformed V5 sync wire fields.');
  }
  if (
    keys.length !==
      required.length + keys.filter((key) => optional.includes(key)).length ||
    required.some((key) => !hasOwn(record, key)) ||
    keys.some((key) => !allowed.has(key))
  )
    throw new Error('Malformed V5 sync wire fields.');
}
function asText(value: CborValue | undefined): string {
  if (typeof value !== 'string' || !value.trim())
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
  const length = value.length;
  if (!Number.isSafeInteger(length) || length < 0)
    throw new Error('Malformed V5 sync wire digest list.');
  const out: Digest[] = [];
  for (let i = 0; i < length; i++) {
    if (!hasOwn(value, String(i)))
      throw new Error('Malformed V5 sync wire digest list.');
    out.push(asDigest(value[i]));
  }
  return out;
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
