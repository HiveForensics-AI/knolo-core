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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const CANONICAL_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const RELATIONS = Object.freeze([
  'equal',
  'local-ahead',
  'remote-ahead',
  'diverged',
] as const);

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function copyUint8ArrayStrict(
  value: unknown,
  errorMessage: string
): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new Error(errorMessage);
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new Error(errorMessage);
  }
  if (tag !== 'Uint8Array') throw new Error(errorMessage);
  try {
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) throw new Error(errorMessage);
    const offset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    return new Uint8Array(buffer, offset, byteLength).slice();
  } catch {
    throw new Error(errorMessage);
  }
}

function copyWireInputBounded(input: unknown): Uint8Array {
  if (!input || typeof input !== 'object') {
    throw new Error('Malformed V5 sync wire bytes.');
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    let tag: unknown;
    try {
      tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, input, []);
    } catch {
      throw new Error('Malformed V5 sync wire bytes.');
    }
    if (tag === 'Uint8Array') {
      let buffer: ArrayBufferLike;
      let offset: number;
      let byteLength: number;
      try {
        buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          input,
          []
        ) as ArrayBufferLike;
        if (isDetachedArrayBuffer(buffer)) {
          throw new Error('Malformed V5 sync wire bytes.');
        }
        offset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, input, []) as number;
        byteLength = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_LENGTH,
          input,
          []
        ) as number;
      } catch {
        throw new Error('Malformed V5 sync wire bytes.');
      }
      if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
        throw new Error('V5 sync wire message exceeds the size limit.');
      }
      return new Uint8Array(buffer, offset, byteLength).slice();
    }
    if (tag !== undefined) {
      throw new Error('Malformed V5 sync wire bytes.');
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    let byteLength: number | null = null;
    try {
      byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, input, []) as number;
    } catch {
      byteLength = null;
    }
    if (byteLength !== null) {
      if (isDetachedArrayBuffer(input as ArrayBuffer)) {
        throw new Error('Malformed V5 sync wire bytes.');
      }
      if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
        throw new Error('V5 sync wire message exceeds the size limit.');
      }
      return new Uint8Array(input as ArrayBuffer).slice();
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    let byteLength: number | null = null;
    try {
      byteLength = REFLECT_APPLY(
        SHARED_ARRAY_BUFFER_BYTE_LENGTH,
        input,
        []
      ) as number;
    } catch {
      byteLength = null;
    }
    if (byteLength !== null) {
      if (byteLength > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1) {
        throw new Error('V5 sync wire message exceeds the size limit.');
      }
      return new Uint8Array(input as SharedArrayBuffer).slice();
    }
  }
  throw new Error('Malformed V5 sync wire bytes.');
}

function snapshotSummaryInput(raw: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainRecord(raw))
    throw new Error('Malformed V5 sync summary wire value.');
  const keyringRoot = readOwnField(raw, 'keyringRoot');
  const summary: KnowledgeSyncSummaryV1 = {
    version: asVersion(readOwnField(raw, 'version') as CborValue),
    stateRoot: asDigest(readOwnField(raw, 'stateRoot') as CborValue),
    commitDigest: asDigest(readOwnField(raw, 'commitDigest') as CborValue),
    sequence: asSafeNumber(readOwnField(raw, 'sequence') as CborValue),
    parents: asDigestArray(readOwnField(raw, 'parents') as CborValue),
    objectRoot: asDigest(readOwnField(raw, 'objectRoot') as CborValue),
    eventRoot: asDigest(readOwnField(raw, 'eventRoot') as CborValue),
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: asDigest(keyringRoot as CborValue) }),
    summaryRoot: asDigest(readOwnField(raw, 'summaryRoot') as CborValue),
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot) {
    throw new Error('Malformed V5 sync summary wire value.');
  }
  return summary;
}

function snapshotRequestInput(raw: unknown): KnowledgeSyncRequestV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 sync wire map.');
  const keyId = readOwnField(raw, 'keyId');
  const keyringRoot = readOwnField(raw, 'keyringRoot');
  const request: KnowledgeSyncRequestV1 = {
    version: asVersion(readOwnField(raw, 'version') as CborValue),
    kind: asLiteral(readOwnField(raw, 'kind') as CborValue, 'sync-request'),
    requestId: asDigest(readOwnField(raw, 'requestId') as CborValue),
    sender: asText(readOwnField(raw, 'sender') as CborValue),
    summary: snapshotSummaryInput(readOwnField(raw, 'summary')),
    wantObjectIds: asDigestArray(
      readOwnField(raw, 'wantObjectIds') as CborValue
    ),
    wantEventIds: asDigestArray(readOwnField(raw, 'wantEventIds') as CborValue),
    algorithm: asText(readOwnField(raw, 'algorithm') as CborValue),
    ...(keyId === undefined ? {} : { keyId: asText(keyId as CborValue) }),
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: asDigest(keyringRoot as CborValue) }),
    nonce: copyUint8ArrayStrict(
      readOwnField(raw, 'nonce'),
      'Malformed V5 sync wire bytes.'
    ),
    issuedAt: asSafeNumber(readOwnField(raw, 'issuedAt') as CborValue),
    expiresAt: asSafeNumber(readOwnField(raw, 'expiresAt') as CborValue),
    signature: copyUint8ArrayStrict(
      readOwnField(raw, 'signature'),
      'V5 sync request wire message must be signed.'
    ),
  };
  validateSignedRequest(request);
  return request;
}

function snapshotResponseInput(raw: unknown): KnowledgeSyncResponseV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 sync wire map.');
  const keyId = readOwnField(raw, 'keyId');
  const keyringRoot = readOwnField(raw, 'keyringRoot');
  const response: KnowledgeSyncResponseV1 = {
    version: asVersion(readOwnField(raw, 'version') as CborValue),
    kind: asLiteral(readOwnField(raw, 'kind') as CborValue, 'sync-response'),
    requestRoot: asDigest(readOwnField(raw, 'requestRoot') as CborValue),
    responder: asText(readOwnField(raw, 'responder') as CborValue),
    summary: snapshotSummaryInput(readOwnField(raw, 'summary')),
    relation: asRelation(readOwnField(raw, 'relation') as CborValue),
    objectIds: asDigestArray(readOwnField(raw, 'objectIds') as CborValue),
    eventIds: asDigestArray(readOwnField(raw, 'eventIds') as CborValue),
    algorithm: asText(readOwnField(raw, 'algorithm') as CborValue),
    ...(keyId === undefined ? {} : { keyId: asText(keyId as CborValue) }),
    ...(keyringRoot === undefined
      ? {}
      : { keyringRoot: asDigest(keyringRoot as CborValue) }),
    issuedAt: asSafeNumber(readOwnField(raw, 'issuedAt') as CborValue),
    expiresAt: asSafeNumber(readOwnField(raw, 'expiresAt') as CborValue),
    signature: copyUint8ArrayStrict(
      readOwnField(raw, 'signature'),
      'V5 sync response wire message must be signed.'
    ),
  };
  validateSignedResponse(response);
  return response;
}

/** Encode a signed request as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncRequestV1(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  const snapped = snapshotRequestInput(request);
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
    version: asVersion(readOwnField(record, 'version') as CborValue),
    kind: asLiteral(readOwnField(record, 'kind') as CborValue, 'sync-request'),
    requestId: asDigest(readOwnField(record, 'requestId') as CborValue),
    sender: asText(readOwnField(record, 'sender') as CborValue),
    summary: asSummary(readOwnField(record, 'summary') as CborValue),
    wantObjectIds: asDigestArray(
      readOwnField(record, 'wantObjectIds') as CborValue
    ),
    wantEventIds: asDigestArray(
      readOwnField(record, 'wantEventIds') as CborValue
    ),
    algorithm: asText(readOwnField(record, 'algorithm') as CborValue),
    ...asOptionalText('keyId', readOwnField(record, 'keyId') as CborValue),
    ...asOptionalDigest(
      'keyringRoot',
      readOwnField(record, 'keyringRoot') as CborValue
    ),
    nonce: asBytes(readOwnField(record, 'nonce') as CborValue),
    issuedAt: asSafeNumber(readOwnField(record, 'issuedAt') as CborValue),
    expiresAt: asSafeNumber(readOwnField(record, 'expiresAt') as CborValue),
    signature: asBytes(readOwnField(record, 'signature') as CborValue),
  };
  validateSignedRequest(request);
  return request;
}

/** Encode a signed response as a bounded, canonical CBOR wire message. */
export function encodeKnowledgeSyncResponseV1(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  const snapped = snapshotResponseInput(response);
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
    version: asVersion(readOwnField(record, 'version') as CborValue),
    kind: asLiteral(readOwnField(record, 'kind') as CborValue, 'sync-response'),
    requestRoot: asDigest(readOwnField(record, 'requestRoot') as CborValue),
    responder: asText(readOwnField(record, 'responder') as CborValue),
    summary: asSummary(readOwnField(record, 'summary') as CborValue),
    relation: asRelation(readOwnField(record, 'relation') as CborValue),
    objectIds: asDigestArray(readOwnField(record, 'objectIds') as CborValue),
    eventIds: asDigestArray(readOwnField(record, 'eventIds') as CborValue),
    algorithm: asText(readOwnField(record, 'algorithm') as CborValue),
    ...asOptionalText('keyId', readOwnField(record, 'keyId') as CborValue),
    ...asOptionalDigest(
      'keyringRoot',
      readOwnField(record, 'keyringRoot') as CborValue
    ),
    issuedAt: asSafeNumber(readOwnField(record, 'issuedAt') as CborValue),
    expiresAt: asSafeNumber(readOwnField(record, 'expiresAt') as CborValue),
    signature: asBytes(readOwnField(record, 'signature') as CborValue),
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
    version: asVersion(readOwnField(record, 'version') as CborValue),
    stateRoot: asDigest(readOwnField(record, 'stateRoot') as CborValue),
    commitDigest: asDigest(readOwnField(record, 'commitDigest') as CborValue),
    sequence: asSafeNumber(readOwnField(record, 'sequence') as CborValue),
    parents: asDigestArray(readOwnField(record, 'parents') as CborValue),
    objectRoot: asDigest(readOwnField(record, 'objectRoot') as CborValue),
    eventRoot: asDigest(readOwnField(record, 'eventRoot') as CborValue),
    ...asOptionalDigest(
      'keyringRoot',
      readOwnField(record, 'keyringRoot') as CborValue
    ),
    summaryRoot: asDigest(readOwnField(record, 'summaryRoot') as CborValue),
  };
  if (syncSummaryRootV1(summary) !== summary.summaryRoot)
    throw new Error('Malformed V5 sync summary wire value.');
  return summary;
}

function validateSignedRequest(request: KnowledgeSyncRequestV1): void {
  syncRequestPayloadV1(request);
  digestBytes(request.requestId);
  if (request.signature.length === 0)
    throw new Error('V5 sync request wire message must be signed.');
}

function validateSignedResponse(response: KnowledgeSyncResponseV1): void {
  syncResponsePayloadV1(response);
  if (response.signature.length === 0)
    throw new Error('V5 sync response wire message must be signed.');
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1)
    throw new Error('V5 sync wire message exceeds the size limit.');
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  const bytes = copyWireInputBounded(input);
  return decodeCanonicalCbor(bytes);
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (!isPlainRecord(value)) throw new Error('Malformed V5 sync wire map.');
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
    required.some((key) => !REFLECT_APPLY(HAS_OWN, record, [key])) ||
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
  if (typeof value === 'bigint') {
    if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
      throw new Error('Malformed V5 sync wire integer.');
    }
    return Number(value);
  }
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0)
  ) {
    throw new Error('Malformed V5 sync wire integer.');
  }
  return value;
}
function asBytes(value: CborValue | undefined): Uint8Array {
  return copyUint8ArrayStrict(value, 'Malformed V5 sync wire bytes.');
}
function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value);
  if (!CANONICAL_DIGEST_RE.test(text))
    throw new Error('Malformed V5 sync wire digest.');
  digestBytes(text);
  return text;
}
function asDigestArray(value: CborValue | undefined): Digest[] {
  if (!ARRAY_IS_ARRAY(value))
    throw new Error('Malformed V5 sync wire digest list.');
  const len = value.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Malformed V5 sync wire digest list.');
  }
  if (Object.keys(value).length < len) {
    throw new Error('Malformed V5 sync wire digest list.');
  }
  const out: Digest[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
      throw new Error('Malformed V5 sync wire digest list.');
    }
    out.push(asDigest(value[i]));
    if (value.length !== len) {
      throw new Error('Malformed V5 sync wire digest list.');
    }
  }
  return out;
}
function asRelation(value: CborValue | undefined): KnowledgeSyncRelationV1 {
  const relation = asText(value);
  if (!(RELATIONS as readonly string[]).includes(relation))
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
