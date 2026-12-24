import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  knowledgeCommitStateV1,
  knowledgeObjectIdV1,
  knowledgeObjectRootV1,
  type CborValue,
  type Digest,
  type KnowledgeCommitV1,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from './knowledge_image_v5.js';

const MAX_SELECTED = 64;
const KINDS = new Set(['source', 'chunk', 'claims', 'agents', 'metadata']);
const CAPSULE_KEYS = [
  'version',
  'kind',
  'stateRoot',
  'commit',
  'objectIds',
  'objects',
];
const COMMIT_KEYS = [
  'version',
  'parents',
  'transactionRoot',
  'objectRoot',
  'eventRoot',
  'views',
  'schemaRoot',
  'policyRoot',
  'runtimeContract',
  'sequence',
  'actor',
  'objectSegmentDigest',
  'eventSegmentDigest',
];
const OBJECT_KEYS = ['id', 'kind', 'bytes', 'meta'];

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

function isRealUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return false;
  }
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!isRealUint8Array(value)) return null;
  try {
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : value.byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

export type KnowledgeCapsuleObjectV1 = {
  id: Digest;
  kind: KnowledgeObjectV1['kind'];
  bytes: Uint8Array;
  meta: Record<string, unknown>;
};

export type KnowledgeCapsuleV1 = {
  version: 1;
  kind: 'exchange-capsule';
  stateRoot: Digest;
  commit: KnowledgeCommitV1;
  objectIds: Digest[];
  objects: KnowledgeCapsuleObjectV1[];
};

export function createKnowledgeCapsuleV1(input: {
  image: KnowledgeImageV5;
  objectIds: readonly Digest[];
}): KnowledgeCapsuleV1 {
  if (
    !input ||
    typeof input !== 'object' ||
    !input.image ||
    typeof input.image !== 'object' ||
    !Array.isArray(input.objectIds)
  ) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  if (input.objectIds.length > MAX_SELECTED)
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  const wanted = new Set(input.objectIds);
  if (wanted.size !== input.objectIds.length)
    throw new Error('V5 exchange capsule object id is repeated.');
  const byId = new Map(
    input.image.objects.map((object) => [object.id, object])
  );
  const objects = [...input.objectIds].sort(compareDigests).map((id) => {
    const object = byId.get(id);
    if (!object)
      throw new Error('V5 exchange capsule object is not in the image.');
    return {
      id: object.id,
      kind: object.kind,
      bytes: new Uint8Array(object.bytes),
      meta: object.meta,
    };
  });
  return verifyKnowledgeCapsuleV1(
    {
      version: 1,
      kind: 'exchange-capsule',
      stateRoot: input.image.stateRoot,
      commit: input.image.commit,
      objectIds: input.image.objects.map((object) => object.id),
      objects,
    },
    input.image.stateRoot
  );
}

export function encodeKnowledgeCapsuleV1(
  capsule: KnowledgeCapsuleV1
): Uint8Array {
  if (!isPlainRecord(capsule)) {
    throw new Error('Malformed V5 exchange capsule.');
  }
  const snapshot = copyOwnRecord(
    capsule as unknown as Record<string, CborValue>
  );
  const verified = verifyKnowledgeCapsuleV1(
    snapshot as unknown as KnowledgeCapsuleV1,
    snapshot.stateRoot as Digest
  );
  return canonicalCbor(capsuleToCbor(verified));
}

export function decodeKnowledgeCapsuleV1(
  bytes: Uint8Array
): KnowledgeCapsuleV1 {
  const copied = copyNonDetachedUint8Array(bytes);
  if (!copied) {
    throw new Error('Malformed V5 exchange capsule bytes.');
  }
  const record = asRecord(decodeCanonicalCbor(copied));
  assertKeys(record, CAPSULE_KEYS);
  if (asNumber(record.version) !== 1)
    throw new Error('Unsupported V5 exchange capsule version.');
  if (record.kind !== 'exchange-capsule')
    throw new Error('Malformed V5 exchange capsule kind.');
  return {
    version: 1,
    kind: 'exchange-capsule',
    stateRoot: asDigest(record.stateRoot),
    commit: asCommit(record.commit),
    objectIds: asDigestList(record.objectIds),
    objects: asObjects(record.objects),
  };
}

export function verifyKnowledgeCapsuleV1(
  capsule: KnowledgeCapsuleV1,
  expectedStateRoot: Digest
): KnowledgeCapsuleV1 {
  if (!isPlainRecord(capsule)) {
    throw new Error('Malformed V5 exchange capsule.');
  }
  const record = copyOwnRecord(capsule as unknown as Record<string, CborValue>);
  if (record.version !== 1 || record.kind !== 'exchange-capsule') {
    throw new Error('Malformed V5 exchange capsule.');
  }
  assertKeys(record, CAPSULE_KEYS);
  if (!Array.isArray(record.objectIds))
    throw new Error('Malformed V5 exchange capsule digest list.');
  if (!Array.isArray(record.objects))
    throw new Error('Malformed V5 exchange capsule objects.');
  const objectCount = record.objects.length;
  if (objectCount > MAX_SELECTED)
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  const stateRoot = asDigest(record.stateRoot);
  const expected = asDigest(expectedStateRoot);
  const commit = asCommit(record.commit);
  const objectIds = asDigestList(record.objectIds);
  if (!isStrictlySorted(objectIds))
    throw new Error('V5 exchange capsule object ids must be sorted.');
  const known = new Set(objectIds);
  const seenObjects = new Set<Digest>();
  const objects: KnowledgeCapsuleObjectV1[] = [];
  let previousObjectId: Digest | undefined;
  for (let i = 0; i < objectCount; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(record.objects, i)) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    const rawObject = record.objects[i];
    if (!isPlainRecord(rawObject))
      throw new Error('Malformed V5 exchange capsule object.');
    const objectRecord = copyOwnRecord(
      rawObject as unknown as Record<string, CborValue>
    );
    assertKeys(objectRecord, OBJECT_KEYS);
    const kind = objectRecord.kind;
    if (typeof kind !== 'string' || !KINDS.has(kind))
      throw new Error('Malformed V5 exchange capsule object kind.');
    const bytes = copyNonDetachedUint8Array(objectRecord.bytes);
    if (!bytes) {
      throw new Error('Malformed V5 exchange capsule object bytes.');
    }
    const meta = asMeta(objectRecord.meta as CborValue);
    const objectId = asDigest(objectRecord.id);
    if (seenObjects.has(objectId))
      throw new Error('V5 exchange capsule object id is repeated.');
    if (
      previousObjectId !== undefined &&
      compareDigests(previousObjectId, objectId) >= 0
    ) {
      throw new Error('V5 exchange capsule objects must be sorted.');
    }
    const object: KnowledgeCapsuleObjectV1 = {
      id: objectId,
      kind: kind as KnowledgeObjectV1['kind'],
      bytes,
      meta,
    };
    const id = knowledgeObjectIdV1(object);
    if (id !== object.id)
      throw new Error('V5 exchange capsule object id mismatch.');
    if (!known.has(object.id))
      throw new Error('V5 exchange capsule object is outside the id list.');
    seenObjects.add(object.id);
    previousObjectId = object.id;
    objects.push(object);
  }
  if (knowledgeObjectRootV1(objectIds) !== commit.objectRoot)
    throw new Error('V5 exchange capsule object root mismatch.');
  const state = knowledgeCommitStateV1(commit);
  if (state.stateRoot !== stateRoot || stateRoot !== expected) {
    throw new Error('V5 exchange capsule state root mismatch.');
  }
  return {
    version: 1,
    kind: 'exchange-capsule',
    stateRoot,
    commit,
    objectIds,
    objects,
  };
}

function capsuleToCbor(capsule: KnowledgeCapsuleV1): CborValue {
  return {
    version: capsule.version,
    kind: capsule.kind,
    stateRoot: capsule.stateRoot,
    commit: {
      version: capsule.commit.version,
      parents: capsule.commit.parents,
      transactionRoot: capsule.commit.transactionRoot,
      objectRoot: capsule.commit.objectRoot,
      eventRoot: capsule.commit.eventRoot,
      views: capsule.commit.views,
      schemaRoot: capsule.commit.schemaRoot,
      policyRoot: capsule.commit.policyRoot,
      runtimeContract: capsule.commit.runtimeContract,
      sequence: capsule.commit.sequence,
      actor: capsule.commit.actor,
      objectSegmentDigest: capsule.commit.objectSegmentDigest,
      eventSegmentDigest: capsule.commit.eventSegmentDigest,
    },
    objectIds: capsule.objectIds,
    objects: capsule.objects.map((object) => ({
      id: object.id,
      kind: object.kind,
      bytes: object.bytes,
      meta: object.meta as CborValue,
    })),
  };
}

function asCommit(value: CborValue | undefined): KnowledgeCommitV1 {
  const record = copyOwnRecord(asRecord(value));
  assertKeys(record, COMMIT_KEYS);
  if (asNumber(record.version) !== 1)
    throw new Error('Unsupported V5 exchange capsule commit version.');
  const parents = asDigestList(record.parents);
  if (new Set(parents).size !== parents.length)
    throw new Error('Malformed V5 exchange capsule commit parents.');
  return {
    version: 1,
    parents,
    transactionRoot: asDigest(record.transactionRoot),
    objectRoot: asDigest(record.objectRoot),
    eventRoot: asDigest(record.eventRoot),
    views: asDigestRecord(record.views),
    schemaRoot: asDigest(record.schemaRoot),
    policyRoot: asDigest(record.policyRoot),
    runtimeContract: asDigest(record.runtimeContract),
    sequence: asPositive(record.sequence),
    actor: asText(record.actor),
    objectSegmentDigest: asDigest(record.objectSegmentDigest),
    eventSegmentDigest: asDigest(record.eventSegmentDigest),
  };
}

function asObjects(value: CborValue | undefined): KnowledgeCapsuleObjectV1[] {
  if (!Array.isArray(value))
    throw new Error('Malformed V5 exchange capsule objects.');
  const out: KnowledgeCapsuleObjectV1[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const record = asRecord(value[i]);
    assertKeys(record, OBJECT_KEYS);
    const kind = asText(record.kind);
    if (!KINDS.has(kind))
      throw new Error('Malformed V5 exchange capsule object kind.');
    const copiedBytes = copyNonDetachedUint8Array(record.bytes);
    if (!copiedBytes)
      throw new Error('Malformed V5 exchange capsule object bytes.');
    out.push({
      id: asDigest(record.id),
      kind: kind as KnowledgeObjectV1['kind'],
      bytes: copiedBytes,
      meta: asMeta(record.meta),
    });
  }
  return out;
}

function asMeta(value: CborValue | undefined): Record<string, unknown> {
  const record = asRecord(value);
  return snapshotCborValue(record, 1) as Record<string, unknown>;
}

function snapshotCborValue(value: unknown, depth: number): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (isRealUint8Array(value)) {
    const copied = copyNonDetachedUint8Array(value);
    if (!copied) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    return copied;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    return value;
  }
  if (typeof value === 'bigint') {
    const magnitude = value >= 0n ? value : -1n - value;
    if (magnitude > 0xffffffffffffffffn) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    const len = value.length;
    const out: CborValue[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) {
        throw new Error('Malformed V5 exchange capsule metadata.');
      }
      out.push(snapshotCborValue(value[i], depth + 1));
    }
    return out;
  }
  if (isPlainRecord(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    const out: Record<string, CborValue> = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      Object.defineProperty(out, key, {
        value: snapshotCborValue(value[key], depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  throw new Error('Malformed V5 exchange capsule metadata.');
}

function asDigestRecord(value: CborValue | undefined): Record<string, Digest> {
  const record = asRecord(value);
  const views: Record<string, Digest> = {};
  for (const [key, entry] of Object.entries(record)) {
    Object.defineProperty(views, key, {
      value: asDigest(entry),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return views;
}

function asDigestList(value: CborValue | undefined): Digest[] {
  if (!Array.isArray(value))
    throw new Error('Malformed V5 exchange capsule digest list.');
  const len = value.length;
  const out: Digest[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error('Malformed V5 exchange capsule text.');
    }
    out.push(asDigest(value[i]));
  }
  return out;
}

function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value);
  digestBytes(text);
  return text;
}

function asText(value: CborValue | undefined): string {
  if (typeof value !== 'string' || !value)
    throw new Error('Malformed V5 exchange capsule text.');
  return value;
}

function asPositive(value: CborValue | undefined): number {
  const number = asNumber(value);
  if (number < 1) throw new Error('Malformed V5 exchange capsule integer.');
  return number;
}

function asNumber(value: CborValue | undefined): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  )
    throw new Error('Malformed V5 exchange capsule integer.');
  return number;
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const SENTINEL_TARGET = {};
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ } }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ } }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, CborValue> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function copyOwnRecord(
  record: Record<string, CborValue>
): Record<string, CborValue> {
  const copy: Record<string, CborValue> = {};
  const keys = Object.keys(record);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    Object.defineProperty(copy, key, {
      value: record[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (!isPlainRecord(value)) {
    throw new Error('Malformed V5 exchange capsule map.');
  }
  return value;
}

function assertKeys(record: Record<string, CborValue>, keys: string[]): void {
  const allowed = new Set(keys);
  const present = Object.keys(record);
  if (
    present.length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(record, key)) ||
    present.some((key) => !allowed.has(key))
  ) {
    throw new Error('Malformed V5 exchange capsule fields.');
  }
}

function compareDigests(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isStrictlySorted(ids: readonly string[]): boolean {
  for (let i = 1; i < ids.length; i += 1) {
    if (compareDigests(ids[i - 1], ids[i]) >= 0) return false;
  }
  return true;
}
