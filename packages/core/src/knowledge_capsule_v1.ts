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
const DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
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
    !Object.prototype.hasOwnProperty.call(input, 'objectIds') ||
    !isPlainRecord(input.image) ||
    !Object.prototype.hasOwnProperty.call(input.image, 'objects') ||
    !Array.isArray(input.image.objects) ||
    !Array.isArray(input.objectIds)
  ) {
    throw new Error('Malformed V5 exchange capsule input.');
  }
  if (input.objectIds.length > MAX_SELECTED)
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  const selectedIds: Digest[] = [];
  const wanted = new Set<Digest>();
  for (let i = 0; i < input.objectIds.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(input.objectIds, i)) {
      throw new Error('Malformed V5 exchange capsule digest list.');
    }
    const id = asDigest(input.objectIds[i]);
    if (wanted.has(id))
      throw new Error('V5 exchange capsule object id is repeated.');
    wanted.add(id);
    selectedIds.push(id);
  }
  const byId = new Map<Digest, KnowledgeObjectV1>();
  const imageObjectIds: Digest[] = [];
  for (let i = 0; i < input.image.objects.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(input.image.objects, i)) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    const object = input.image.objects[i];
    if (
      !isPlainRecord(object) ||
      !Object.prototype.hasOwnProperty.call(object, 'id') ||
      !Object.prototype.hasOwnProperty.call(object, 'kind') ||
      !Object.prototype.hasOwnProperty.call(object, 'bytes') ||
      !Object.prototype.hasOwnProperty.call(object, 'meta') ||
      !(object.bytes instanceof Uint8Array)
    ) {
      throw new Error('Malformed V5 exchange capsule object.');
    }
    const id = asDigest(object.id);
    byId.set(id, object as unknown as KnowledgeObjectV1);
    imageObjectIds.push(id);
  }
  const objects = selectedIds.sort(compareDigests).map((id) => {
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
  const stateRoot = Object.prototype.hasOwnProperty.call(
    input.image,
    'stateRoot'
  )
    ? input.image.stateRoot
    : (undefined as unknown as Digest);
  const commit = Object.prototype.hasOwnProperty.call(input.image, 'commit')
    ? input.image.commit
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
  verifyKnowledgeCapsuleV1(capsule, capsule.stateRoot);
  return canonicalCbor(capsuleToCbor(capsule));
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
  if (
    !isPlainRecord(capsule) ||
    capsule.version !== 1 ||
    capsule.kind !== 'exchange-capsule'
  ) {
    throw new Error('Malformed V5 exchange capsule.');
  }
  assertKeys(capsule as unknown as Record<string, CborValue>, CAPSULE_KEYS);
  if (!Array.isArray(capsule.objectIds))
    throw new Error('Malformed V5 exchange capsule digest list.');
  if (!Array.isArray(capsule.objects))
    throw new Error('Malformed V5 exchange capsule objects.');
  if (capsule.objects.length > MAX_SELECTED)
    throw new Error('V5 exchange capsule selects at most 64 objects.');
  asDigest(capsule.stateRoot);
  asDigest(expectedStateRoot);
  validateCommit(capsule.commit);
  asDigestList(capsule.objectIds);
  if (!isStrictlySorted(capsule.objectIds))
    throw new Error('V5 exchange capsule object ids must be sorted.');
  const known = new Set(capsule.objectIds);
  const seenObjects = new Set<Digest>();
  let previousObjectId: Digest | undefined;
  for (let i = 0; i < capsule.objects.length; i += 1) {
    const object = capsule.objects[i];
    if (!isPlainRecord(object))
      throw new Error('Malformed V5 exchange capsule object.');
    assertKeys(object as unknown as Record<string, CborValue>, OBJECT_KEYS);
    if (!KINDS.has(object.kind))
      throw new Error('Malformed V5 exchange capsule object kind.');
    if (!(object.bytes instanceof Uint8Array))
      throw new Error('Malformed V5 exchange capsule object bytes.');
    asMeta(object.meta as CborValue);
    asDigest(object.id);
    if (seenObjects.has(object.id))
      throw new Error('V5 exchange capsule object id is repeated.');
    if (
      previousObjectId !== undefined &&
      compareDigests(previousObjectId, object.id) >= 0
    ) {
      throw new Error('V5 exchange capsule objects must be sorted.');
    }
    const id = knowledgeObjectIdV1(object);
    if (id !== object.id)
      throw new Error('V5 exchange capsule object id mismatch.');
    if (!known.has(object.id))
      throw new Error('V5 exchange capsule object is outside the id list.');
    seenObjects.add(object.id);
    previousObjectId = object.id;
  }
  if (knowledgeObjectRootV1(capsule.objectIds) !== capsule.commit.objectRoot)
    throw new Error('V5 exchange capsule object root mismatch.');
  const state = knowledgeCommitStateV1(capsule.commit);
  if (
    state.stateRoot !== capsule.stateRoot ||
    capsule.stateRoot !== expectedStateRoot
  ) {
    throw new Error('V5 exchange capsule state root mismatch.');
  }
  return capsule;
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
  const record = asRecord(value);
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

function validateCommit(commit: KnowledgeCommitV1): void {
  asCommit(commit as unknown as CborValue, false);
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
  assertCborValue(record, 1);
  return record;
}

function assertCborValue(value: unknown, depth: number): void {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    value instanceof Uint8Array
  ) {
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    return;
  }
  if (typeof value === 'bigint') {
    const magnitude = value >= 0n ? value : -1n - value;
    if (magnitude > 0xffffffffffffffffn) {
      throw new Error('Malformed V5 exchange capsule metadata.');
    }
    return;
  }
  if (Array.isArray(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    for (let i = 0; i < value.length; i += 1) {
      assertCborValue(value[i], depth + 1);
    }
    return;
  }
  if (isPlainRecord(value)) {
    if (depth > V5_MAX_CBOR_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    for (const entry of Object.values(value)) {
      assertCborValue(entry, depth + 1);
    }
    return;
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
  const out: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    out.push(asDigest(value[i]));
  }
  return out;
}

function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value);
  if (!DIGEST_RE.test(text)) {
    throw new Error('Malformed V5 exchange capsule digest.');
  }
  digestBytes(text);
  return text;
}

function asText(value: CborValue | undefined): string {
  if (typeof value !== 'string' || !value)
    throw new Error('Malformed V5 exchange capsule text.');
  return value;
}

function asPositive(
  value: CborValue | undefined,
  allowBigInt = false
): number {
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
