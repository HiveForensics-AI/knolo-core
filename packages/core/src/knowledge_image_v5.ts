import { withPolicyReason } from './policy_problem.js';
import {
  bytesToDigest,
  canonicalCbor,
  compareUtf8,
  decodeCanonicalCbor,
  decodeCbor,
  V5_MAX_CBOR_DEPTH,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './cbor.js';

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
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return null;
  }
}
import { mountPackFromBuffer } from './pack.runtime.js';
import { inspectPackV4 } from './pack.v4.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';
import {
  decodeVqfEnvelope,
  encodeVqfEnvelope,
  VQF_EVENT_CODEC_KIND,
  VQF_OBJECT_CODEC_KIND,
  VQF_QUERY_INDEX_CODEC_KIND,
} from './compression/vqf1/envelope.js';
import {
  KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
  V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
} from './knowledge_image_format.js';
import {
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  serializeKnowledgeQueryIndexV1,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_logic.js';

export {
  canonicalCbor,
  decodeCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  V5_MAX_CBOR_DEPTH,
};
export type { CborValue, Digest };

export const KNOWLEDGE_IMAGE_V5_MAGIC = 'KNLOV5\0\0';
export const KNOWLEDGE_IMAGE_V5_VERSION = 5;
export const KNOWLEDGE_IMAGE_V5_HEADER_SIZE = 16;
export const KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE = 128;
export {
  KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
  V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
};
export const V5_SEGMENT_FLAG_VQF1 = 0x0001;

const SUPERBLOCK_MAGIC = 'KNLOSB1\0';
const SEGMENT_MAGIC = 'KSEG';
const OBJECT_SEGMENT = 1;
const EVENT_SEGMENT = 2;
const COMMIT_SEGMENT = 3;
const OPTIONAL_SEGMENT_MIN = 128;
const MAX_SEGMENT_SIZE = 512 * 1024 * 1024;
const MAX_SEGMENTS = 1024;
export type KnowledgeObjectV1 = {
  id: Digest;
  kind: 'source' | 'chunk' | 'claims' | 'agents' | 'metadata';
  bytes: Uint8Array;
  meta: Record<string, unknown>;
};

export type KnowledgeEventV1 = {
  version: 1;
  id: Digest;
  transactionId: Digest;
  parents: Digest[];
  actor: string;
  actorCounter: number;
  kind: string;
  target: Digest;
  payload: Digest;
  provenance: Record<string, unknown>;
};

export type KnowledgeCommitV1 = {
  version: 1;
  parents: Digest[];
  transactionRoot: Digest;
  objectRoot: Digest;
  eventRoot: Digest;
  views: Record<string, Digest>;
  schemaRoot: Digest;
  policyRoot: Digest;
  runtimeContract: Digest;
  sequence: number;
  actor: string;
  objectSegmentDigest: Digest;
  eventSegmentDigest: Digest;
};

export type KnowledgePolicyRuleV1 = {
  effect: 'allow' | 'deny';
  action: 'query' | 'read';
  principal?: string;
  kind?: string;
};

export type KnowledgePolicyV1 = {
  version: 1;
  default: 'allow' | 'deny';
  rules?: KnowledgePolicyRuleV1[];
};

export type MigrationReceiptV1 = {
  version: 1;
  kind: 'v4-to-v5-migration';
  sourceDigest: Digest;
  sourceVersion: number;
  stateRoot: Digest;
  objectMappings: Array<{
    legacyBlockId: number;
    sourceObject: Digest;
    chunkObject: Digest;
  }>;
  receiptDigest: Digest;
};

export type KnowledgeImageV5 = {
  bytes: Uint8Array;
  stateRoot: Digest;
  commitDigest: Digest;
  commit: KnowledgeCommitV1;
  objects: KnowledgeObjectV1[];
  events: KnowledgeEventV1[];
  segments: KnowledgeImageSegment[];
  activeSuperblock: 'A' | 'B';
};

/** A verified, immutable-backed V5 reader with selective materialization. */
export interface KnowledgeImageReaderV5 {
  readonly stateRoot: Digest;
  readonly commitDigest: Digest;
  readonly commit: KnowledgeCommitV1;
  getObject(id: Digest): KnowledgeObjectV1 | undefined;
  getObjects(ids: Digest[]): KnowledgeObjectV1[];
  getQueryIndex(): KnowledgeQueryIndexV1 | undefined;
  materialize(): KnowledgeImageV5;
}

export type KnowledgeImageSegment = {
  kind: number;
  schema: number;
  flags: number;
  offset: number;
  length: number;
  payloadLength: number;
  digest: Digest;
};

export type VqfCompressionMode = 'fast' | 'balanced' | 'max';

export type CompressKnowledgeImageV5Options = {
  objects?: boolean;
  events?: boolean;
  index?: boolean;
  mode?: VqfCompressionMode;
};

export type KnowledgeObjectInput = Omit<KnowledgeObjectV1, 'id'> & {
  id?: Digest;
};
type ObjectInput = KnowledgeObjectInput;

export type CreateKnowledgeImageOptions = {
  objects: ObjectInput[];
  events?: Array<Omit<KnowledgeEventV1, 'id' | 'transactionId'>>;
  parents?: Digest[];
  additionalParents?: Digest[];
  preservedEvents?: KnowledgeEventV1[];
  actor?: string;
  sequence?: number;
  views?: Record<string, Digest>;
  policy?: KnowledgePolicyV1;
  commitOverrides?: Partial<
    Pick<
      KnowledgeCommitV1,
      'schemaRoot' | 'policyRoot' | 'runtimeContract' | 'views'
    >
  >;
  /** Internal/public foundation hook for append-only child commits. */
  baseImage?: KnowledgeImageV5;
};

/** Canonical policy root. An empty rule set preserves the V5 default-root form. */
function policyRoot(policy: KnowledgePolicyV1): Digest {
  if (
    policy.version !== 1 ||
    (policy.default !== 'allow' && policy.default !== 'deny')
  )
    throw new Error('Unsupported V5 policy.');
  const rules = policy.rules ?? [];
  for (const rule of rules) {
    if (
      (rule.effect !== 'allow' && rule.effect !== 'deny') ||
      (rule.action !== 'query' && rule.action !== 'read')
    )
      throw new Error('Invalid V5 policy rule.');
    if (
      rule.principal !== undefined &&
      (!rule.principal || typeof rule.principal !== 'string')
    )
      throw new Error('Invalid V5 policy principal.');
    if (
      rule.kind !== undefined &&
      (!rule.kind || typeof rule.kind !== 'string')
    )
      throw new Error('Invalid V5 policy kind.');
  }
  const normalizedRules = [...rules]
    .sort((left, right) =>
      compareUtf8(policyRuleKey(left), policyRuleKey(right))
    )
    .map((rule) => {
      const normalized: Record<string, CborValue> = {
        action: rule.action,
        effect: rule.effect,
      };
      if (rule.kind !== undefined) normalized.kind = rule.kind.toLowerCase();
      if (rule.principal !== undefined) normalized.principal = rule.principal;
      return normalized;
    });
  const body =
    normalizedRules.length > 0
      ? { default: policy.default, rules: normalizedRules }
      : { default: policy.default };
  return digestDomain('policy', canonicalCbor(body as unknown as CborValue));
}

/** Canonical policy root. An error says which rule of the policy is wrong. */
export function knowledgePolicyRootV5(policy: KnowledgePolicyV1): Digest {
  return withPolicyReason(policy, () => policyRoot(policy));
}

function policyRuleKey(rule: KnowledgePolicyRuleV1): string {
  return `${rule.effect}\0${rule.action}\0${rule.principal ?? ''}\0${rule.kind?.toLowerCase() ?? ''}`;
}

export type KnowledgeImageVerification = {
  valid: true;
  stateRoot: Digest;
  commitDigest: Digest;
  activeSuperblock: 'A' | 'B';
  segments: KnowledgeImageSegment[];
};

export function isKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): boolean {
  const bytes = asBytes(input);
  if (bytes.length < KNOWLEDGE_IMAGE_V5_HEADER_SIZE) return false;
  return (
    getTextDecoder().decode(bytes.slice(0, 8)) === KNOWLEDGE_IMAGE_V5_MAGIC
  );
}

export function createKnowledgeImageV5(
  options: CreateKnowledgeImageOptions
): KnowledgeImageV5 {
  const base = options.baseImage;
  const actor =
    options.actor ?? (base ? 'knolo-transaction' : 'knolo-migration');
  const parents = options.parents
    ? [...options.parents]
    : base
      ? [base.commitDigest, ...(options.additionalParents ?? [])]
      : [];
  const newObjects = options.objects.map((input) => {
    const bytes = new Uint8Array(input.bytes);
    const body = {
      kind: input.kind,
      bytes,
      meta: input.meta as unknown as CborValue,
    } as CborValue;
    const computedId = digestDomain('object', canonicalCbor(body));
    if (input.id !== undefined && input.id !== computedId)
      throw new Error('Object id does not match canonical payload.');
    return {
      id: computedId,
      kind: input.kind,
      bytes,
      meta: normalizeCborRecord(input.meta),
    } satisfies KnowledgeObjectV1;
  });
  const objectById = new Map<string, KnowledgeObjectV1>();
  for (const object of base?.objects ?? [])
    objectById.set(object.id, {
      ...object,
      bytes: new Uint8Array(object.bytes),
      meta: normalizeCborRecord(object.meta),
    });
  for (const object of newObjects) {
    if (!objectById.has(object.id)) objectById.set(object.id, object);
  }
  const objects = [...objectById.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  const objectPayload = canonicalCbor(
    objects.map((object) => objectToCbor(object))
  );
  const objectSegmentDigest = digestDomain('segment', objectPayload);
  const objectIds = objects.map((object) => object.id);
  const transactionObjects = [...newObjects].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const transactionObjectIds = base
    ? transactionObjects.map((object) => object.id)
    : objectIds;
  const seed = canonicalCbor({ actor, objects: transactionObjectIds, parents });
  const transactionId = digestDomain('transaction', seed);
  const suppliedEvents =
    options.events ??
    transactionObjects.map((object, i) => ({
      version: 1 as const,
      parents: i === 0 ? (base ? [base.commitDigest] : []) : [transactionId],
      actor,
      actorCounter: i + 1,
      kind: object.kind === 'chunk' ? 'document.put' : `${object.kind}.put`,
      target: object.id,
      payload: object.id,
      provenance: { objectId: object.id },
    }));
  const newEvents = suppliedEvents.map((event) => {
    const body = {
      ...event,
      transactionId,
      provenance: event.provenance as unknown as CborValue,
    } as CborValue;
    const created = {
      version: event.version,
      transactionId,
      parents: [...event.parents],
      actor: event.actor,
      actorCounter: event.actorCounter,
      kind: event.kind,
      target: event.target,
      payload: event.payload,
      provenance: normalizeCborRecord(event.provenance),
      id: digestDomain('event', canonicalCbor(body)),
    } satisfies KnowledgeEventV1;
    validateCreatedEvent(created);
    return created;
  });
  const preservedEvents = options.preservedEvents ?? [];
  for (const event of preservedEvents) {
    if (
      event.id !==
      digestDomain('event', canonicalCbor(eventIdentityToCbor(event)))
    )
      throw new Error('Preserved V5 event identity mismatch.');
  }
  const eventById = new Map<string, KnowledgeEventV1>();
  for (const event of base?.events ?? [])
    eventById.set(event.id, {
      ...event,
      parents: [...event.parents],
      provenance: normalizeCborRecord(event.provenance),
    });
  for (const event of preservedEvents) {
    const cloned = {
      ...event,
      parents: [...event.parents],
      provenance: normalizeCborRecord(event.provenance),
    };
    validateCreatedEvent(cloned);
    eventById.set(cloned.id, cloned);
  }
  for (const event of newEvents) eventById.set(event.id, event);
  const events = [...eventById.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const eventPayload = canonicalCbor(events.map((event) => eventToCbor(event)));
  const eventSegmentDigest = digestDomain('segment', eventPayload);
  const eventIds = events.map((event) => event.id);
  const transactionRoot = digestDomain(
    'transaction-root',
    canonicalCbor({
      transactionId,
      objectIds: transactionObjectIds,
      eventIds: [
        ...preservedEvents.map((event) => event.id),
        ...newEvents.map((event) => event.id),
      ].sort(),
    })
  );
  const objectRoot = digestDomain('object-root', canonicalCbor(objectIds));
  const eventRoot = digestDomain('event-root', canonicalCbor(eventIds));
  const rawViews = options.commitOverrides?.views ??
    options.views ?? {
      lexical: digestDomain(
        'view',
        canonicalCbor({ kind: 'lexical', objectIds })
      ),
    };
  const views = asDigestRecord(rawViews);
  const commit: KnowledgeCommitV1 = {
    version: 1,
    parents: asDigestArray(parents),
    transactionRoot: asDigest(transactionRoot),
    objectRoot: asDigest(objectRoot),
    eventRoot: asDigest(eventRoot),
    views,
    schemaRoot: asDigest(
      options.commitOverrides?.schemaRoot ??
        digestDomain('schema', canonicalCbor({ version: 1 }))
    ),
    policyRoot: asDigest(
      options.commitOverrides?.policyRoot ??
        base?.commit.policyRoot ??
        (options.policy
          ? knowledgePolicyRootV5(options.policy)
          : digestDomain('policy', canonicalCbor({ default: 'deny' })))
    ),
    runtimeContract: asDigest(
      options.commitOverrides?.runtimeContract ??
        digestDomain('runtime', canonicalCbor({ format: 5, codec: 'cbor-v1' }))
    ),
    sequence: options.sequence ?? (base ? base.commit.sequence + 1 : 1),
    actor,
    objectSegmentDigest,
    eventSegmentDigest,
  };
  if (
    typeof commit.actor !== 'string' ||
    commit.actor.length === 0 ||
    typeof commit.sequence !== 'number' ||
    !Number.isSafeInteger(commit.sequence) ||
    commit.sequence < 1
  ) {
    throw new Error('Invalid V5 commit payload.');
  }
  const commitPayload = canonicalCbor(commitToCbor(commit));
  const commitDigest = digestDomain('commit', commitPayload);
  const commitSegmentDigest = digestDomain('segment', commitPayload);
  const stateRoot = digestDomain('state', digestBytes(commitDigest));
  if (
    objectPayload.length > MAX_SEGMENT_SIZE ||
    eventPayload.length > MAX_SEGMENT_SIZE ||
    commitPayload.length > MAX_SEGMENT_SIZE
  ) {
    throw new Error('Invalid V5 segment length.');
  }
  const objectSegment = encodeSegment(OBJECT_SEGMENT, objectPayload, {
    digest: objectSegmentDigest,
  });
  const eventSegment = encodeSegment(EVENT_SEGMENT, eventPayload, {
    digest: eventSegmentDigest,
  });
  const commitSegment = encodeSegment(COMMIT_SEGMENT, commitPayload, {
    digest: commitSegmentDigest,
  });
  const dataStart =
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2;
  const eventOffset = dataStart + objectSegment.length;
  const commitOffset = eventOffset + eventSegment.length;
  const bytes = new Uint8Array(commitOffset + commitSegment.length);
  bytes.set(getTextEncoder().encode(KNOWLEDGE_IMAGE_V5_MAGIC), 0);
  const header = new DataView(bytes.buffer);
  header.setUint16(8, KNOWLEDGE_IMAGE_V5_VERSION, true);
  header.setUint16(10, 0, true);
  header.setUint16(12, KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE, true);
  header.setUint16(14, 0, true);
  bytes.set(objectSegment, dataStart);
  bytes.set(eventSegment, eventOffset);
  bytes.set(commitSegment, commitOffset);
  const superblock = encodeSuperblock(
    1n,
    commitOffset,
    commitSegment.length,
    commitDigest,
    stateRoot
  );
  bytes.set(superblock, KNOWLEDGE_IMAGE_V5_HEADER_SIZE);
  const segments: KnowledgeImageSegment[] = [
    {
      kind: OBJECT_SEGMENT,
      schema: 1,
      flags: 0,
      offset: dataStart,
      length: objectSegment.length,
      payloadLength: objectPayload.length,
      digest: objectSegmentDigest,
    },
    {
      kind: EVENT_SEGMENT,
      schema: 1,
      flags: 0,
      offset: eventOffset,
      length: eventSegment.length,
      payloadLength: eventPayload.length,
      digest: eventSegmentDigest,
    },
    {
      kind: COMMIT_SEGMENT,
      schema: 1,
      flags: 0,
      offset: commitOffset,
      length: commitSegment.length,
      payloadLength: commitPayload.length,
      digest: commitSegmentDigest,
    },
  ];
  return {
    bytes,
    stateRoot,
    commitDigest,
    activeSuperblock: 'A',
    commit,
    objects,
    events,
    segments,
  };
}

export function mountKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const bytes = asBytes(input);
  const parsed = parseKnowledgeImage(bytes);
  return { bytes: bytes.slice(), ...parsed };
}

export function openKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageReaderV5 {
  // Buffer.slice() would share the caller's storage.
  const ownedBytes = new Uint8Array(asBytes(input));
  const verified = mountKnowledgeImageV5(ownedBytes);
  const objects = new Map(
    verified.objects.map((object) => [object.id, object])
  );
  return {
    stateRoot: verified.stateRoot,
    commitDigest: verified.commitDigest,
    get commit() {
      return cloneKnowledgeCommit(verified.commit);
    },
    getObject(id) {
      const object = objects.get(id);
      return object
        ? {
            ...object,
            bytes: object.bytes.slice(),
            meta: cloneOwnedRecord(object.meta),
          }
        : undefined;
    },
    getObjects(ids) {
      const result: KnowledgeObjectV1[] = [];
      for (const id of ids) {
        const object = objects.get(id);
        if (object)
          result.push({
            ...object,
            bytes: object.bytes.slice(),
            meta: cloneOwnedRecord(object.meta),
          });
      }
      return result;
    },
    getQueryIndex() {
      return queryIndexFromKnowledgeImageV5(verified);
    },
    materialize() {
      return mountKnowledgeImageV5(ownedBytes);
    },
  };
}

function cloneKnowledgeCommit(commit: KnowledgeCommitV1): KnowledgeCommitV1 {
  return {
    ...commit,
    parents: [...commit.parents],
    views: cloneOwnedRecord(commit.views) as Record<string, Digest>,
  };
}

function cloneOwnedRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  return cloneOwnedValue(record) as Record<string, unknown>;
}

/** Clone values crossing the verified-reader boundary, including nested data. */
function cloneOwnedValue(value: unknown): unknown {
  const copied = copyNonDetachedUint8Array(value);
  if (copied !== null) return copied;
  if (Array.isArray(value)) return value.map((entry) => cloneOwnedValue(entry));
  if (value && typeof value === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      Object.defineProperty(copy, key, {
        configurable: true,
        enumerable: true,
        value: cloneOwnedValue(entry),
        writable: true,
      });
    }
    return copy;
  }
  return value;
}

/**
 * Opt-in physical VQF transcode. The commit and all logical payloads remain
 * byte-identical; segments whose complete envelope would grow are retained in
 * ordinary form.
 */
export function compressKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array,
  options: CompressKnowledgeImageV5Options = {}
): KnowledgeImageV5 {
  if (
    options.mode !== undefined &&
    options.mode !== 'fast' &&
    options.mode !== 'balanced' &&
    options.mode !== 'max'
  ) {
    throw new RangeError('Unsupported VQF compression profile.');
  }
  const original = asBytes(input);
  const parsed = parseKnowledgeImage(original);
  const compressObjects = options.objects !== false;
  const compressEvents = options.events !== false;
  const attachIndex = options.index === true;
  const dataStart =
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2;
  const originalCommit = parsed.segments.find(
    (segment) => segment.kind === COMMIT_SEGMENT
  );
  const existingQueryIndex = parsed.segments.find(
    (segment) => segment.kind === V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
  );
  let encodedCommitSegment: Uint8Array | undefined;
  if (!originalCommit) throw new Error('V5 image is missing a commit segment.');
  if (attachIndex) {
    for (const segment of parsed.segments) {
      if (segment.kind !== V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX) continue;
      const payload = original.slice(
        segment.offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
        segment.offset + segment.length
      );
      try {
        decodeVqfEnvelope(payload, VQF_QUERY_INDEX_CODEC_KIND);
      } catch {
        throw new Error('Unsupported V5 optional query-index segment.');
      }
    }
  }
  const encodedSegments = parsed.segments
    .filter(
      (segment) =>
        !attachIndex || segment.kind !== V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
    )
    .map((segment) => {
      const logicalPayload = readLogicalSegmentPayload(original, segment);
      const shouldCompress =
        (segment.kind === OBJECT_SEGMENT && compressObjects) ||
        (segment.kind === EVENT_SEGMENT && compressEvents);
      if (shouldCompress) {
        const codecKind =
          segment.kind === OBJECT_SEGMENT
            ? VQF_OBJECT_CODEC_KIND
            : VQF_EVENT_CODEC_KIND;
        const envelope = encodeVqfEnvelope(codecKind, logicalPayload, {
          sourceSpans: options.mode !== 'fast',
        });
        if (envelope.bytes.length < logicalPayload.length) {
          const encoded = encodeSegment(segment.kind, envelope.bytes, {
            flags: V5_SEGMENT_FLAG_VQF1,
            logicalPayload,
          });
          if (segment.kind === COMMIT_SEGMENT) encodedCommitSegment = encoded;
          return encoded;
        }
      }
      const encoded = encodeSegment(segment.kind, logicalPayload, {
        schema: segment.schema,
      });
      if (segment.kind === COMMIT_SEGMENT) encodedCommitSegment = encoded;
      return encoded;
    });
  if (attachIndex) {
    const index = createKnowledgeQueryIndexV5({
      ...parsed,
      bytes: original,
    });
    const logical = serializeKnowledgeQueryIndexV1(index);
    const envelope = encodeVqfEnvelope(VQF_QUERY_INDEX_CODEC_KIND, logical);
    if (envelope.bytes.length < logical.length) {
      encodedSegments.push(
        encodeSegment(V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX, envelope.bytes)
      );
    } else if (existingQueryIndex) {
      encodedSegments.push(
        original.slice(
          existingQueryIndex.offset,
          existingQueryIndex.offset + existingQueryIndex.length
        )
      );
    }
  }
  const commitIndex = encodedCommitSegment
    ? encodedSegments.indexOf(encodedCommitSegment)
    : -1;
  if (commitIndex < 0) throw new Error('V5 image is missing a commit segment.');
  const commitOffset =
    dataStart +
    encodedSegments
      .slice(0, commitIndex)
      .reduce((sum, segment) => sum + segment.length, 0);
  const commitSegment = encodedSegments[commitIndex];
  const output = new Uint8Array(
    dataStart +
      encodedSegments.reduce((sum, segment) => sum + segment.length, 0)
  );
  output.set(original.slice(0, dataStart));
  let offset = dataStart;
  for (const segment of encodedSegments) {
    output.set(segment, offset);
    offset += segment.length;
  }
  for (let i = 0; i < 2; i++) {
    const superblockOffset =
      KNOWLEDGE_IMAGE_V5_HEADER_SIZE + i * KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE;
    const candidate = readSuperblock(
      original,
      superblockOffset,
      i === 0 ? 'A' : 'B'
    );
    if (
      candidate &&
      candidate.commitOffset === originalCommit.offset &&
      candidate.commitLength === originalCommit.length &&
      candidate.commitDigest === parsed.commitDigest &&
      candidate.stateRoot === parsed.stateRoot
    ) {
      output.set(
        encodeSuperblock(
          candidate.generation,
          commitOffset,
          commitSegment.length,
          parsed.commitDigest,
          parsed.stateRoot
        ),
        superblockOffset
      );
    }
  }
  return mountKnowledgeImageV5(output);
}

export function inspectKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageVerification {
  const parsed = parseKnowledgeImage(asBytes(input));
  return {
    valid: true,
    stateRoot: parsed.stateRoot,
    commitDigest: parsed.commitDigest,
    activeSuperblock: parsed.activeSuperblock,
    segments: parsed.segments,
  };
}

export function verifyKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageVerification {
  return inspectKnowledgeImageV5(input);
}

export function stateRoot(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): Digest {
  return typeof input === 'object' && input !== null && 'stateRoot' in input
    ? input.stateRoot
    : inspectKnowledgeImageV5(input as ArrayBufferLike | Uint8Array).stateRoot;
}

export async function migrateV4ToV5(
  input: ArrayBufferLike | Uint8Array
): Promise<{ image: Uint8Array; receipt: MigrationReceiptV1 }> {
  // Use one exact copy for the parser, source digest and claims section.
  // Buffer.slice() would retain any framing bytes outside the input view.
  const bytes = new Uint8Array(asBytes(input));
  const pack = mountPackFromBuffer(bytes.buffer);
  // The receipt identifies the verified source artifact itself. Using the raw
  // bytes keeps this digest stable across runtimes and V4 parser versions.
  const sourceDigest = `sha256-${sha256Hex(bytes)}`;
  const objects: ObjectInput[] = [];
  const mappings: Array<{
    legacyBlockId: number;
    sourceObject: Digest;
    chunkObject: Digest;
  }> = [];
  for (let i = 0; i < pack.blocks.length; i++) {
    const text = pack.blocks[i] ?? '';
    const sourceMeta = {
      legacyBlockId: i,
      docId: pack.docIds?.[i] ?? null,
      namespace: pack.namespaces?.[i] ?? null,
    };
    const sourceBody = {
      kind: 'source' as const,
      bytes: getTextEncoder().encode(text),
      meta: sourceMeta,
    } as unknown as {
      kind: 'source';
      bytes: Uint8Array;
      meta: Record<string, unknown>;
    };
    const sourceObject = digestDomain(
      'object',
      canonicalCbor({
        kind: sourceBody.kind,
        bytes: sourceBody.bytes,
        meta: sourceBody.meta as unknown as CborValue,
      } as CborValue)
    );
    const chunkMeta = {
      ...sourceMeta,
      sourceObject,
      heading: pack.headings?.[i] ?? null,
      span: { start: 0, end: text.length },
    };
    const chunkBody = {
      kind: 'chunk' as const,
      bytes: getTextEncoder().encode(text),
      meta: chunkMeta,
    } as unknown as {
      kind: 'chunk';
      bytes: Uint8Array;
      meta: Record<string, unknown>;
    };
    const chunkObject = digestDomain(
      'object',
      canonicalCbor({
        kind: chunkBody.kind,
        bytes: chunkBody.bytes,
        meta: chunkBody.meta as unknown as CborValue,
      } as CborValue)
    );
    objects.push({
      kind: 'source',
      bytes: sourceBody.bytes,
      meta: sourceBody.meta,
      id: sourceObject,
    });
    objects.push({
      kind: 'chunk',
      bytes: chunkBody.bytes,
      meta: chunkBody.meta,
      id: chunkObject,
    });
    mappings.push({ legacyBlockId: i, sourceObject, chunkObject });
  }
  if (pack.claimGraph) {
    const section = isV4Artifact(bytes)
      ? inspectPackV4(bytes.buffer).sections.find(
          (entry) => entry.name === 'claims'
        )
      : undefined;
    const claimsBytes = section
      ? bytes.slice(section.offset, section.offset + section.length)
      : getTextEncoder().encode(JSON.stringify(pack.claimGraph));
    objects.push({
      kind: 'claims',
      bytes: claimsBytes,
      meta: { version: 1, encoding: 'json-v4' },
    });
  }
  if (pack.meta.agents) {
    const bytes = getTextEncoder().encode(JSON.stringify(pack.meta.agents));
    objects.push({
      kind: 'agents',
      bytes,
      meta: { version: 1, encoding: 'json-v4' },
    });
  }
  const migrationMetadata = { sourceDigest, sourceVersion: pack.meta.version };
  objects.push({
    kind: 'metadata',
    bytes: canonicalCbor(migrationMetadata as unknown as CborValue),
    meta: migrationMetadata,
  });
  const created = createKnowledgeImageV5({
    objects,
    actor: 'knolo-v4-migrator',
  });
  const receiptBody = {
    version: 1 as const,
    kind: 'v4-to-v5-migration' as const,
    sourceDigest,
    sourceVersion: pack.meta.version,
    stateRoot: created.stateRoot,
    objectMappings: mappings,
  };
  const receipt: MigrationReceiptV1 = {
    ...receiptBody,
    receiptDigest: digestDomain(
      'receipt',
      canonicalCbor(receiptBody as unknown as CborValue)
    ),
  };
  return { image: created.bytes, receipt };
}

function parseKnowledgeImage(
  bytes: Uint8Array
): Omit<KnowledgeImageV5, 'bytes'> {
  if (
    bytes.length <
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2
  )
    throw new Error('Invalid V5 image: truncated header.');
  if (getTextDecoder().decode(bytes.slice(0, 8)) !== KNOWLEDGE_IMAGE_V5_MAGIC)
    throw new Error('Invalid V5 image magic.');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    header.getUint16(8, true) !== KNOWLEDGE_IMAGE_V5_VERSION ||
    header.getUint16(12, true) !== KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE
  )
    throw new Error('Unsupported V5 image header.');
  const candidates = (['A', 'B'] as const)
    .map((slot, i) =>
      readSuperblock(
        bytes,
        KNOWLEDGE_IMAGE_V5_HEADER_SIZE + i * KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE,
        slot
      )
    )
    .filter((x): x is NonNullable<typeof x> => x !== undefined);
  if (!candidates.length) throw new Error('No valid V5 superblock.');
  const segments: KnowledgeImageSegment[] = [];
  let offset =
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2;
  const seen = new Set<number>();
  while (offset < bytes.length) {
    if (segments.length >= MAX_SEGMENTS)
      throw new Error('V5 image exceeds the segment limit.');
    if (bytes.length - offset < KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE)
      throw new Error('Invalid V5 segment header bounds.');
    const segment = readSegmentHeader(bytes, offset);
    if (
      ![OBJECT_SEGMENT, EVENT_SEGMENT, COMMIT_SEGMENT].includes(segment.kind) &&
      segment.kind < OPTIONAL_SEGMENT_MIN
    )
      throw new Error(`Unknown non-optional V5 segment: ${segment.kind}.`);
    if (segment.kind <= COMMIT_SEGMENT && segment.schema !== 1)
      throw new Error(
        `Unsupported required V5 segment schema: ${segment.kind}/${segment.schema}.`
      );
    if (seen.has(segment.kind) && segment.kind < OPTIONAL_SEGMENT_MIN)
      throw new Error(`Duplicate required V5 segment: ${segment.kind}.`);
    seen.add(segment.kind);
    segments.push(segment);
    offset += segment.length;
  }
  if (offset !== bytes.length) throw new Error('Invalid V5 segment alignment.');
  const commitSegment = segments.find(
    (segment) => segment.kind === COMMIT_SEGMENT
  );
  const objectSegment = segments.find(
    (segment) => segment.kind === OBJECT_SEGMENT
  );
  const eventSegment = segments.find(
    (segment) => segment.kind === EVENT_SEGMENT
  );
  if (!commitSegment || !objectSegment || !eventSegment)
    throw new Error('V5 image is missing a required segment.');
  const commitPayload = readLogicalSegmentPayload(bytes, commitSegment);
  const commit = decodeCommit(commitPayload);
  const commitDigest = digestDomain('commit', commitPayload);
  const state = digestDomain('state', digestBytes(commitDigest));
  candidates.sort((a, b) => Number(b.generation - a.generation));
  const active = candidates.find(
    (candidate) =>
      candidate.commitOffset === commitSegment.offset &&
      candidate.commitLength === commitSegment.length &&
      candidate.commitDigest === commitDigest &&
      candidate.stateRoot === state
  );
  if (!active) throw new Error('No V5 superblock points to a valid commit.');
  if (active.commitDigest !== commitDigest || active.stateRoot !== state)
    throw new Error('V5 commit/state root mismatch.');
  if (
    commit.objectSegmentDigest !== objectSegment.digest ||
    commit.eventSegmentDigest !== eventSegment.digest
  )
    throw new Error('V5 commit segment digest mismatch.');
  const objects = decodeObjects(
    readLogicalSegmentPayload(bytes, objectSegment)
  );
  const events = decodeEvents(readLogicalSegmentPayload(bytes, eventSegment));
  if (
    digestDomain(
      'object-root',
      canonicalCbor(objects.map((object) => object.id))
    ) !== commit.objectRoot
  )
    throw new Error('V5 object root mismatch.');
  if (
    digestDomain(
      'event-root',
      canonicalCbor(events.map((event) => event.id))
    ) !== commit.eventRoot
  )
    throw new Error('V5 event root mismatch.');
  return {
    stateRoot: state,
    commitDigest,
    commit,
    objects,
    events,
    segments,
    activeSuperblock: active.slot,
  };
}

function normalizeCborValue(
  value: unknown,
  seen: Set<object> = new Set()
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new Error('V5 CBOR numbers must be safe integers.');
    }
    return BigInt(value);
  }
  if (value instanceof Uint8Array) return value.slice();
  if (typeof value !== 'object') return value;
  if (seen.has(value)) {
    throw new Error('Circular reference in V5 CBOR value.');
  }
  if (Array.isArray(value)) {
    seen.add(value);
    try {
      return value.map((item) => normalizeCborValue(item, seen));
    } finally {
      seen.delete(value);
    }
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const key of keys) {
      Object.defineProperty(out, key, {
        value: normalizeCborValue((value as Record<string, unknown>)[key], seen),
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

function normalizeCborRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  return normalizeCborValue(record) as Record<string, unknown>;
}

function validateCreatedEvent(event: KnowledgeEventV1): void {
  asDigest(event.transactionId);
  asDigestArray(event.parents);
  asDigest(event.target);
  asDigest(event.payload);
  if (
    event.version !== 1 ||
    typeof event.actor !== 'string' ||
    event.actor.length === 0 ||
    typeof event.kind !== 'string' ||
    !Number.isSafeInteger(event.actorCounter) ||
    event.actorCounter < 1
  ) {
    throw new Error('V5 event identity mismatch.');
  }
}

function encodeSegment(
  kind: number,
  payload: Uint8Array,
  options: {
    flags?: number;
    logicalPayload?: Uint8Array;
    schema?: number;
    digest?: Digest;
  } = {}
): Uint8Array {
  const out = new Uint8Array(
    KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE + payload.length
  );
  const view = new DataView(out.buffer);
  out.set(getTextEncoder().encode(SEGMENT_MAGIC), 0);
  const flags = options.flags ?? 0;
  const logicalPayload = options.logicalPayload ?? payload;
  view.setUint8(4, kind);
  view.setUint8(5, options.schema ?? 1);
  view.setUint16(6, flags, true);
  view.setBigUint64(8, BigInt(payload.length), true);
  out.set(
    digestBytes(options.digest ?? digestDomain('segment', logicalPayload)),
    16
  );
  out.set(payload, KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE);
  return out;
}

function encodeSuperblock(
  generation: bigint,
  commitOffset: number,
  commitLength: number,
  commitDigest: Digest,
  state: Digest
): Uint8Array {
  const out = new Uint8Array(KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE);
  const view = new DataView(out.buffer);
  out.set(getTextEncoder().encode(SUPERBLOCK_MAGIC), 0);
  view.setBigUint64(8, generation, true);
  view.setBigUint64(16, BigInt(commitOffset), true);
  view.setBigUint64(24, BigInt(commitLength), true);
  out.set(digestBytes(commitDigest), 32);
  out.set(digestBytes(state), 64);
  out.set(digestBytes(digestDomain('superblock', out.slice(0, 96))), 96);
  return out;
}

function readSuperblock(
  bytes: Uint8Array,
  offset: number,
  slot: 'A' | 'B'
):
  | {
      slot: 'A' | 'B';
      generation: bigint;
      commitOffset: number;
      commitLength: number;
      commitDigest: Digest;
      stateRoot: Digest;
    }
  | undefined {
  const raw = bytes.slice(offset, offset + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE);
  if (
    raw.length !== KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE ||
    getTextDecoder().decode(raw.slice(0, 8)) !== SUPERBLOCK_MAGIC
  )
    return undefined;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const generation = view.getBigUint64(8, true);
  const commitOffset = Number(view.getBigUint64(16, true));
  const commitLength = Number(view.getBigUint64(24, true));
  if (
    !Number.isSafeInteger(commitOffset) ||
    !Number.isSafeInteger(commitLength) ||
    commitLength < KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE ||
    commitOffset + commitLength > bytes.length
  )
    return undefined;
  const commitDigest = bytesToDigest(raw.slice(32, 64));
  const stateRoot = bytesToDigest(raw.slice(64, 96));
  if (
    bytesToDigest(raw.slice(96, 128)) !==
    digestDomain('superblock', raw.slice(0, 96))
  )
    return undefined;
  return {
    slot,
    generation,
    commitOffset,
    commitLength,
    commitDigest,
    stateRoot,
  };
}

function readSegmentHeader(
  bytes: Uint8Array,
  offset: number
): KnowledgeImageSegment {
  const raw = bytes.slice(
    offset,
    offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE
  );
  if (getTextDecoder().decode(raw.slice(0, 4)) !== SEGMENT_MAGIC)
    throw new Error('Invalid V5 segment magic.');
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const kind = view.getUint8(4);
  const schema = view.getUint8(5);
  const flags = view.getUint16(6, true);
  const payloadLength = Number(view.getBigUint64(8, true));
  if (
    !Number.isSafeInteger(payloadLength) ||
    payloadLength > MAX_SEGMENT_SIZE ||
    offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE + payloadLength >
      bytes.length
  )
    throw new Error('Invalid V5 segment length.');
  const length = KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE + payloadLength;
  const payload = bytes.slice(
    offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
    offset + length
  );
  const digest = bytesToDigest(raw.slice(16, 48));
  if (flags === 0) {
    if (digest !== digestDomain('segment', payload))
      throw new Error(`V5 segment digest mismatch: ${kind}.`);
  } else {
    if (
      flags !== V5_SEGMENT_FLAG_VQF1 ||
      ![OBJECT_SEGMENT, EVENT_SEGMENT].includes(kind) ||
      schema !== 1
    ) {
      throw new Error(`Unsupported V5 segment encoding: ${kind}/${flags}.`);
    }
    const codecKind =
      kind === OBJECT_SEGMENT ? VQF_OBJECT_CODEC_KIND : VQF_EVENT_CODEC_KIND;
    const logicalPayload = decodeVqfEnvelope(payload, codecKind).logicalPayload;
    if (digest !== digestDomain('segment', logicalPayload))
      throw new Error(`V5 segment logical digest mismatch: ${kind}.`);
  }
  return { kind, schema, flags, offset, length, payloadLength, digest };
}

function readLogicalSegmentPayload(
  bytes: Uint8Array,
  segment: KnowledgeImageSegment
): Uint8Array {
  const payload = bytes.slice(
    segment.offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
    segment.offset + segment.length
  );
  if (segment.flags === 0) return payload;
  const codecKind =
    segment.kind === OBJECT_SEGMENT
      ? VQF_OBJECT_CODEC_KIND
      : VQF_EVENT_CODEC_KIND;
  return decodeVqfEnvelope(payload, codecKind).logicalPayload;
}

function decodeObjects(payload: Uint8Array): KnowledgeObjectV1[] {
  const value = decodeCbor(payload);
  if (!Array.isArray(value)) throw new Error('Invalid V5 object segment.');
  return value.map((entry) => {
    const object = asRecord(entry);
    const id = asString(object.id);
    const kind = asString(object.kind) as KnowledgeObjectV1['kind'];
    const bytes = asBytesValue(object.bytes);
    const meta = asRecord(object.meta);
    if (digestDomain('object', canonicalCbor({ kind, bytes, meta })) !== id)
      throw new Error('V5 object identity mismatch.');
    return { id, kind, bytes, meta };
  });
}

function decodeEvents(payload: Uint8Array): KnowledgeEventV1[] {
  const value = decodeCbor(payload);
  if (!Array.isArray(value)) throw new Error('Invalid V5 event segment.');
  return value.map((entry) => {
    const event = asRecord(entry);
    const id = asDigest(event.id);
    const normalized = {
      version: asNumber(event.version),
      transactionId: asDigest(event.transactionId),
      parents: asDigestArray(event.parents),
      actor: asString(event.actor),
      actorCounter: asNumber(event.actorCounter),
      kind: asString(event.kind),
      target: asDigest(event.target),
      payload: asDigest(event.payload),
      provenance: asRecord(event.provenance),
    };
    if (
      normalized.version !== 1 ||
      normalized.actor.length === 0 ||
      normalized.actorCounter < 1 ||
      digestDomain('event', canonicalCbor({ ...normalized })) !== id
    )
      throw new Error('V5 event identity mismatch.');
    return { ...normalized, version: 1, id };
  });
}

function decodeCommit(payload: Uint8Array): KnowledgeCommitV1 {
  const value = asRecord(decodeCbor(payload));
  const commit = {
    version: asNumber(value.version),
    parents: asDigestArray(value.parents),
    transactionRoot: asDigest(value.transactionRoot),
    objectRoot: asDigest(value.objectRoot),
    eventRoot: asDigest(value.eventRoot),
    views: asDigestRecord(value.views),
    schemaRoot: asDigest(value.schemaRoot),
    policyRoot: asDigest(value.policyRoot),
    runtimeContract: asDigest(value.runtimeContract),
    sequence: asNumber(value.sequence),
    actor: asString(value.actor),
    objectSegmentDigest: asDigest(value.objectSegmentDigest),
    eventSegmentDigest: asDigest(value.eventSegmentDigest),
  };
  if (
    commit.version !== 1 ||
    commit.sequence < 1 ||
    commit.actor.length === 0 ||
    new Set(commit.parents).size !== commit.parents.length
  )
    throw new Error('Malformed V5 commit.');
  return { ...commit, version: 1 };
}

function objectToCbor(object: KnowledgeObjectV1): CborValue {
  return {
    id: object.id,
    kind: object.kind,
    bytes: object.bytes,
    meta: object.meta as CborValue,
  };
}
function eventIdentityToCbor(event: KnowledgeEventV1): CborValue {
  return {
    version: event.version,
    transactionId: event.transactionId,
    parents: event.parents,
    actor: event.actor,
    actorCounter: event.actorCounter,
    kind: event.kind,
    target: event.target,
    payload: event.payload,
    provenance: event.provenance as CborValue,
  };
}
function eventToCbor(event: KnowledgeEventV1): CborValue {
  return {
    version: event.version,
    id: event.id,
    transactionId: event.transactionId,
    parents: event.parents,
    actor: event.actor,
    actorCounter: event.actorCounter,
    kind: event.kind,
    target: event.target,
    payload: event.payload,
    provenance: event.provenance as CborValue,
  };
}
export function knowledgeObjectIdV1(object: {
  kind: KnowledgeObjectV1['kind'];
  bytes: Uint8Array;
  meta: Record<string, unknown>;
}): Digest {
  return digestDomain(
    'object',
    canonicalCbor({
      kind: object.kind,
      bytes: object.bytes,
      meta: object.meta as CborValue,
    })
  );
}

export function knowledgeObjectRootV1(objectIds: readonly Digest[]): Digest {
  return digestDomain('object-root', canonicalCbor([...objectIds]));
}

export function knowledgeCommitStateV1(commit: KnowledgeCommitV1): {
  commitDigest: Digest;
  stateRoot: Digest;
} {
  const commitDigest = digestDomain(
    'commit',
    canonicalCbor(commitToCbor(commit))
  );
  return {
    commitDigest,
    stateRoot: digestDomain('state', digestBytes(commitDigest)),
  };
}

function commitToCbor(commit: KnowledgeCommitV1): CborValue {
  return {
    version: commit.version,
    parents: commit.parents,
    transactionRoot: commit.transactionRoot,
    objectRoot: commit.objectRoot,
    eventRoot: commit.eventRoot,
    views: commit.views,
    schemaRoot: commit.schemaRoot,
    policyRoot: commit.policyRoot,
    runtimeContract: commit.runtimeContract,
    sequence: commit.sequence,
    actor: commit.actor,
    objectSegmentDigest: commit.objectSegmentDigest,
    eventSegmentDigest: commit.eventSegmentDigest,
  };
}

function asRecord(value: CborValue): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  )
    throw new Error('Expected V5 CBOR map.');
  return value as Record<string, CborValue>;
}
function asString(value: CborValue | undefined): string {
  if (typeof value !== 'string') throw new Error('Expected V5 text value.');
  return value;
}
function asNumber(value: CborValue | undefined): number {
  if (typeof value !== 'number' && typeof value !== 'bigint')
    throw new Error('Expected V5 integer value.');
  const n = Number(value);
  if (!Number.isSafeInteger(n))
    throw new Error('V5 integer exceeds safe range.');
  return n;
}
function asBytesValue(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedUint8Array(value);
  if (!copied) throw new Error('Expected V5 byte string.');
  return copied;
}
function asStringArray(value: CborValue | undefined): string[] {
  if (!Array.isArray(value)) throw new Error('Expected V5 text array.');
  return value.map((item) => asString(item));
}
function asDigest(value: CborValue | undefined): Digest {
  const digest = asString(value);
  digestBytes(digest);
  return digest;
}
function asDigestArray(value: CborValue | undefined): Digest[] {
  if (!Array.isArray(value)) throw new Error('Expected V5 digest array.');
  return value.map((item) => asDigest(item));
}
function asDigestRecord(value: CborValue | undefined): Record<string, Digest> {
  const record = asRecord(value ?? null);
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => [key, asDigest(item)])
  );
}
function asBytes(input: ArrayBufferLike | Uint8Array): Uint8Array {
  const copiedU8 = copyNonDetachedUint8Array(input);
  if (copiedU8 !== null) return copiedU8;
  if (isRealArrayBuffer(input)) {
    if (isDetachedArrayBuffer(input)) {
      throw new Error('Expected non-detached V5 image bytes.');
    }
    const copy = new Uint8Array(
      Number(arrayBufferByteLengthGetter!.call(input))
    );
    copy.set(new Uint8Array(input));
    return copy;
  }
  if (isRealSharedArrayBuffer(input)) {
    const copy = new Uint8Array(
      Number(sharedArrayBufferByteLengthGetter!.call(input))
    );
    copy.set(new Uint8Array(input));
    return copy;
  }
  throw new Error('Expected V5 image bytes as Uint8Array or ArrayBuffer.');
}
function isV4Artifact(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    getTextDecoder().decode(bytes.slice(0, 8)) === 'KNLOV4\0\0'
  );
}
