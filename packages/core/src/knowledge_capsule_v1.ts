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
const KINDS: Readonly<Record<string, true>> = Object.freeze(
  Object.assign(Object.create(null), {
    source: true,
    chunk: true,
    claims: true,
    agents: true,
    metadata: true,
  })
);
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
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
  if (!isPlainRecord(input)) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const inputRec = input as unknown as Record<string, unknown>;
  const image = HAS_OWN.call(inputRec, 'image') ? inputRec.image : undefined;
  const rawObjectIds = HAS_OWN.call(inputRec, 'objectIds')
    ? inputRec.objectIds
    : undefined;
  if (!isPlainRecord(image) || !Array.isArray(rawObjectIds)) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const idCount = rawObjectIds.length;
  if (idCount > MAX_SELECTED) {
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  }
  const selectedIds: Digest[] = [];
  const wanted = new Set<string>();
  for (let i = 0; i < idCount; i += 1) {
    if (rawObjectIds.length !== idCount || !HAS_OWN.call(rawObjectIds, i)) {
      throw new Error('Malformed V5 exchange capsule input.');
    }
    const id = asDigest(rawObjectIds[i] as CborValue);
    if (wanted.has(id)) {
      throw new Error('V5 exchange capsule object id is repeated.');
    }
    wanted.add(id);
    selectedIds.push(id);
  }
  if (rawObjectIds.length !== idCount) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const imgRec = image as Record<string, unknown>;
  const imageObjects = HAS_OWN.call(imgRec, 'objects')
    ? imgRec.objects
    : undefined;
  const stateRoot = HAS_OWN.call(imgRec, 'stateRoot')
    ? (imgRec.stateRoot as Digest)
    : ('' as Digest);
  const commit = HAS_OWN.call(imgRec, 'commit')
    ? (imgRec.commit as KnowledgeCommitV1)
    : undefined;
  if (!Array.isArray(imageObjects) || !isPlainRecord(commit)) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const byId = new Map<string, KnowledgeObjectV1>();
  const allImageIds: Digest[] = [];
  for (let i = 0; i < imageObjects.length; i += 1) {
    if (!HAS_OWN.call(imageObjects, i)) {
      throw new Error('Malformed V5 exchange capsule input.');
    }
    const object = imageObjects[i] as KnowledgeObjectV1;
    byId.set(object.id, object);
    allImageIds.push(object.id);
  }
  const objects = [...selectedIds].sort(compareDigests).map((id) => {
    const object = byId.get(id);
    if (!object) {
      throw new Error('V5 exchange capsule object is not in the image.');
    }
    return {
      id: object.id,
      kind: object.kind,
      bytes: copyIntrinsicUint8Array(
        object.bytes,
        'Malformed V5 exchange capsule object bytes.'
      ),
      meta: object.meta,
    };
  });
  return verifyKnowledgeCapsuleV1(
    {
      version: 1,
      kind: 'exchange-capsule',
      stateRoot,
      commit,
      objectIds: allImageIds,
      objects,
    },
    stateRoot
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
  const record = asRecord(decodeCanonicalCbor(bytes));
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
    if (record.objects.length !== objectCount) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    if (!HAS_OWN.call(record.objects, i)) {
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
    if (typeof kind !== 'string' || !HAS_OWN.call(KINDS, kind))
      throw new Error('Malformed V5 exchange capsule object kind.');
    const bytes = copyIntrinsicUint8Array(
      objectRecord.bytes,
      'Malformed V5 exchange capsule object bytes.'
    );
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
  if (record.objects.length !== objectCount) {
    throw new Error('Malformed V5 exchange capsule object.');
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
  const len = value.length;
  const out: KnowledgeCapsuleObjectV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len || !HAS_OWN.call(value, i)) {
      throw new Error('Malformed V5 exchange capsule objects.');
    }
    const record = asRecord(value[i]);
    assertKeys(record, OBJECT_KEYS);
    const kind = asText(record.kind);
    if (!HAS_OWN.call(KINDS, kind))
      throw new Error('Malformed V5 exchange capsule object kind.');
    const bytes = copyIntrinsicUint8Array(
      record.bytes,
      'Malformed V5 exchange capsule object bytes.'
    );
    out.push({
      id: asDigest(record.id),
      kind: kind as KnowledgeObjectV1['kind'],
      bytes,
      meta: asMeta(record.meta),
    });
  }
  return out;
}

function asMeta(value: CborValue | undefined): Record<string, unknown> {
  const record = asRecord(value);
  return snapshotCborValue(record, 1, new WeakSet<object>()) as Record<
    string,
    unknown
  >;
}

function snapshotCborValue(
  value: unknown,
  depth: number,
  seen: WeakSet<object>
): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (isIntrinsicUint8Array(value)) {
    return copyIntrinsicUint8Array(
      value,
      'Malformed V5 exchange capsule metadata.'
    );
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
  if (typeof value === 'object' && value !== null) {
    if (seen.has(value)) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    let isArr = false;
    try {
      isArr = Array.isArray(value);
    } catch {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    if (isArr) {
      if (depth > V5_MAX_CBOR_DEPTH) {
        throw new Error('V5 CBOR nesting exceeds the limit.');
      }
      seen.add(value);
      try {
        const arr = value as unknown[];
        const len = arr.length;
        const out: CborValue[] = [];
        for (let i = 0; i < len; i += 1) {
          if (arr.length !== len || !HAS_OWN.call(arr, i)) {
            throw new Error('Malformed V5 exchange capsule metadata.');
          }
          out.push(snapshotCborValue(arr[i], depth + 1, seen));
        }
        if (arr.length !== len) {
          throw new Error('Malformed V5 exchange capsule metadata.');
        }
        return out;
      } finally {
        seen.delete(value);
      }
    }
    if (isPlainRecord(value)) {
      if (depth > V5_MAX_CBOR_DEPTH) {
        throw new Error('V5 CBOR nesting exceeds the limit.');
      }
      seen.add(value);
      try {
        const out: Record<string, CborValue> = {};
        const keys = Object.keys(value);
        for (let i = 0; i < keys.length; i += 1) {
          const key = keys[i];
          Object.defineProperty(out, key, {
            value: snapshotCborValue(value[key], depth + 1, seen),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
        return out;
      } finally {
        seen.delete(value);
      }
    }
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
    if (value.length !== len || !HAS_OWN.call(value, i)) {
      throw new Error('Malformed V5 exchange capsule text.');
    }
    out.push(asDigest(value[i]));
  }
  if (value.length !== len) {
    throw new Error('Malformed V5 exchange capsule digest list.');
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

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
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

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return false;
  try {
    return Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
        return true;
      }
    } catch {
      // SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown, errMsg: string): Uint8Array {
  if (!isIntrinsicUint8Array(value)) throw new Error(errMsg);
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : value.buffer;
  if (isDetachedArrayBuffer(buffer)) throw new Error(errMsg);
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : value.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : value.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(errMsg);
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function isPlainRecord(value: unknown): value is Record<string, CborValue> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
  if (value instanceof Error) return false;
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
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
