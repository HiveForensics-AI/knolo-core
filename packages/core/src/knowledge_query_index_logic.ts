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
  const objectIds = image.objects
    .map((object) => object.id)
    .sort(compareDigest);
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
  const snap = snapshotIndex(index, image.stateRoot);
  const body = {
    fieldPostings: snap.fieldPostings,
    kindPostings: snap.kindPostings,
    objectIds: snap.objectIds,
    stateRoot: snap.stateRoot,
    version: 1 as const,
  };
  if (
    digestDomain('query-index', canonicalCbor(body as unknown as CborValue)) !==
    snap.indexRoot
  )
    throw new Error('V5 query index root mismatch.');
  const expected = createKnowledgeQueryIndexV5(image);
  if (expected.indexRoot !== snap.indexRoot)
    throw new Error('V5 query index contents do not match the image.');
}

export function serializeKnowledgeQueryIndexV1(
  index: KnowledgeQueryIndexV1
): Uint8Array {
  const snap = snapshotIndex(index);
  const body = {
    fieldPostings: snap.fieldPostings,
    indexRoot: snap.indexRoot,
    kindPostings: snap.kindPostings,
    objectIds: snap.objectIds,
    stateRoot: snap.stateRoot,
    version: snap.version,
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

const INDEX_RECORD_KEYS = new Set([
  'version',
  'stateRoot',
  'objectIds',
  'kindPostings',
  'fieldPostings',
  'indexRoot',
]);

export function deserializeKnowledgeQueryIndexV1(
  bytes: Uint8Array
): KnowledgeQueryIndexV1 {
  const rawBytes = copyNonDetachedBytes(bytes);
  if (!rawBytes) throw new Error('Malformed V5 query index bytes.');
  const payload = isVqfEnvelope(rawBytes)
    ? decodeVqfEnvelope(rawBytes, VQF_QUERY_INDEX_CODEC_KIND).logicalPayload
    : rawBytes;
  const value = asRecord(decodeCanonicalCbor(payload));
  const keys = Object.keys(value);
  if (
    keys.length !== INDEX_RECORD_KEYS.size ||
    keys.some((key) => !INDEX_RECORD_KEYS.has(key))
  ) {
    throw new Error('Malformed V5 query index record: unexpected fields.');
  }
  const index: KnowledgeQueryIndexV1 = {
    version: asNumber(ownField(value, 'version')) as 1,
    stateRoot: asDigest(ownField(value, 'stateRoot')),
    objectIds: asIds(ownField(value, 'objectIds')),
    kindPostings: asPostings(ownField(value, 'kindPostings')),
    fieldPostings: asPostings(ownField(value, 'fieldPostings')),
    indexRoot: asDigest(ownField(value, 'indexRoot')),
  };
  if (index.version !== 1)
    throw new Error('Unsupported V5 query index version.');
  const objectIds = snapshotSortedIds(
    index.objectIds,
    'V5 query index object IDs'
  );
  const kindPostings = snapshotPostings(
    index.kindPostings,
    objectIds,
    'V5 query index kind postings'
  );
  const fieldPostings = snapshotPostings(
    index.fieldPostings,
    objectIds,
    'V5 query index field postings'
  );
  const body = {
    fieldPostings,
    kindPostings,
    objectIds,
    stateRoot: index.stateRoot,
    version: 1 as const,
  };
  if (
    digestDomain('query-index', canonicalCbor(body as unknown as CborValue)) !==
    index.indexRoot
  )
    throw new Error('V5 query index root mismatch.');
  return {
    version: 1,
    stateRoot: index.stateRoot,
    objectIds,
    kindPostings,
    fieldPostings,
    indexRoot: index.indexRoot,
  };
}

/** Returns a safe candidate set; the query evaluator still performs full semantic checks. */
export function candidateObjectIdsForKnowledgeQueryIndexV1(
  index: KnowledgeQueryIndexV1,
  plan: KnowledgeQueryPlanV1
): Set<Digest> {
  if (!isPlainObject(index) || !isPlainObject(plan)) {
    throw new Error('Malformed V5 query index candidate inputs.');
  }
  const kindPostings = ownField(index, 'kindPostings');
  const fieldPostings = ownField(index, 'fieldPostings');
  const objectIds = ownField(index, 'objectIds');
  if (
    !isPlainObject(kindPostings) ||
    !isPlainObject(fieldPostings) ||
    !Array.isArray(objectIds)
  ) {
    throw new Error('Malformed V5 query index.');
  }
  const planKind = ownField<unknown>(plan, 'kind');
  const planFilters = ownField<unknown>(plan, 'filters');
  if (
    (planKind !== null && typeof planKind !== 'string') ||
    !Array.isArray(planFilters)
  ) {
    throw new Error('Malformed V5 query plan.');
  }
  const safeIndex = {
    kindPostings: kindPostings as Record<string, Digest[]>,
    fieldPostings: fieldPostings as Record<string, Digest[]>,
  };
  let candidate: Set<Digest> | undefined;
  const intersect = (ids: Digest[] | undefined): void => {
    if (!ids) {
      candidate = new Set();
      return;
    }
    if (!candidate) candidate = new Set(ids);
    else candidate = new Set(ids.filter((id) => candidate?.has(id)));
  };
  if (planKind !== null) {
    intersect(checkedOwnPosting(safeIndex.kindPostings, planKind));
  }
  for (let i = 0; i < planFilters.length; i += 1) {
    if (!hasOwn(planFilters, i)) {
      throw new Error('Malformed V5 query plan filters.');
    }
    const filter = planFilters[i];
    if (
      !isPlainObject(filter) ||
      !hasOwn(filter, 'field') ||
      typeof filter.field !== 'string' ||
      !hasOwn(filter, 'value')
    ) {
      throw new Error('Malformed V5 query plan filter.');
    }
    intersect(filterPostings(safeIndex, filter.field, filter.value));
  }
  if (candidate) return candidate;
  const fallback = new Set<Digest>();
  for (let i = 0; i < objectIds.length; i += 1) {
    if (!hasOwn(objectIds, i) || typeof objectIds[i] !== 'string') {
      throw new Error('V5 query index object IDs are malformed.');
    }
    fallback.add(objectIds[i]);
  }
  return fallback;
}

const typedArrayProto = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteLength'
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const regexpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const BRAND_TOKEN = {};
const NOOP = () => {};
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T = unknown>(
  value: Record<string, T>,
  key: string
): T | undefined {
  return hasOwn(value, key) ? value[key] : undefined;
}

function hasInternalBrand(check: () => unknown): boolean {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return false;
    }
  } catch {
    return false;
  }
  if (
    hasInternalBrand(() => Date.prototype.getTime.call(value)) ||
    (regexpSourceGetter !== undefined &&
      hasInternalBrand(() => regexpSourceGetter.call(value))) ||
    hasInternalBrand(() => Map.prototype.has.call(value, undefined)) ||
    hasInternalBrand(() => Set.prototype.has.call(value, undefined)) ||
    hasInternalBrand(() => WeakMap.prototype.has.call(value, BRAND_TOKEN)) ||
    hasInternalBrand(() => WeakSet.prototype.has.call(value, BRAND_TOKEN)) ||
    (arrayBufferByteLengthGetter !== undefined &&
      hasInternalBrand(() => arrayBufferByteLengthGetter.call(value))) ||
    (sharedArrayBufferByteLength !== undefined &&
      hasInternalBrand(() => sharedArrayBufferByteLength.call(value))) ||
    (dataViewByteLengthGetter !== undefined &&
      hasInternalBrand(() => dataViewByteLengthGetter.call(value))) ||
    hasInternalBrand(() => Number.prototype.valueOf.call(value)) ||
    hasInternalBrand(() => String.prototype.valueOf.call(value)) ||
    hasInternalBrand(() => Boolean.prototype.valueOf.call(value)) ||
    hasInternalBrand(() => Symbol.prototype.valueOf.call(value)) ||
    hasInternalBrand(() => BigInt.prototype.valueOf.call(value)) ||
    (typeof WeakRef === 'function' &&
      hasInternalBrand(() => WeakRef.prototype.deref.call(value))) ||
    (typeof FinalizationRegistry === 'function' &&
      hasInternalBrand(() =>
        FinalizationRegistry.prototype.unregister.call(value, BRAND_TOKEN)
      )) ||
    hasInternalBrand(() => Promise.prototype.then.call(value, NOOP, NOOP))
  ) {
    return false;
  }
  return true;
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  try {
    if (value instanceof Uint8Array) return true;
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    const buffer = (
      typedArrayBufferGetter ? typedArrayBufferGetter.call(value) : value.buffer
    ) as ArrayBufferLike;
    let isShared = false;
    if (sharedArrayBufferByteLength) {
      try {
        sharedArrayBufferByteLength.call(buffer);
        isShared = true;
      } catch {
        isShared = false;
      }
    }
    if (!isShared) {
      if (arrayBufferDetachedGetter?.call(buffer) === true) return null;
      arrayBufferSlice.call(buffer, 0, 0);
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : value.byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return null;
  }
}

function ownPosting(
  postings: Record<string, Digest[]>,
  key: string
): Digest[] | undefined {
  return hasOwn(postings, key) ? postings[key] : undefined;
}

function checkedOwnPosting(
  postings: Record<string, Digest[]>,
  key: string
): Digest[] | undefined {
  if (!hasOwn(postings, key)) return undefined;
  const value = postings[key];
  if (!Array.isArray(value)) {
    throw new Error('V5 query index postings are malformed.');
  }
  const copied: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i) || typeof value[i] !== 'string') {
      throw new Error('V5 query index postings are malformed.');
    }
    copied.push(value[i]);
  }
  return copied;
}

function filterPostings(
  index: Pick<KnowledgeQueryIndexV1, 'fieldPostings'>,
  field: string,
  value: unknown
): Digest[] | undefined {
  if (
    (typeof value !== 'number' || !Number.isSafeInteger(value)) &&
    typeof value !== 'bigint'
  )
    return checkedOwnPosting(index.fieldPostings, indexKey(field, value));
  // Mounted images decode CBOR integers as bigint, while EQL literals parse
  // as numbers, so safe-range integers can sit under either key. Out-of-safe-range
  // bigints cannot round-trip through IEEE-754 Number without precision loss, so
  // only query their exact bigint key.
  const asBigint = checkedOwnPosting(
    index.fieldPostings,
    indexKey(field, BigInt(value))
  );
  if (
    typeof value === 'bigint' &&
    (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT)
  ) {
    return asBigint;
  }
  const asNumber = checkedOwnPosting(
    index.fieldPostings,
    indexKey(field, Number(value))
  );
  if (!asNumber || !asBigint) return asNumber ?? asBigint;
  return [...new Set([...asNumber, ...asBigint])];
}

function addPosting(
  postings: Record<string, Digest[]>,
  key: string,
  id: Digest
): void {
  let list = ownPosting(postings, key);
  if (!list) {
    list = [];
    postings[key] = list;
  }
  list.push(id);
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
  for (const key of Object.keys(postings)) {
    const ids = postings[key];
    ids.sort(compareDigest);
    let write = 0;
    for (let read = 0; read < ids.length; read += 1) {
      if (write === 0 || ids[read] !== ids[write - 1]) {
        ids[write] = ids[read];
        write += 1;
      }
    }
    ids.length = write;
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
function compareDigest(left: Digest, right: Digest): number {
  // Object IDs are ASCII digests, so string order is also UTF-8 byte order.
  return left === right ? 0 : left < right ? -1 : 1;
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
  const out: Digest[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i)) throw new Error('Malformed V5 query index IDs.');
    out.push(asDigest(value[i]));
  }
  return out;
}
function asPostings(value: CborValue | undefined): Record<string, Digest[]> {
  const record = asRecord(value as CborValue);
  const out = Object.create(null) as Record<string, Digest[]>;
  for (const key of Object.keys(record)) out[key] = asIds(record[key]);
  return out;
}
function snapshotIndex(
  index: unknown,
  expectedStateRoot?: Digest
): KnowledgeQueryIndexV1 {
  if (!isPlainObject(index)) throw new Error('Malformed V5 query index.');
  const version = ownField(index, 'version');
  const stateRoot = ownField(index, 'stateRoot');
  const rawObjectIds = ownField(index, 'objectIds');
  const rawKindPostings = ownField(index, 'kindPostings');
  const rawFieldPostings = ownField(index, 'fieldPostings');
  const indexRoot = ownField(index, 'indexRoot');
  if (
    version !== 1 ||
    !isDigest(stateRoot) ||
    (expectedStateRoot !== undefined && stateRoot !== expectedStateRoot) ||
    !Array.isArray(rawObjectIds) ||
    !isDigest(indexRoot)
  ) {
    throw new Error('Malformed V5 query index.');
  }
  const objectIds = snapshotSortedIds(
    rawObjectIds,
    'V5 query index object IDs'
  );
  const kindPostings = snapshotPostings(
    rawKindPostings,
    objectIds,
    'V5 query index kind postings'
  );
  const fieldPostings = snapshotPostings(
    rawFieldPostings,
    objectIds,
    'V5 query index field postings'
  );
  return {
    version: 1,
    stateRoot,
    objectIds,
    kindPostings,
    fieldPostings,
    indexRoot,
  };
}
function snapshotSortedIds(ids: unknown, label: string): Digest[] {
  if (!Array.isArray(ids)) throw new Error(`${label} are malformed.`);
  const out: Digest[] = [];
  for (let i = 0; i < ids.length; i += 1) {
    if (!hasOwn(ids, i)) throw new Error(`${label} are not strictly sorted.`);
    const item = ids[i];
    if (!isDigest(item) || (i > 0 && compareDigest(out[i - 1], item) >= 0)) {
      throw new Error(`${label} are not strictly sorted.`);
    }
    out.push(item);
  }
  return out;
}
function snapshotPostings(
  postings: unknown,
  objectIds: Digest[],
  label: string
): Record<string, Digest[]> {
  if (!isPlainObject(postings)) throw new Error(`${label} are malformed.`);
  const allowed = new Set(objectIds);
  const out = Object.create(null) as Record<string, Digest[]>;
  for (const key of Object.keys(postings)) {
    const ids = snapshotSortedIds(postings[key], label);
    for (let i = 0; i < ids.length; i += 1) {
      if (!allowed.has(ids[i])) {
        throw new Error(`${label} reference unknown objects.`);
      }
    }
    out[key] = ids;
  }
  return out;
}
