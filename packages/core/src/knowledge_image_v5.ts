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
const CANONICAL_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const VALID_OBJECT_KINDS: ReadonlySet<string> = new Set([
  'source',
  'chunk',
  'claims',
  'agents',
  'metadata',
]);
const OBJECT_CBOR_KEYS = ['bytes', 'id', 'kind', 'meta'] as const;
const EVENT_CBOR_KEYS = [
  'actor',
  'actorCounter',
  'id',
  'kind',
  'parents',
  'payload',
  'provenance',
  'target',
  'transactionId',
  'version',
] as const;
const COMMIT_CBOR_KEYS = [
  'actor',
  'eventRoot',
  'eventSegmentDigest',
  'objectRoot',
  'objectSegmentDigest',
  'parents',
  'policyRoot',
  'runtimeContract',
  'schemaRoot',
  'sequence',
  'transactionRoot',
  'version',
  'views',
] as const;
const POLICY_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'version',
  'default',
  'rules',
]);
const POLICY_RULE_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'effect',
  'action',
  'principal',
  'kind',
]);
const TYPED_ARRAY_PROPS = [
  'length',
  'byteLength',
  'byteOffset',
  'buffer',
] as const;
const FN_TO_STRING = Function.prototype.toString;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get as ((this: unknown) => string | undefined) | undefined;
const TYPED_ARRAY_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'length'
)?.get as ((this: Uint8Array) => number) | undefined;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get as ((this: Uint8Array) => ArrayBufferLike) | undefined;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get as ((this: Uint8Array) => number) | undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get as ((this: Uint8Array) => number) | undefined;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: ArrayBuffer) => number) | undefined;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? (Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get as ((this: SharedArrayBuffer) => number) | undefined)
    : undefined;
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

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function ownProperty<T extends object, K extends keyof T>(
  target: T | null | undefined,
  key: K
): T[K] | undefined {
  if (!target || typeof target !== 'object') return undefined;
  return hasOwn(target, key as string) ? target[key] : undefined;
}

function readDenseArray<T>(value: unknown, errorMessage: string): T[] {
  if (!Array.isArray(value)) throw new Error(errorMessage);
  const out: T[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, String(i))) throw new Error(errorMessage);
    out.push(value[i] as T);
  }
  return out;
}

type NormalizedPolicyRule = {
  action: 'query' | 'read';
  effect: 'allow' | 'deny';
  kind?: string;
  principal?: string;
};

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    isByteContainer(value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Canonical policy root. An empty rule set preserves the V5 default-root form. */
export function knowledgePolicyRootV5(policy: KnowledgePolicyV1): Digest {
  if (!isPlainObject(policy)) throw new Error('Unsupported V5 policy.');
  for (const key of Object.getOwnPropertyNames(policy)) {
    if (!POLICY_ALLOWED_KEYS.has(key)) {
      throw new Error('Unsupported V5 policy.');
    }
  }
  const version = ownProperty(policy, 'version');
  const defaultEffect = ownProperty(policy, 'default');
  if (version !== 1 || (defaultEffect !== 'allow' && defaultEffect !== 'deny'))
    throw new Error('Unsupported V5 policy.');
  const rawRules = ownProperty(policy, 'rules');
  if (rawRules !== undefined && !Array.isArray(rawRules))
    throw new Error('Invalid V5 policy rules.');
  const normalizedRules: NormalizedPolicyRule[] = [];
  if (rawRules !== undefined) {
    for (let i = 0; i < rawRules.length; i += 1) {
      if (!hasOwn(rawRules, String(i)))
        throw new Error('Invalid V5 policy rule.');
      const rule = rawRules[i];
      if (!isPlainObject(rule)) throw new Error('Invalid V5 policy rule.');
      for (const key of Object.getOwnPropertyNames(rule)) {
        if (!POLICY_RULE_ALLOWED_KEYS.has(key)) {
          throw new Error('Invalid V5 policy rule.');
        }
      }
      const effect = ownProperty(rule, 'effect');
      const action = ownProperty(rule, 'action');
      if (
        (effect !== 'allow' && effect !== 'deny') ||
        (action !== 'query' && action !== 'read')
      )
        throw new Error('Invalid V5 policy rule.');
      const principal = ownProperty(rule, 'principal');
      if (
        principal !== undefined &&
        (!principal ||
          typeof principal !== 'string' ||
          hasLoneSurrogate(principal))
      )
        throw new Error('Invalid V5 policy principal.');
      const kind = ownProperty(rule, 'kind');
      if (
        kind !== undefined &&
        (!kind || typeof kind !== 'string' || hasLoneSurrogate(kind))
      )
        throw new Error('Invalid V5 policy kind.');
      const normalized: NormalizedPolicyRule = { action, effect };
      if (kind !== undefined) normalized.kind = kind.toLowerCase();
      if (principal !== undefined) normalized.principal = principal;
      normalizedRules.push(normalized);
    }
  }
  normalizedRules.sort(comparePolicyRules);
  const body =
    normalizedRules.length > 0
      ? { default: defaultEffect, rules: normalizedRules }
      : { default: defaultEffect };
  return digestDomain('policy', canonicalCbor(body as unknown as CborValue));
}

function comparePolicyRules(
  left: NormalizedPolicyRule,
  right: NormalizedPolicyRule
): number {
  const effectCmp = compareUtf8(left.effect, right.effect);
  if (effectCmp !== 0) return effectCmp;
  const actionCmp = compareUtf8(left.action, right.action);
  if (actionCmp !== 0) return actionCmp;
  const principalCmp = compareUtf8(left.principal ?? '', right.principal ?? '');
  if (principalCmp !== 0) return principalCmp;
  return compareUtf8(left.kind ?? '', right.kind ?? '');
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
  const bytes = trySnapshotBytes(input, KNOWLEDGE_IMAGE_V5_HEADER_SIZE);
  if (!bytes || bytes.length < KNOWLEDGE_IMAGE_V5_HEADER_SIZE) return false;
  return (
    getTextDecoder().decode(bytes.subarray(0, 8)) === KNOWLEDGE_IMAGE_V5_MAGIC
  );
}

export function createKnowledgeImageV5(
  options: CreateKnowledgeImageOptions
): KnowledgeImageV5 {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new Error('Invalid V5 image creation options.');
  const base = ownProperty(options, 'baseImage');
  const rawActor = ownProperty(options, 'actor');
  const actor = rawActor ?? (base ? 'knolo-transaction' : 'knolo-migration');
  const rawParents = ownProperty(options, 'parents');
  const rawAdditionalParents = ownProperty(options, 'additionalParents');
  const parents =
    rawParents !== undefined
      ? readDenseArray<Digest>(rawParents, 'Invalid V5 parents list.')
      : base
        ? [
            base.commitDigest,
            ...(rawAdditionalParents !== undefined
              ? readDenseArray<Digest>(
                  rawAdditionalParents,
                  'Invalid V5 parents list.'
                )
              : []),
          ]
        : [];
  const rawObjects = ownProperty(options, 'objects');
  if (!Array.isArray(rawObjects))
    throw new Error('Invalid V5 image objects list.');
  const newObjects: KnowledgeObjectV1[] = [];
  for (let i = 0; i < rawObjects.length; i += 1) {
    if (!hasOwn(rawObjects, String(i)))
      throw new Error('Invalid V5 object entry.');
    const input = rawObjects[i];
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new Error('Invalid V5 object entry.');
    const kind = ownProperty(input, 'kind');
    if (typeof kind !== 'string' || !VALID_OBJECT_KINDS.has(kind))
      throw new Error(`Invalid V5 object kind: ${String(kind)}.`);
    const bytes = asBytes(ownProperty(input, 'bytes') as Uint8Array);
    const meta = ownProperty(input, 'meta');
    if (!meta || typeof meta !== 'object' || Array.isArray(meta))
      throw new Error('Expected V5 CBOR map.');
    const body = {
      kind,
      bytes,
      meta: meta as unknown as CborValue,
    } as CborValue;
    const expectedId = digestDomain('object', canonicalCbor(body));
    const suppliedId = ownProperty(input, 'id');
    const id = suppliedId ?? expectedId;
    if (id !== expectedId)
      throw new Error('Object id does not match canonical payload.');
    newObjects.push({
      id,
      kind: kind as KnowledgeObjectV1['kind'],
      bytes,
      meta,
    });
  }
  const objectById = new Map<string, KnowledgeObjectV1>();
  for (const object of base?.objects ?? [])
    objectById.set(object.id, {
      ...object,
      bytes: asBytes(object.bytes),
    });
  for (const object of newObjects) {
    if (!objectById.has(object.id)) objectById.set(object.id, object);
  }
  const objects = [...objectById.values()].sort((a, b) =>
    compareUtf8(a.id, b.id)
  );

  const objectPayload = canonicalCbor(
    objects.map((object) => objectToCbor(object))
  );
  const objectSegmentDigest = digestDomain('segment', objectPayload);
  const objectIds = objects.map((object) => object.id);
  const transactionObjects = [...newObjects].sort((a, b) =>
    compareUtf8(a.id, b.id)
  );
  const transactionObjectIds = base
    ? transactionObjects.map((object) => object.id)
    : objectIds;
  const seed = canonicalCbor({ actor, objects: transactionObjectIds, parents });
  const transactionId = digestDomain('transaction', seed);
  const rawEvents = ownProperty(options, 'events');
  const suppliedEvents =
    rawEvents !== undefined
      ? readDenseArray<Omit<KnowledgeEventV1, 'id' | 'transactionId'>>(
          rawEvents,
          'Invalid V5 events list.'
        )
      : transactionObjects.map((object, i) => ({
          version: 1 as const,
          parents:
            i === 0 ? (base ? [base.commitDigest] : []) : [transactionId],
          actor,
          actorCounter: i + 1,
          kind: object.kind === 'chunk' ? 'document.put' : `${object.kind}.put`,
          target: object.id,
          payload: object.id,
          provenance: { objectId: object.id },
        }));
  const newEvents = suppliedEvents.map((event) => {
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new Error('Invalid V5 event entry.');
    }
    const version = ownProperty(event, 'version');
    const eventParents = readDenseArray<Digest>(
      ownProperty(event, 'parents'),
      'Invalid V5 event parents list.'
    );
    const eventActor = ownProperty(event, 'actor');
    const actorCounter = ownProperty(event, 'actorCounter');
    const kind = ownProperty(event, 'kind');
    const target = ownProperty(event, 'target');
    const payload = ownProperty(event, 'payload');
    const provenance = ownProperty(event, 'provenance');
    if (
      !provenance ||
      typeof provenance !== 'object' ||
      Array.isArray(provenance) ||
      isByteContainer(provenance)
    ) {
      throw new Error('Expected V5 CBOR map.');
    }
    const body = {
      version: version as 1,
      parents: eventParents,
      actor: eventActor as string,
      actorCounter: actorCounter as number,
      kind: kind as string,
      target: target as Digest,
      payload: payload as Digest,
      transactionId,
      provenance: provenance as Record<string, unknown>,
    };
    return {
      ...body,
      id: digestDomain('event', canonicalCbor(body as unknown as CborValue)),
    } satisfies KnowledgeEventV1;
  });
  const rawPreservedEvents = ownProperty(options, 'preservedEvents');
  const rawPreservedList =
    rawPreservedEvents !== undefined
      ? readDenseArray<KnowledgeEventV1>(
          rawPreservedEvents,
          'Invalid V5 preserved events list.'
        )
      : [];
  const preservedEvents: KnowledgeEventV1[] = rawPreservedList.map((event) => {
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new Error('Invalid V5 preserved event entry.');
    }
    const id = ownProperty(event, 'id');
    const version = ownProperty(event, 'version');
    const eventTransactionId = ownProperty(event, 'transactionId');
    const eventParents = readDenseArray<Digest>(
      ownProperty(event, 'parents'),
      'Invalid V5 event parents list.'
    );
    const eventActor = ownProperty(event, 'actor');
    const actorCounter = ownProperty(event, 'actorCounter');
    const kind = ownProperty(event, 'kind');
    const target = ownProperty(event, 'target');
    const payload = ownProperty(event, 'payload');
    const provenance = ownProperty(event, 'provenance');
    if (
      !provenance ||
      typeof provenance !== 'object' ||
      Array.isArray(provenance) ||
      isByteContainer(provenance)
    ) {
      throw new Error('Expected V5 CBOR map.');
    }
    const normalized: KnowledgeEventV1 = {
      version: version as 1,
      id: id as Digest,
      transactionId: eventTransactionId as Digest,
      parents: eventParents,
      actor: eventActor as string,
      actorCounter: actorCounter as number,
      kind: kind as string,
      target: target as Digest,
      payload: payload as Digest,
      provenance: provenance as Record<string, unknown>,
    };
    if (
      normalized.id !==
      digestDomain('event', canonicalCbor(eventIdentityToCbor(normalized)))
    ) {
      throw new Error('Preserved V5 event identity mismatch.');
    }
    return normalized;
  });
  const eventById = new Map<string, KnowledgeEventV1>();
  for (const event of base?.events ?? []) eventById.set(event.id, event);
  for (const event of preservedEvents) eventById.set(event.id, event);
  for (const event of newEvents) eventById.set(event.id, event);
  const events = [...eventById.values()].sort((a, b) =>
    compareUtf8(a.id, b.id)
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
  const commitOverrides = ownProperty(options, 'commitOverrides');
  const overrideViews = ownProperty(commitOverrides, 'views');
  const overrideSchemaRoot = ownProperty(commitOverrides, 'schemaRoot');
  const overridePolicyRoot = ownProperty(commitOverrides, 'policyRoot');
  const overrideRuntimeContract = ownProperty(
    commitOverrides,
    'runtimeContract'
  );
  const rawViews = ownProperty(options, 'views');
  const rawPolicy = ownProperty(options, 'policy');
  const rawSequence = ownProperty(options, 'sequence');
  const views = overrideViews ??
    rawViews ?? {
      lexical: digestDomain(
        'view',
        canonicalCbor({ kind: 'lexical', objectIds })
      ),
    };
  const commit: KnowledgeCommitV1 = {
    version: 1,
    parents,
    transactionRoot,
    objectRoot,
    eventRoot,
    views,
    schemaRoot:
      overrideSchemaRoot ??
      digestDomain('schema', canonicalCbor({ version: 1 })),
    policyRoot:
      overridePolicyRoot ??
      base?.commit.policyRoot ??
      (rawPolicy !== undefined
        ? knowledgePolicyRootV5(rawPolicy)
        : digestDomain('policy', canonicalCbor({ default: 'deny' }))),
    runtimeContract:
      overrideRuntimeContract ??
      digestDomain('runtime', canonicalCbor({ format: 5, codec: 'cbor-v1' })),
    sequence: rawSequence ?? (base ? base.commit.sequence + 1 : 1),
    actor,
    objectSegmentDigest,
    eventSegmentDigest,
  };
  const commitPayload = canonicalCbor(commitToCbor(commit));
  const commitDigest = digestDomain('commit', commitPayload);
  const stateRoot = digestDomain('state', digestBytes(commitDigest));
  const objectSegment = encodeSegment(OBJECT_SEGMENT, objectPayload);
  const eventSegment = encodeSegment(EVENT_SEGMENT, eventPayload);
  const commitSegment = encodeSegment(COMMIT_SEGMENT, commitPayload);
  const dataStart =
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2;
  const commitOffset = dataStart + objectSegment.length + eventSegment.length;
  const bytes = new Uint8Array(
    dataStart +
      objectSegment.length +
      eventSegment.length +
      commitSegment.length
  );
  bytes.set(getTextEncoder().encode(KNOWLEDGE_IMAGE_V5_MAGIC), 0);
  const header = new DataView(bytes.buffer);
  header.setUint16(8, KNOWLEDGE_IMAGE_V5_VERSION, true);
  header.setUint16(10, 0, true);
  header.setUint16(12, KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE, true);
  header.setUint16(14, 0, true);
  bytes.set(objectSegment, dataStart);
  bytes.set(eventSegment, dataStart + objectSegment.length);
  bytes.set(commitSegment, commitOffset);
  const superblock = encodeSuperblock(
    1n,
    commitOffset,
    commitSegment.length,
    commitDigest,
    stateRoot
  );
  bytes.set(superblock, KNOWLEDGE_IMAGE_V5_HEADER_SIZE);
  return mountKnowledgeImageV5(bytes);
}

export function mountKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const bytes = asBytes(input);
  const parsed = parseKnowledgeImage(bytes);
  return { bytes, ...parsed };
}

export function openKnowledgeImageV5(
  input: ArrayBufferLike | Uint8Array
): KnowledgeImageReaderV5 {
  const ownedBytes = asBytes(input);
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
  if (value instanceof Uint8Array) return value.slice();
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
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Invalid VQF compression options.');
  }
  const mode = ownProperty(options, 'mode');
  if (
    mode !== undefined &&
    mode !== 'fast' &&
    mode !== 'balanced' &&
    mode !== 'max'
  ) {
    throw new RangeError('Unsupported VQF compression profile.');
  }
  const original = asBytes(input);
  const parsed = parseKnowledgeImage(original);
  const compressObjects = ownProperty(options, 'objects') !== false;
  const compressEvents = ownProperty(options, 'events') !== false;
  const attachIndex = ownProperty(options, 'index') === true;
  const dataStart =
    KNOWLEDGE_IMAGE_V5_HEADER_SIZE + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE * 2;
  const originalCommit = parsed.segments.find(
    (segment) => segment.kind === COMMIT_SEGMENT
  );
  let encodedCommitSegment: Uint8Array | undefined;
  if (!originalCommit) throw new Error('V5 image is missing a commit segment.');
  let replacementQueryIndex: Uint8Array | undefined;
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
    const index = createKnowledgeQueryIndexV5({
      ...parsed,
      bytes: original,
    });
    const logical = serializeKnowledgeQueryIndexV1(index);
    const envelope = encodeVqfEnvelope(VQF_QUERY_INDEX_CODEC_KIND, logical);
    if (envelope.bytes.length < logical.length) {
      replacementQueryIndex = encodeSegment(
        V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
        envelope.bytes
      );
    }
  }
  const encodedSegments = parsed.segments
    .filter(
      (segment) =>
        replacementQueryIndex === undefined ||
        segment.kind !== V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
    )
    .map((segment) => {
      if (segment.kind >= OPTIONAL_SEGMENT_MIN) {
        return original.slice(segment.offset, segment.offset + segment.length);
      }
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
          sourceSpans: mode !== 'fast',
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
      const encoded = encodeSegment(segment.kind, logicalPayload);
      if (segment.kind === COMMIT_SEGMENT) encodedCommitSegment = encoded;
      return encoded;
    });
  if (replacementQueryIndex !== undefined) {
    encodedSegments.push(replacementQueryIndex);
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
    const slot = i === 0 ? 'A' : 'B';
    const superblockOffset =
      KNOWLEDGE_IMAGE_V5_HEADER_SIZE + i * KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE;
    const candidate = readSuperblock(original, superblockOffset, slot);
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
    } else {
      const postCandidate = readSuperblock(output, superblockOffset, slot);
      if (
        postCandidate &&
        postCandidate.commitOffset === commitOffset &&
        postCandidate.commitLength === commitSegment.length &&
        postCandidate.commitDigest === parsed.commitDigest &&
        postCandidate.stateRoot === parsed.stateRoot
      ) {
        // Never promote a previously-invalid or OOB superblock slot as a side
        // effect of segment relocation or size expansion (KIP-0027).
        output.fill(
          0,
          superblockOffset,
          superblockOffset + KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE
        );
      }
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
  if (
    typeof input === 'object' &&
    input !== null &&
    !Array.isArray(input) &&
    !isByteContainer(input) &&
    hasOwn(input, 'stateRoot')
  ) {
    return assertCanonicalDigest((input as KnowledgeImageV5).stateRoot);
  }
  return inspectKnowledgeImageV5(input as ArrayBufferLike | Uint8Array)
    .stateRoot;
}

export async function migrateV4ToV5(
  input: ArrayBufferLike | Uint8Array
): Promise<{ image: Uint8Array; receipt: MigrationReceiptV1 }> {
  const bytes = asBytes(input);
  const pack = mountPackFromBuffer(bytes.slice().buffer);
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
  const claimGraph = ownProperty(pack, 'claimGraph');
  if (claimGraph) {
    const section = isV4Artifact(bytes)
      ? inspectPackV4(bytes.slice().buffer).sections.find(
          (entry) => entry.name === 'claims'
        )
      : undefined;
    const claimsBytes = section
      ? bytes.slice(section.offset, section.offset + section.length)
      : getTextEncoder().encode(JSON.stringify(claimGraph));
    objects.push({
      kind: 'claims',
      bytes: claimsBytes,
      meta: { version: 1, encoding: 'json-v4' },
    });
  }
  const agents = ownProperty(pack.meta, 'agents');
  if (agents) {
    const bytes = getTextEncoder().encode(JSON.stringify(agents));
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
    header.getUint16(10, true) !== 0 ||
    header.getUint16(12, true) !== KNOWLEDGE_IMAGE_V5_SUPERBLOCK_SIZE ||
    header.getUint16(14, true) !== 0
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
  candidates.sort((a, b) =>
    a.generation === b.generation ? 0 : b.generation > a.generation ? 1 : -1
  );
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

function encodeSegment(
  kind: number,
  payload: Uint8Array,
  options: { flags?: number; logicalPayload?: Uint8Array } = {}
): Uint8Array {
  const out = new Uint8Array(
    KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE + payload.length
  );
  const view = new DataView(out.buffer);
  out.set(getTextEncoder().encode(SEGMENT_MAGIC), 0);
  const flags = options.flags ?? 0;
  const logicalPayload = options.logicalPayload ?? payload;
  view.setUint8(4, kind);
  view.setUint8(5, 1);
  view.setUint16(6, flags, true);
  view.setBigUint64(8, BigInt(payload.length), true);
  out.set(digestBytes(digestDomain('segment', logicalPayload)), 16);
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

function assertExactKeys(
  record: Record<string, CborValue>,
  expectedKeys: readonly string[],
  errorMessage: string
): void {
  const keys = Object.keys(record);
  if (keys.length !== expectedKeys.length) throw new Error(errorMessage);
  for (const key of expectedKeys) {
    if (!hasOwn(record, key)) throw new Error(errorMessage);
  }
}

function assertCanonicalDigest(value: unknown): Digest {
  if (typeof value !== 'string' || !CANONICAL_DIGEST_RE.test(value)) {
    throw new Error(`Invalid V5 digest: ${String(value)}`);
  }
  return value;
}

function decodeObjects(payload: Uint8Array): KnowledgeObjectV1[] {
  const value = decodeCbor(payload);
  if (!Array.isArray(value)) throw new Error('Invalid V5 object segment.');
  let previousId: string | undefined;
  return value.map((entry) => {
    const object = asRecord(entry);
    assertExactKeys(object, OBJECT_CBOR_KEYS, 'Malformed V5 object fields.');
    const id = asDigest(object.id);
    if (previousId !== undefined && compareUtf8(previousId, id) >= 0) {
      throw new Error(
        'V5 object segment must be strictly sorted by unique object ID.'
      );
    }
    previousId = id;
    const rawKind = asString(object.kind);
    if (!VALID_OBJECT_KINDS.has(rawKind)) {
      throw new Error(`Invalid V5 object kind: ${rawKind}.`);
    }
    const kind = rawKind as KnowledgeObjectV1['kind'];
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
  let previousId: string | undefined;
  return value.map((entry) => {
    const event = asRecord(entry);
    assertExactKeys(event, EVENT_CBOR_KEYS, 'Malformed V5 event fields.');
    const id = asDigest(event.id);
    if (previousId !== undefined && compareUtf8(previousId, id) >= 0) {
      throw new Error(
        'V5 event segment must be strictly sorted by unique event ID.'
      );
    }
    previousId = id;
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
      normalized.kind.length === 0 ||
      new Set(normalized.parents).size !== normalized.parents.length ||
      digestDomain('event', canonicalCbor({ ...normalized })) !== id
    )
      throw new Error('V5 event identity mismatch.');
    return { ...normalized, version: 1, id };
  });
}

function decodeCommit(payload: Uint8Array): KnowledgeCommitV1 {
  const value = asRecord(decodeCbor(payload));
  assertExactKeys(value, COMMIT_CBOR_KEYS, 'Malformed V5 commit fields.');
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
    value instanceof Uint8Array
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
  if (
    !Number.isSafeInteger(n) ||
    (typeof value === 'bigint' && BigInt(n) !== value)
  )
    throw new Error('V5 integer exceeds safe range.');
  return n;
}
function asBytesValue(value: CborValue | undefined): Uint8Array {
  if (!(value instanceof Uint8Array))
    throw new Error('Expected V5 byte string.');
  return value;
}
function asStringArray(value: CborValue | undefined): string[] {
  if (!Array.isArray(value)) throw new Error('Expected V5 text array.');
  return value.map((item) => asString(item));
}
function asDigest(value: CborValue | undefined): Digest {
  const digest = assertCanonicalDigest(asString(value));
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
function isGenuineUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      return TYPED_ARRAY_TO_STRING_TAG.call(value) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  return value instanceof Uint8Array;
}
function readGenuineArrayBufferLength(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      return ARRAY_BUFFER_BYTE_LENGTH.call(value as ArrayBuffer);
    } catch {
      return undefined;
    }
  }
  return value instanceof ArrayBuffer ? value.byteLength : undefined;
}
function readGenuineSharedArrayBufferLength(
  value: unknown
): number | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      return SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value as SharedArrayBuffer);
    } catch {
      return undefined;
    }
  }
  return typeof SharedArrayBuffer === 'function' &&
    value instanceof SharedArrayBuffer
    ? value.byteLength
    : undefined;
}
function isByteContainer(
  value: unknown
): value is ArrayBufferLike | Uint8Array {
  return (
    ArrayBuffer.isView(value) ||
    isGenuineUint8Array(value) ||
    readGenuineArrayBufferLength(value) !== undefined ||
    readGenuineSharedArrayBufferLength(value) !== undefined
  );
}
function isNativeGetterFor(fn: unknown, propName: string): fn is () => unknown {
  if (typeof fn !== 'function') return false;
  try {
    const source = FN_TO_STRING.call(fn);
    return new RegExp(
      `^function\\s+(?:get\\s+)?${propName}\\s*\\(\\s*\\)\\s*\\{\\s*\\[native code\\]\\s*\\}$`
    ).test(source);
  } catch {
    return false;
  }
}
function isNativeToStringTagGetter(
  fn: unknown
): fn is (this: unknown) => string | undefined {
  if (typeof fn !== 'function') return false;
  try {
    const source = FN_TO_STRING.call(fn);
    return /^function\s+(?:get\s+)?\[Symbol\.toStringTag\]\s*\(\s*\)\s*\{\s*\[native code\]\s*\}$/.test(
      source
    );
  } catch {
    return false;
  }
}
function hasGenuineTypedArrayPrototype(value: Uint8Array): boolean {
  const owners: Record<(typeof TYPED_ARRAY_PROPS)[number], object | undefined> =
    {
      length: undefined,
      byteLength: undefined,
      byteOffset: undefined,
      buffer: undefined,
    };
  let cur: object | null = value;
  let depth = 0;
  while (cur !== null) {
    if (depth > 64) return false;
    depth += 1;
    for (const prop of TYPED_ARRAY_PROPS) {
      if (hasOwn(cur, prop)) {
        if (cur === value || owners[prop] !== undefined) return false;
        owners[prop] = cur;
      }
    }
    cur = Object.getPrototypeOf(cur);
  }
  const owner = owners.length;
  if (
    !owner ||
    owners.byteLength !== owner ||
    owners.byteOffset !== owner ||
    owners.buffer !== owner
  ) {
    return false;
  }
  if (owner === TYPED_ARRAY_PROTO) {
    const lenDesc = Object.getOwnPropertyDescriptor(owner, 'length');
    const byteLenDesc = Object.getOwnPropertyDescriptor(owner, 'byteLength');
    const byteOffDesc = Object.getOwnPropertyDescriptor(owner, 'byteOffset');
    const bufDesc = Object.getOwnPropertyDescriptor(owner, 'buffer');
    return Boolean(
      lenDesc &&
      lenDesc.set === undefined &&
      lenDesc.get === TYPED_ARRAY_LENGTH &&
      byteLenDesc &&
      byteLenDesc.set === undefined &&
      byteLenDesc.get === TYPED_ARRAY_BYTE_LENGTH &&
      byteOffDesc &&
      byteOffDesc.set === undefined &&
      byteOffDesc.get === TYPED_ARRAY_BYTE_OFFSET &&
      bufDesc &&
      bufDesc.set === undefined &&
      bufDesc.get === TYPED_ARRAY_BUFFER
    );
  }
  for (const prop of TYPED_ARRAY_PROPS) {
    const desc = Object.getOwnPropertyDescriptor(owner, prop);
    if (!desc || desc.set !== undefined || !isNativeGetterFor(desc.get, prop)) {
      return false;
    }
  }
  const tagDesc = Object.getOwnPropertyDescriptor(owner, Symbol.toStringTag);
  if (
    !tagDesc ||
    tagDesc.set !== undefined ||
    !isNativeToStringTagGetter(tagDesc.get)
  ) {
    return false;
  }
  return (
    tagDesc.get.call(value) === 'Uint8Array' &&
    tagDesc.get.call(Object.create(null)) === undefined
  );
}
function hasGenuineBufferByteLengthPrototype(
  value: ArrayBuffer | SharedArrayBuffer,
  expectedProto: object | undefined,
  expectedGetter: ((this: never) => number) | undefined,
  expectedLength: number
): boolean {
  let owner: object | undefined;
  let cur: object | null = value;
  let depth = 0;
  while (cur !== null) {
    if (depth > 64) return false;
    depth += 1;
    if (hasOwn(cur, 'byteLength')) {
      if (cur === value || owner !== undefined) return false;
      owner = cur;
    }
    cur = Object.getPrototypeOf(cur);
  }
  if (!owner) return false;
  const desc = Object.getOwnPropertyDescriptor(owner, 'byteLength');
  if (!desc || desc.set !== undefined) return false;
  if (owner === expectedProto) {
    return desc.get === expectedGetter;
  }
  return (
    isNativeGetterFor(desc.get, 'byteLength') &&
    (desc.get as (this: object) => number).call(value) === expectedLength
  );
}
function trySnapshotBytes(
  input: unknown,
  maxBytes?: number
): Uint8Array | undefined {
  try {
    if (isGenuineUint8Array(input)) {
      if (!hasGenuineTypedArrayPrototype(input)) {
        return undefined;
      }
      const buffer = TYPED_ARRAY_BUFFER
        ? TYPED_ARRAY_BUFFER.call(input)
        : input.buffer;
      const byteOffset = TYPED_ARRAY_BYTE_OFFSET
        ? TYPED_ARRAY_BYTE_OFFSET.call(input)
        : input.byteOffset;
      const byteLength = TYPED_ARRAY_BYTE_LENGTH
        ? TYPED_ARRAY_BYTE_LENGTH.call(input)
        : input.byteLength;
      if (
        input.length !== byteLength ||
        input.byteLength !== byteLength ||
        input.byteOffset !== byteOffset ||
        input.buffer !== buffer
      ) {
        return undefined;
      }
      const length =
        maxBytes === undefined ? byteLength : Math.min(byteLength, maxBytes);
      const out = new Uint8Array(length);
      out.set(new Uint8Array(buffer, byteOffset, length));
      return out;
    }
    const abLength = readGenuineArrayBufferLength(input);
    if (abLength !== undefined) {
      const ab = input as ArrayBuffer;
      if (
        !hasGenuineBufferByteLengthPrototype(
          ab,
          ArrayBuffer.prototype,
          ARRAY_BUFFER_BYTE_LENGTH,
          abLength
        ) ||
        ab.byteLength !== abLength
      ) {
        return undefined;
      }
      const length =
        maxBytes === undefined ? abLength : Math.min(abLength, maxBytes);
      const out = new Uint8Array(length);
      out.set(new Uint8Array(ab, 0, length));
      return out;
    }
    const sabLength = readGenuineSharedArrayBufferLength(input);
    if (sabLength !== undefined) {
      const sab = input as SharedArrayBuffer;
      if (
        !hasGenuineBufferByteLengthPrototype(
          sab,
          typeof SharedArrayBuffer === 'function'
            ? SharedArrayBuffer.prototype
            : undefined,
          SHARED_ARRAY_BUFFER_BYTE_LENGTH,
          sabLength
        ) ||
        sab.byteLength !== sabLength
      ) {
        return undefined;
      }
      const length =
        maxBytes === undefined ? sabLength : Math.min(sabLength, maxBytes);
      const out = new Uint8Array(length);
      out.set(new Uint8Array(sab, 0, length));
      return out;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
function asBytes(input: ArrayBufferLike | Uint8Array): Uint8Array {
  const snapshot = trySnapshotBytes(input);
  if (!snapshot) throw new TypeError('Expected V5 image bytes.');
  return snapshot;
}
function isV4Artifact(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    getTextDecoder().decode(bytes.slice(0, 8)) === 'KNLOV4\0\0'
  );
}
