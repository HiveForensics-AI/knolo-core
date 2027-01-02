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
  if (!isObjectNonArraySafe(input)) {
    throw new Error(
      'Malformed V5 exchange capsule input. Input must be an object with image and objectIds.'
    );
  }
  const image = ownValueSafe(input, 'image') as KnowledgeImageV5 | undefined;
  if (!isObjectNonArraySafe(image)) {
    throw new Error(
      'Malformed V5 exchange capsule input. image must be a mounted V5 knowledge image.'
    );
  }
  const rawObjectIds = ownValueSafe(input, 'objectIds');
  if (!isArraySafe(rawObjectIds)) {
    throw new Error(
      'Malformed V5 exchange capsule input. objectIds must be an array of digests.'
    );
  }
  const objectIdsLength = arrayLengthSafe(rawObjectIds);
  if (objectIdsLength === null) {
    throw new Error(
      'Malformed V5 exchange capsule input. objectIds must be an array of digests.'
    );
  }
  if (objectIdsLength > MAX_SELECTED) {
    throw new Error(
      `V5 exchange capsule selects at most 64 objects. Received ${objectIdsLength} objectIds.`
    );
  }
  const wanted = new Set<Digest>();
  const selectedIds: Digest[] = [];
  for (let i = 0; i < objectIdsLength; i += 1) {
    if (!hasOwnSafe(rawObjectIds, i)) {
      throw new Error(
        `Malformed V5 exchange capsule input. objectIds[${i}] must not be a sparse hole.`
      );
    }
    const id = ownValueSafe(rawObjectIds, i) as Digest;
    if (wanted.has(id)) {
      throw new Error(
        `V5 exchange capsule object id is repeated. objectIds[${i}] is duplicated.`
      );
    }
    wanted.add(id);
    selectedIds.push(id);
  }
  const imageObjects = ownValueSafe(image, 'objects');
  if (!isArraySafe(imageObjects)) {
    throw new Error(
      'Malformed V5 exchange capsule input. image must be a mounted V5 knowledge image.'
    );
  }
  const byId = new Map(
    (imageObjects as KnowledgeImageV5['objects']).map((object) => [
      object.id,
      object,
    ])
  );
  const objects = selectedIds
    .slice()
    .sort(compareDigests)
    .map((id) => {
      const object = byId.get(id);
      if (!object) {
        throw new Error(
          `V5 exchange capsule object is not in the image. ${shownName(id, 'The requested object id')} was not found in image.objects.`
        );
      }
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
      stateRoot: image.stateRoot,
      commit: image.commit,
      objectIds: (imageObjects as KnowledgeImageV5['objects']).map(
        (object) => object.id
      ),
      objects,
    },
    image.stateRoot
  );
}

export function encodeKnowledgeCapsuleV1(
  capsule: KnowledgeCapsuleV1
): Uint8Array {
  if (!isPlainRecord(capsule)) {
    throw new Error(
      'Malformed V5 exchange capsule. Capsule must be a plain object.'
    );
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
    throw new Error(
      'Malformed V5 exchange capsule bytes. Input must be a non-detached Uint8Array.'
    );
  }
  const record = asRecord(decodeCanonicalCbor(copied), 'capsule');
  assertKeys(record, CAPSULE_KEYS, 'capsule');
  if (asNumber(record.version, 'version') !== 1) {
    throw new Error(
      'Unsupported V5 exchange capsule version. version must be 1.'
    );
  }
  if (record.kind !== 'exchange-capsule') {
    throw new Error(
      'Malformed V5 exchange capsule kind. kind must be "exchange-capsule".'
    );
  }
  return {
    version: 1,
    kind: 'exchange-capsule',
    stateRoot: asDigest(record.stateRoot, 'stateRoot'),
    commit: asCommit(record.commit),
    objectIds: asDigestList(record.objectIds, 'objectIds'),
    objects: asObjects(record.objects),
  };
}

export function verifyKnowledgeCapsuleV1(
  capsule: KnowledgeCapsuleV1,
  expectedStateRoot: Digest
): KnowledgeCapsuleV1 {
  if (!isPlainRecord(capsule)) {
    throw new Error(
      'Malformed V5 exchange capsule. Capsule must be a plain object.'
    );
  }
  const record = copyOwnRecord(capsule as unknown as Record<string, CborValue>);
  if (record.version !== 1) {
    throw new Error('Malformed V5 exchange capsule. version must be 1.');
  }
  if (record.kind !== 'exchange-capsule') {
    throw new Error(
      'Malformed V5 exchange capsule. kind must be "exchange-capsule".'
    );
  }
  assertKeys(record, CAPSULE_KEYS, 'capsule');
  if (!isArraySafe(record.objectIds)) {
    throw new Error(
      'Malformed V5 exchange capsule digest list. objectIds must be an array.'
    );
  }
  if (!isArraySafe(record.objects)) {
    throw new Error(
      'Malformed V5 exchange capsule objects. objects must be an array.'
    );
  }
  const objectCount = arrayLengthSafe(record.objects);
  if (objectCount === null) {
    throw new Error(
      'Malformed V5 exchange capsule objects. objects must be an array.'
    );
  }
  if (objectCount > MAX_SELECTED) {
    throw new Error(
      `V5 exchange capsule selects at most 64 objects. Received ${objectCount} objects.`
    );
  }
  const stateRoot = asDigest(record.stateRoot, 'stateRoot');
  const expected = asDigest(expectedStateRoot, 'expectedStateRoot');
  const commit = asCommit(record.commit);
  const objectIds = asDigestList(record.objectIds, 'objectIds');
  const unsortedIndex = firstUnsortedIndex(objectIds);
  if (unsortedIndex !== -1) {
    throw new Error(
      `V5 exchange capsule object ids must be sorted. objectIds[${unsortedIndex}] is out of order or duplicated.`
    );
  }
  const known = new Set(objectIds);
  const seenObjects = new Set<Digest>();
  const objects: KnowledgeCapsuleObjectV1[] = [];
  let previousObjectId: Digest | undefined;
  for (let i = 0; i < objectCount; i += 1) {
    const objectPath = `objects[${i}]`;
    if (!hasOwnSafe(record.objects, i)) {
      throw new Error(
        `Malformed V5 exchange capsule object. ${objectPath} must not be a sparse hole.`
      );
    }
    const rawObject = ownValueSafe(record.objects, i);
    if (!isPlainRecord(rawObject)) {
      throw new Error(
        `Malformed V5 exchange capsule object. ${objectPath} must be a plain object.`
      );
    }
    const objectRecord = copyOwnRecord(
      rawObject as unknown as Record<string, CborValue>
    );
    assertKeys(objectRecord, OBJECT_KEYS, objectPath);
    const kind = objectRecord.kind;
    if (typeof kind !== 'string' || !KINDS.has(kind)) {
      throw new Error(
        `Malformed V5 exchange capsule object kind. ${objectPath}.kind must be "source", "chunk", "claims", "agents", or "metadata".`
      );
    }
    const bytes = copyNonDetachedUint8Array(objectRecord.bytes);
    if (!bytes) {
      throw new Error(
        `Malformed V5 exchange capsule object bytes. ${objectPath}.bytes must be a non-detached Uint8Array.`
      );
    }
    const meta = asMeta(objectRecord.meta as CborValue, `${objectPath}.meta`);
    const objectId = asDigest(objectRecord.id, `${objectPath}.id`);
    if (seenObjects.has(objectId)) {
      throw new Error(
        `V5 exchange capsule object id is repeated. ${objectPath}.id is duplicated.`
      );
    }
    if (
      previousObjectId !== undefined &&
      compareDigests(previousObjectId, objectId) >= 0
    ) {
      throw new Error(
        `V5 exchange capsule objects must be sorted. ${objectPath}.id is out of order.`
      );
    }
    const object: KnowledgeCapsuleObjectV1 = {
      id: objectId,
      kind: kind as KnowledgeObjectV1['kind'],
      bytes,
      meta,
    };
    const id = knowledgeObjectIdV1(object);
    if (id !== object.id) {
      throw new Error(
        `V5 exchange capsule object id mismatch. ${objectPath}.id does not match the object digest.`
      );
    }
    if (!known.has(object.id)) {
      throw new Error(
        `V5 exchange capsule object is outside the id list. ${objectPath}.id is not in objectIds.`
      );
    }
    seenObjects.add(object.id);
    previousObjectId = object.id;
    objects.push(object);
  }
  if (knowledgeObjectRootV1(objectIds) !== commit.objectRoot) {
    throw new Error(
      'V5 exchange capsule object root mismatch. commit.objectRoot does not match objectIds.'
    );
  }
  const state = knowledgeCommitStateV1(commit);
  if (state.stateRoot !== stateRoot) {
    throw new Error(
      'V5 exchange capsule state root mismatch. stateRoot does not match commit.'
    );
  }
  if (stateRoot !== expected) {
    throw new Error(
      'V5 exchange capsule state root mismatch. stateRoot does not match expectedStateRoot.'
    );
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
  const record = copyOwnRecord(asRecord(value, 'commit'));
  assertKeys(record, COMMIT_KEYS, 'commit');
  if (asNumber(record.version, 'commit.version') !== 1) {
    throw new Error(
      'Unsupported V5 exchange capsule commit version. commit.version must be 1.'
    );
  }
  const parents = asDigestList(record.parents, 'commit.parents');
  const seenParents = new Set<Digest>();
  for (let i = 0; i < parents.length; i += 1) {
    if (seenParents.has(parents[i])) {
      throw new Error(
        `Malformed V5 exchange capsule commit parents. commit.parents[${i}] is duplicated.`
      );
    }
    seenParents.add(parents[i]);
  }
  return {
    version: 1,
    parents,
    transactionRoot: asDigest(record.transactionRoot, 'commit.transactionRoot'),
    objectRoot: asDigest(record.objectRoot, 'commit.objectRoot'),
    eventRoot: asDigest(record.eventRoot, 'commit.eventRoot'),
    views: asDigestRecord(record.views, 'commit.views'),
    schemaRoot: asDigest(record.schemaRoot, 'commit.schemaRoot'),
    policyRoot: asDigest(record.policyRoot, 'commit.policyRoot'),
    runtimeContract: asDigest(record.runtimeContract, 'commit.runtimeContract'),
    sequence: asPositive(record.sequence, 'commit.sequence'),
    actor: asText(record.actor, 'commit.actor'),
    objectSegmentDigest: asDigest(
      record.objectSegmentDigest,
      'commit.objectSegmentDigest'
    ),
    eventSegmentDigest: asDigest(
      record.eventSegmentDigest,
      'commit.eventSegmentDigest'
    ),
  };
}

function asObjects(value: CborValue | undefined): KnowledgeCapsuleObjectV1[] {
  if (!isArraySafe(value)) {
    throw new Error(
      'Malformed V5 exchange capsule objects. objects must be an array.'
    );
  }
  const len = arrayLengthSafe(value);
  if (len === null) {
    throw new Error(
      'Malformed V5 exchange capsule objects. objects must be an array.'
    );
  }
  const out: KnowledgeCapsuleObjectV1[] = [];
  for (let i = 0; i < len; i += 1) {
    const objectPath = `objects[${i}]`;
    if (!hasOwnSafe(value, i)) {
      throw new Error(
        `Malformed V5 exchange capsule object. ${objectPath} must not be a sparse hole.`
      );
    }
    const record = asRecord(
      ownValueSafe(value, i) as CborValue | undefined,
      objectPath
    );
    assertKeys(record, OBJECT_KEYS, objectPath);
    const kind = asText(record.kind, `${objectPath}.kind`);
    if (!KINDS.has(kind)) {
      throw new Error(
        `Malformed V5 exchange capsule object kind. ${objectPath}.kind must be "source", "chunk", "claims", "agents", or "metadata".`
      );
    }
    const copiedBytes = copyNonDetachedUint8Array(record.bytes);
    if (!copiedBytes) {
      throw new Error(
        `Malformed V5 exchange capsule object bytes. ${objectPath}.bytes must be a non-detached Uint8Array.`
      );
    }
    out.push({
      id: asDigest(record.id, `${objectPath}.id`),
      kind: kind as KnowledgeObjectV1['kind'],
      bytes: copiedBytes,
      meta: asMeta(record.meta, `${objectPath}.meta`),
    });
  }
  return out;
}

function asMeta(
  value: CborValue | undefined,
  path: string
): Record<string, unknown> {
  const record = asRecord(value, path);
  return snapshotCborValue(record, 1, path) as Record<string, unknown>;
}

function snapshotCborValue(
  value: unknown,
  depth: number,
  path: string
): CborValue {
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
      throw new Error(
        `Malformed V5 exchange capsule metadata. ${path} must not be a detached Uint8Array.`
      );
    }
    return copied;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new Error(
        `Malformed V5 exchange capsule metadata. ${path} must be a safe integer (not -0).`
      );
    }
    return value;
  }
  if (typeof value === 'bigint') {
    const magnitude = value >= 0n ? value : -1n - value;
    if (magnitude > 0xffffffffffffffffn) {
      throw new Error(
        `Malformed V5 exchange capsule metadata. ${path} bigint exceeds the 64-bit CBOR range.`
      );
    }
    return value;
  }
  if (isArraySafe(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error(
        `V5 CBOR nesting exceeds the limit. ${path} exceeds depth ${V5_MAX_CBOR_DEPTH}.`
      );
    }
    const len = arrayLengthSafe(value);
    if (len === null) {
      throw new Error(
        `Malformed V5 exchange capsule metadata. ${path} must be a CBOR-compatible value.`
      );
    }
    const out: CborValue[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!hasOwnSafe(value, i)) {
        throw new Error(
          `Malformed V5 exchange capsule metadata. ${path}[${i}] must not be a sparse hole.`
        );
      }
      let item: unknown;
      try {
        item = value[i];
      } catch {
        throw new Error(
          `Malformed V5 exchange capsule metadata. ${path}[${i}] must be a CBOR-compatible value.`
        );
      }
      out.push(snapshotCborValue(item, depth + 1, `${path}[${i}]`));
    }
    return out;
  }
  if (isPlainRecord(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error(
        `V5 CBOR nesting exceeds the limit. ${path} exceeds depth ${V5_MAX_CBOR_DEPTH}.`
      );
    }
    const out: Record<string, CborValue> = {};
    const keys = ownKeysSafe(value);
    if (!keys) {
      throw new Error(
        `Malformed V5 exchange capsule metadata. ${path} must be a CBOR-compatible value.`
      );
    }
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let fieldVal: unknown;
      try {
        fieldVal = value[key];
      } catch {
        throw new Error(
          `Malformed V5 exchange capsule metadata. ${childPath(path, key)} must be a CBOR-compatible value.`
        );
      }
      Object.defineProperty(out, key, {
        value: snapshotCborValue(fieldVal, depth + 1, childPath(path, key)),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  throw new Error(
    `Malformed V5 exchange capsule metadata. ${path} must be a CBOR-compatible value.`
  );
}

function asDigestRecord(
  value: CborValue | undefined,
  path: string
): Record<string, Digest> {
  const record = asRecord(value, path);
  const entries = ownEntriesSafe(record);
  if (!entries) {
    throw new Error(
      `Malformed V5 exchange capsule map. ${path} must be a plain object.`
    );
  }
  const views: Record<string, Digest> = {};
  for (const [key, entry] of entries) {
    Object.defineProperty(views, key, {
      value: asDigest(entry as CborValue | undefined, childPath(path, key)),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return views;
}

function asDigestList(value: CborValue | undefined, path: string): Digest[] {
  if (!isArraySafe(value)) {
    throw new Error(
      `Malformed V5 exchange capsule digest list. ${path} must be an array.`
    );
  }
  const len = arrayLengthSafe(value);
  if (len === null) {
    throw new Error(
      `Malformed V5 exchange capsule digest list. ${path} must be an array.`
    );
  }
  const out: Digest[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwnSafe(value, i)) {
      throw new Error(
        `Malformed V5 exchange capsule text. ${path}[${i}] must not be a sparse hole.`
      );
    }
    out.push(
      asDigest(ownValueSafe(value, i) as CborValue | undefined, `${path}[${i}]`)
    );
  }
  return out;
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

function asText(value: CborValue | undefined, path: string): string {
  if (typeof value !== 'string' || !value) {
    throw new Error(
      `Malformed V5 exchange capsule text. ${path} must be a non-empty string.`
    );
  }
  return value;
}

function asPositive(value: CborValue | undefined, path: string): number {
  const number = asNumber(value, path);
  if (number < 1) {
    throw new Error(
      `Malformed V5 exchange capsule integer. ${path} must be at least 1.`
    );
  }
  return number;
}

function asNumber(value: CborValue | undefined, path: string): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  ) {
    throw new Error(
      `Malformed V5 exchange capsule integer. ${path} must be a safe integer (not -0).`
    );
  }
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
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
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
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag))
    return true;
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
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try {
      DATA_VIEW_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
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

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isObjectNonArraySafe(
  value: unknown
): value is Record<string, unknown> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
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

function ownEntriesSafe(value: object): Array<[string, unknown]> | null {
  try {
    return Object.entries(value);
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

function copyOwnRecord(
  record: Record<string, CborValue>
): Record<string, CborValue> {
  const keys = ownKeysSafe(record);
  if (!keys) {
    throw new Error(
      'Malformed V5 exchange capsule. Capsule must be a plain object.'
    );
  }
  const copy: Record<string, CborValue> = {};
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    let val: CborValue;
    try {
      val = record[key];
    } catch {
      throw new Error(
        'Malformed V5 exchange capsule. Capsule must be a plain object.'
      );
    }
    Object.defineProperty(copy, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

function asRecord(
  value: CborValue | undefined,
  path: string
): Record<string, CborValue> {
  if (!isPlainRecord(value)) {
    throw new Error(
      `Malformed V5 exchange capsule map. ${path} must be a plain object.`
    );
  }
  return value;
}

function assertKeys(
  record: Record<string, CborValue>,
  keys: string[],
  label: string
): void {
  const allowed = new Set(keys);
  const present = ownKeysSafe(record);
  if (!present) {
    throw new Error(
      `Malformed V5 exchange capsule map. ${label} must be a plain object.`
    );
  }
  for (const key of keys) {
    if (!hasOwnSafe(record, key)) {
      throw new Error(
        `Malformed V5 exchange capsule fields. ${label} is missing "${key}".`
      );
    }
  }
  for (const key of present) {
    if (!allowed.has(key)) {
      throw new Error(
        `Malformed V5 exchange capsule fields. ${label} has unexpected field "${shownName(key, '(unprintable)')}".`
      );
    }
  }
}

function childPath(base: string, key: string): string {
  return /^[A-Za-z_$][\w$]{0,63}$/.test(key)
    ? `${base}.${key}`
    : `${base}[${JSON.stringify(key.slice(0, 64))}]`;
}

function shownName(name: unknown, fallback: string): string {
  return typeof name === 'string' && /^[\w@.:/+-]{1,100}$/.test(name)
    ? name
    : fallback;
}

function compareDigests(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function firstUnsortedIndex(ids: readonly string[]): number {
  for (let i = 1; i < ids.length; i += 1) {
    if (compareDigests(ids[i - 1], ids[i]) >= 0) return i;
  }
  return -1;
}
