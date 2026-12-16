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
    !isPlainRecord(input) ||
    !Object.prototype.hasOwnProperty.call(input, 'image') ||
    !Object.prototype.hasOwnProperty.call(input, 'objectIds')
  ) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const image = input.image;
  const requestedIds = input.objectIds;
  if (
    !isPlainRecord(image) ||
    !Object.prototype.hasOwnProperty.call(image, 'objects')
  ) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const imageObjects = image.objects;
  if (!Array.isArray(imageObjects) || !Array.isArray(requestedIds)) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  const requestedLen = requestedIds.length;
  if (requestedLen > MAX_SELECTED)
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  const selectedIds: Digest[] = [];
  const wanted = new Set<Digest>();
  for (let i = 0; i < requestedLen; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(requestedIds, i)) {
      throw new Error('Malformed V5 exchange capsule digest list.');
    }
    const id = asDigest(requestedIds[i]);
    if (wanted.has(id))
      throw new Error('V5 exchange capsule object id is repeated.');
    wanted.add(id);
    selectedIds.push(id);
  }
  const byId = new Map<Digest, KnowledgeCapsuleObjectV1>();
  const imageObjectIds: Digest[] = [];
  const imageObjectLen = imageObjects.length;
  for (let i = 0; i < imageObjectLen; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(imageObjects, i)) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    const rawObject = imageObjects[i];
    if (
      !isPlainRecord(rawObject) ||
      !Object.prototype.hasOwnProperty.call(rawObject, 'id') ||
      !Object.prototype.hasOwnProperty.call(rawObject, 'kind') ||
      !Object.prototype.hasOwnProperty.call(rawObject, 'bytes') ||
      !Object.prototype.hasOwnProperty.call(rawObject, 'meta')
    ) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    const id = asDigest(rawObject.id);
    const kind = rawObject.kind;
    const rawBytes = rawObject.bytes;
    const meta = rawObject.meta;
    if (!(rawBytes instanceof Uint8Array) || !ArrayBuffer.isView(rawBytes)) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    byId.set(id, {
      id,
      kind: kind as KnowledgeObjectV1['kind'],
      bytes: rawBytes,
      meta: meta as Record<string, unknown>,
    });
    imageObjectIds.push(id);
  }
  const objects = selectedIds.sort(compareDigests).map((id) => {
    const object = byId.get(id);
    if (!object)
      throw new Error('V5 exchange capsule object is not in the image.');
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(object.bytes);
    } catch {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    return {
      id: object.id,
      kind: object.kind,
      bytes,
      meta: object.meta,
    };
  });
  const stateRoot = Object.prototype.hasOwnProperty.call(image, 'stateRoot')
    ? (image.stateRoot as Digest)
    : (undefined as unknown as Digest);
  const commit = Object.prototype.hasOwnProperty.call(image, 'commit')
    ? (image.commit as KnowledgeCommitV1)
    : (undefined as unknown as KnowledgeCommitV1);
  return verifyKnowledgeCapsuleV1(
    {
      version: 1,
      kind: 'exchange-capsule',
      stateRoot,
      commit,
      objectIds: imageObjectIds,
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
  if (!(bytes instanceof Uint8Array)) {
    throw new Error('Malformed V5 exchange capsule bytes.');
  }
  const record = asRecord(decodeCanonicalCbor(bytes));
  assertKeys(record, CAPSULE_KEYS);
  if (asNumber(record.version, true) !== 1)
    throw new Error('Unsupported V5 exchange capsule version.');
  if (record.kind !== 'exchange-capsule')
    throw new Error('Malformed V5 exchange capsule kind.');
  return {
    version: 1,
    kind: 'exchange-capsule',
    stateRoot: asDigest(record.stateRoot),
    commit: asCommit(record.commit, true),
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
    if (
      !(objectRecord.bytes instanceof Uint8Array) ||
      !ArrayBuffer.isView(objectRecord.bytes)
    ) {
      throw new Error('Malformed V5 exchange capsule object bytes.');
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(objectRecord.bytes);
    } catch {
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

function asCommit(
  value: CborValue | undefined,
  allowBigInt = false
): KnowledgeCommitV1 {
  const record = copyOwnRecord(asRecord(value));
  assertKeys(record, COMMIT_KEYS);
  if (asNumber(record.version, allowBigInt) !== 1)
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
    sequence: asPositive(record.sequence, allowBigInt),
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
    if (!(record.bytes instanceof Uint8Array))
      throw new Error('Malformed V5 exchange capsule object bytes.');
    out.push({
      id: asDigest(record.id),
      kind: kind as KnowledgeObjectV1['kind'],
      bytes: record.bytes,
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
  if (value instanceof Uint8Array) {
    if (!ArrayBuffer.isView(value)) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    try {
      return new Uint8Array(value);
    } catch {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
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

function asPositive(value: CborValue | undefined, allowBigInt = false): number {
  const number = asNumber(value, allowBigInt);
  if (number < 1) throw new Error('Malformed V5 exchange capsule integer.');
  return number;
}

function asNumber(value: CborValue | undefined, allowBigInt = false): number {
  const number =
    allowBigInt && typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  )
    throw new Error('Malformed V5 exchange capsule integer.');
  return number;
}

function isPlainRecord(value: unknown): value is Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
