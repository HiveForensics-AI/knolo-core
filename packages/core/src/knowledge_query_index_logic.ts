import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './cbor.js';
import type { KnowledgeImageV5 } from './knowledge_image_v5.js';
import {
  KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
  V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
} from './knowledge_image_format.js';
import {
  decodeVqfEnvelope,
  encodeVqfEnvelope,
  isVqfEnvelope,
  VQF_QUERY_INDEX_CODEC_KIND,
} from './compression/vqf1/envelope.js';
import type { KnowledgeQueryPlanV1 } from './knowledge_query_v5.js';

export type KnowledgeQueryIndexV1 = {
  version: 1;
  stateRoot: Digest;
  objectIds: Digest[];
  kindPostings: Record<string, Digest[]>;
  fieldPostings: Record<string, Digest[]>;
  indexRoot: Digest;
};

export function createKnowledgeQueryIndexV5(
  image: KnowledgeImageV5
): KnowledgeQueryIndexV1 {
  const objectIds = image.objects.map((object) => object.id).sort(compareUtf8);
  const kindPostings = Object.create(null) as Record<string, Digest[]>;
  const fieldPostings = Object.create(null) as Record<string, Digest[]>;
  for (const object of image.objects) {
    addPosting(kindPostings, object.kind, object.id);
    addFieldPosting(fieldPostings, 'id', object.id, object.id);
    addFieldPosting(fieldPostings, 'kind', object.kind, object.id);
    for (const [key, value] of Object.entries(object.meta)) {
      if (isScalar(value))
        addFieldPosting(
          fieldPostings,
          `meta.${key.toLowerCase()}`,
          value,
          object.id
        );
    }
  }
  normalizePostings(kindPostings);
  normalizePostings(fieldPostings);
  const body = {
    fieldPostings,
    kindPostings,
    objectIds,
    stateRoot: image.stateRoot,
    version: 1 as const,
  };
  return {
    ...body,
    indexRoot: digestDomain(
      'query-index',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
}

export function verifyKnowledgeQueryIndexV5(
  image: KnowledgeImageV5,
  index: KnowledgeQueryIndexV1
): void {
  if (
    !index ||
    index.version !== 1 ||
    index.stateRoot !== image.stateRoot ||
    !Array.isArray(index.objectIds) ||
    !isDigest(index.indexRoot)
  )
    throw new Error('Malformed V5 query index.');
  validateSortedIds(index.objectIds, 'V5 query index object IDs');
  validatePostings(
    index.kindPostings,
    index.objectIds,
    'V5 query index kind postings'
  );
  validatePostings(
    index.fieldPostings,
    index.objectIds,
    'V5 query index field postings'
  );
  const body = {
    fieldPostings: index.fieldPostings,
    kindPostings: index.kindPostings,
    objectIds: index.objectIds,
    stateRoot: index.stateRoot,
    version: 1 as const,
  };
  if (
    digestDomain('query-index', canonicalCbor(body as unknown as CborValue)) !==
    index.indexRoot
  )
    throw new Error('V5 query index root mismatch.');
  const expected = createKnowledgeQueryIndexV5(image);
  if (expected.indexRoot !== index.indexRoot)
    throw new Error('V5 query index contents do not match the image.');
}

export function serializeKnowledgeQueryIndexV1(
  index: KnowledgeQueryIndexV1
): Uint8Array {
  if (
    !index ||
    index.version !== 1 ||
    !Array.isArray(index.objectIds) ||
    !isDigest(index.stateRoot) ||
    !isDigest(index.indexRoot)
  )
    throw new Error('Malformed V5 query index.');
  validateSortedIds(index.objectIds, 'V5 query index object IDs');
  validatePostings(
    index.kindPostings,
    index.objectIds,
    'V5 query index kind postings'
  );
  validatePostings(
    index.fieldPostings,
    index.objectIds,
    'V5 query index field postings'
  );
  const body = {
    fieldPostings: index.fieldPostings,
    indexRoot: index.indexRoot,
    kindPostings: index.kindPostings,
    objectIds: index.objectIds,
    stateRoot: index.stateRoot,
    version: index.version,
  };
  return canonicalCbor(body as unknown as CborValue);
}

export function serializeCompressedKnowledgeQueryIndexV1(
  index: KnowledgeQueryIndexV1
): Uint8Array {
  const logical = serializeKnowledgeQueryIndexV1(index);
  const envelope = encodeVqfEnvelope(VQF_QUERY_INDEX_CODEC_KIND, logical);
  return envelope.bytes.length < logical.length
    ? envelope.bytes
    : logical.slice();
}

export function queryIndexFromKnowledgeImageV5(
  image: KnowledgeImageV5
): KnowledgeQueryIndexV1 | undefined {
  const segment = image.segments.find(
    (entry) => entry.kind === V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
  );
  if (!segment) return undefined;
  const payload = image.bytes.slice(
    segment.offset + KNOWLEDGE_IMAGE_V5_SEGMENT_HEADER_SIZE,
    segment.offset + segment.length
  );
  const index = deserializeKnowledgeQueryIndexV1(payload);
  verifyKnowledgeQueryIndexV5(image, index);
  return index;
}

export function deserializeKnowledgeQueryIndexV1(
  bytes: Uint8Array
): KnowledgeQueryIndexV1 {
  const payload = isVqfEnvelope(bytes)
    ? decodeVqfEnvelope(bytes, VQF_QUERY_INDEX_CODEC_KIND).logicalPayload
    : bytes;
  const value = asRecord(decodeCanonicalCbor(payload));
  const index: KnowledgeQueryIndexV1 = {
    version: asNumber(value.version) as 1,
    stateRoot: asDigest(value.stateRoot),
    objectIds: asIds(value.objectIds),
    kindPostings: asPostings(value.kindPostings),
    fieldPostings: asPostings(value.fieldPostings),
    indexRoot: asDigest(value.indexRoot),
  };
  if (index.version !== 1)
    throw new Error('Unsupported V5 query index version.');
  validateSortedIds(index.objectIds, 'V5 query index object IDs');
  validatePostings(
    index.kindPostings,
    index.objectIds,
    'V5 query index kind postings'
  );
  validatePostings(
    index.fieldPostings,
    index.objectIds,
    'V5 query index field postings'
  );
  const body = {
    fieldPostings: index.fieldPostings,
    kindPostings: index.kindPostings,
    objectIds: index.objectIds,
    stateRoot: index.stateRoot,
    version: 1 as const,
  };
  if (
    digestDomain('query-index', canonicalCbor(body as unknown as CborValue)) !==
    index.indexRoot
  )
    throw new Error('V5 query index root mismatch.');
  return index;
}

/** Returns a safe candidate set; the query evaluator still performs full semantic checks. */
export function candidateObjectIdsForKnowledgeQueryIndexV1(
  index: KnowledgeQueryIndexV1,
  plan: KnowledgeQueryPlanV1
): Set<Digest> {
  let candidate: Set<Digest> | undefined;
  const intersect = (ids: Digest[] | undefined): void => {
    if (!ids) {
      candidate = new Set();
      return;
    }
    if (!candidate) candidate = new Set(ids);
    else candidate = new Set(ids.filter((id) => candidate?.has(id)));
  };
  if (plan.kind !== null) intersect(ownPosting(index.kindPostings, plan.kind));
  for (const filter of plan.filters)
    intersect(filterPostings(index, filter.field, filter.value));
  return candidate ?? new Set(index.objectIds);
}

function ownPosting(
  postings: Record<string, Digest[]>,
  key: string
): Digest[] | undefined {
  return Object.prototype.hasOwnProperty.call(postings, key)
    ? postings[key]
    : undefined;
}

function filterPostings(
  index: KnowledgeQueryIndexV1,
  field: string,
  value: unknown
): Digest[] | undefined {
  if (
    (typeof value !== 'number' || !Number.isSafeInteger(value)) &&
    typeof value !== 'bigint'
  )
    return ownPosting(index.fieldPostings, indexKey(field, value));
  // Mounted images decode CBOR integers as bigint, while EQL literals parse
  // as numbers, so an integer can sit under either key.
  const asNumber =
    typeof value === 'number' ||
    (value >= BigInt(Number.MIN_SAFE_INTEGER) &&
      value <= BigInt(Number.MAX_SAFE_INTEGER))
      ? ownPosting(index.fieldPostings, indexKey(field, Number(value)))
      : undefined;
  const asBigint = ownPosting(
    index.fieldPostings,
    indexKey(field, BigInt(value))
  );
  if (!asNumber || !asBigint) return asNumber ?? asBigint;
  return [...new Set([...asNumber, ...asBigint])];
}

function addPosting(
  postings: Record<string, Digest[]>,
  key: string,
  id: Digest
): void {
  const existing = ownPosting(postings, key);
  if (existing) {
    existing.push(id);
    return;
  }
  Object.defineProperty(postings, key, {
    configurable: true,
    enumerable: true,
    value: [id],
    writable: true,
  });
}
function addFieldPosting(
  postings: Record<string, Digest[]>,
  field: string,
  value: unknown,
  id: Digest
): void {
  addPosting(postings, indexKey(field, value), id);
}
function normalizePostings(postings: Record<string, Digest[]>): void {
  for (const [key, ids] of Object.entries(postings)) {
    const sorted = [...new Set(ids)].sort(compareUtf8);
    Object.defineProperty(postings, key, {
      configurable: true,
      enumerable: true,
      value: sorted,
      writable: true,
    });
  }
}
function indexKey(field: string, value: unknown): string {
  return `${field.length}:${field}|${scalarKey(value)}`;
}
function scalarKey(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') {
    const normalized = value.toLowerCase().replace(/\s+/gu, ' ').trim();
    return `string:${normalized.length}:${normalized}`;
  }
  if (typeof value === 'boolean') return `boolean:${value ? '1' : '0'}`;
  if (typeof value === 'bigint') return `bigint:${value.toString()}`;
  if (typeof value === 'number' && Number.isSafeInteger(value))
    return `number:${value}`;
  return `unsupported:${String(value)}`;
}
function isScalar(
  value: unknown
): value is null | boolean | number | string | bigint {
  return (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isSafeInteger(value)) ||
    typeof value === 'string' ||
    typeof value === 'bigint'
  );
}
function compareUtf8(left: string, right: string): number {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
function isDigest(value: unknown): value is Digest {
  if (typeof value !== 'string') return false;
  try {
    digestBytes(value);
    return true;
  } catch {
    return false;
  }
}
function asRecord(value: CborValue): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  )
    throw new Error('Malformed V5 query index record.');
  return value as Record<string, CborValue>;
}
function asNumber(value: CborValue | undefined): number {
  if (typeof value === 'bigint') {
    if (
      value < BigInt(Number.MIN_SAFE_INTEGER) ||
      value > BigInt(Number.MAX_SAFE_INTEGER)
    )
      throw new Error('Malformed V5 query index integer.');
    return Number(value);
  }
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0)
  )
    throw new Error('Malformed V5 query index integer.');
  return value;
}
function asDigest(value: CborValue | undefined): Digest {
  if (typeof value !== 'string' || !isDigest(value))
    throw new Error('Malformed V5 query index digest.');
  return value;
}
function asIds(value: CborValue | undefined): Digest[] {
  if (!Array.isArray(value)) throw new Error('Malformed V5 query index IDs.');
  return value.map(asDigest);
}
function asPostings(value: CborValue | undefined): Record<string, Digest[]> {
  const record = asRecord(value as CborValue);
  const out = Object.create(null) as Record<string, Digest[]>;
  for (const [key, ids] of Object.entries(record)) out[key] = asIds(ids);
  return out;
}
function validateSortedIds(ids: Digest[], label: string): void {
  if (!Array.isArray(ids)) throw new Error(`${label} are malformed.`);
  for (let i = 0; i < ids.length; i++) {
    if (
      !(i in ids) ||
      !isDigest(ids[i]) ||
      (i > 0 && compareUtf8(ids[i - 1], ids[i]) >= 0)
    )
      throw new Error(`${label} are not strictly sorted.`);
  }
}
function validatePostings(
  postings: Record<string, Digest[]>,
  objectIds: Digest[],
  label: string
): void {
  if (!postings || typeof postings !== 'object' || Array.isArray(postings))
    throw new Error(`${label} are malformed.`);
  const allowed = new Set(objectIds);
  for (const ids of Object.values(postings)) {
    validateSortedIds(ids, label);
    for (let i = 0; i < ids.length; i++) {
      if (!allowed.has(ids[i]))
        throw new Error(`${label} reference unknown objects.`);
    }
  }
}
