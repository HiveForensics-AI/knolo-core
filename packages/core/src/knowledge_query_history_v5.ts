import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import type {
  KnowledgeQueryPlanV1,
  KnowledgeQueryResultV1,
  KnowledgeTextQueryV1,
} from './knowledge_query_v5.js';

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
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function snapshotPlan(raw: unknown): KnowledgeQueryPlanV1 {
  if (!isPlainObject(raw)) {
    throw new Error('Malformed V5 query history plan.');
  }
  const rawFilters = own(raw, 'filters');
  if (!Array.isArray(rawFilters)) {
    throw new Error('Malformed V5 query history plan.');
  }
  const filters: KnowledgeQueryPlanV1['filters'] = [];
  for (let i = 0; i < rawFilters.length; i += 1) {
    if (!hasOwn(rawFilters, i)) {
      throw new Error('Malformed V5 query history filter.');
    }
    const item = rawFilters[i];
    if (!isPlainObject(item)) {
      throw new Error('Malformed V5 query history filter.');
    }
    filters.push({
      field: own(item, 'field') as string,
      op: own(item, 'op') as '=',
      value: own(item, 'value') as null | boolean | number | string,
    });
  }
  const snapped: KnowledgeQueryPlanV1 = {
    version: own(raw, 'version') as 1,
    source: own(raw, 'source') as 'knowledge-image-v5',
    kind: own(raw, 'kind') as string | null,
    filters,
    search: own(raw, 'search') as string | null,
    limit: own(raw, 'limit') as number,
  };
  const rawOrderBy = own(raw, 'orderBy');
  if (rawOrderBy !== undefined) {
    if (!isPlainObject(rawOrderBy)) {
      throw new Error('Malformed V5 query history ordering.');
    }
    snapped.orderBy = {
      field: own(rawOrderBy, 'field') as string,
      direction: own(rawOrderBy, 'direction') as 'asc' | 'desc',
    };
  }
  const rawJoins = own(raw, 'joins');
  if (rawJoins !== undefined) {
    if (!Array.isArray(rawJoins)) {
      throw new Error('Malformed V5 query history joins.');
    }
    const joins: NonNullable<KnowledgeQueryPlanV1['joins']> = [];
    for (let i = 0; i < rawJoins.length; i += 1) {
      if (!hasOwn(rawJoins, i)) {
        throw new Error('Malformed V5 query history joins.');
      }
      const join = rawJoins[i];
      if (!isPlainObject(join)) {
        throw new Error('Malformed V5 query history joins.');
      }
      joins.push({
        kind: own(join, 'kind') as string | null,
        leftField: own(join, 'leftField') as string,
        rightField: own(join, 'rightField') as string,
      });
    }
    snapped.joins = joins;
  }
  const rawTextQuery = own(raw, 'textQuery');
  if (rawTextQuery !== undefined) {
    if (!isPlainObject(rawTextQuery)) {
      throw new Error('Malformed V5 query history text query.');
    }
    const rawTerms = own(rawTextQuery, 'terms');
    if (!Array.isArray(rawTerms)) {
      throw new Error('Malformed V5 query history text query.');
    }
    const terms: KnowledgeTextQueryV1['terms'] = [];
    for (let i = 0; i < rawTerms.length; i += 1) {
      if (!hasOwn(rawTerms, i)) {
        throw new Error('Malformed V5 query history text query.');
      }
      const term = rawTerms[i];
      if (!isPlainObject(term)) {
        throw new Error('Malformed V5 query history text query.');
      }
      terms.push({
        phrase: own(term, 'phrase') as boolean,
        text: own(term, 'text') as string,
      });
    }
    snapped.textQuery = {
      mode: own(rawTextQuery, 'mode') as KnowledgeTextQueryV1['mode'],
      rank: own(rawTextQuery, 'rank') as KnowledgeTextQueryV1['rank'],
      terms,
    };
  }
  validatePlan(snapped);
  return snapped;
}

function snapshotAndVerifyHistory(history: unknown): KnowledgeQueryHistoryV1 {
  if (!isPlainObject(history)) {
    throw new Error('Malformed V5 query history.');
  }
  const version = own(history, 'version');
  const rawEntries = own(history, 'entries');
  const historyRoot = own(history, 'historyRoot');
  if (version !== 1 || !Array.isArray(rawEntries) || !isDigest(historyRoot)) {
    throw new Error('Malformed V5 query history.');
  }
  const entries: KnowledgeQueryHistoryEntryV1[] = [];
  let previousAt = 0;
  for (let index = 0; index < rawEntries.length; index += 1) {
    if (!hasOwn(rawEntries, index)) {
      throw new Error('Malformed V5 query history entry.');
    }
    const rawEntry = rawEntries[index];
    if (!isPlainObject(rawEntry)) {
      throw new Error('Malformed V5 query history entry.');
    }
    const entryVersion = own(rawEntry, 'version');
    const sequence = own(rawEntry, 'sequence');
    const at = own(rawEntry, 'at');
    const stateRoot = own(rawEntry, 'stateRoot');
    const planRoot = own(rawEntry, 'planRoot');
    const resultRoot = own(rawEntry, 'resultRoot');
    const entryRoot = own(rawEntry, 'entryRoot');
    if (
      entryVersion !== 1 ||
      !isSafeIntegerNoNegZero(sequence) ||
      sequence !== index + 1 ||
      !isNonNegativeSafeInteger(at) ||
      at < previousAt ||
      !isDigest(stateRoot) ||
      !isDigest(planRoot) ||
      !isDigest(resultRoot) ||
      !isDigest(entryRoot) ||
      !hasOwn(rawEntry, 'plan')
    ) {
      throw new Error('Malformed V5 query history entry.');
    }
    const plan = snapshotPlan(own(rawEntry, 'plan'));
    if (
      digestDomain(
        'query-plan',
        canonicalCbor(plan as unknown as CborValue)
      ) !== planRoot
    ) {
      throw new Error('V5 query history plan root mismatch.');
    }
    const body = {
      at,
      plan,
      planRoot,
      resultRoot,
      sequence,
      stateRoot,
      version: 1 as const,
    };
    if (
      digestDomain(
        'query-history-entry',
        canonicalCbor(body as unknown as CborValue)
      ) !== entryRoot
    ) {
      throw new Error('V5 query history entry root mismatch.');
    }
    entries.push({ ...body, entryRoot });
    previousAt = at;
  }
  const snapped: KnowledgeQueryHistoryV1 = {
    version: 1,
    entries,
    historyRoot,
  };
  if (historyRoot !== computeHistoryRoot(snapped)) {
    throw new Error('V5 query history root mismatch.');
  }
  return snapped;
}

export type KnowledgeQueryHistoryEntryV1 = {
  version: 1;
  sequence: number;
  at: number;
  stateRoot: Digest;
  plan: KnowledgeQueryPlanV1;
  planRoot: Digest;
  resultRoot: Digest;
  entryRoot: Digest;
};

export type KnowledgeQueryHistoryV1 = {
  version: 1;
  entries: KnowledgeQueryHistoryEntryV1[];
  historyRoot: Digest;
};

export function createKnowledgeQueryHistoryV5(): KnowledgeQueryHistoryV1 {
  return rebuild({ version: 1, entries: [] });
}

export function appendKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1,
  result: KnowledgeQueryResultV1,
  at: number
): KnowledgeQueryHistoryV1 {
  const snappedHistory = snapshotAndVerifyHistory(history);
  validateAt(at);
  if (!isPlainObject(result)) {
    throw new Error('Malformed V5 query result for history.');
  }
  const version = own(result, 'version');
  const stateRoot = own(result, 'stateRoot');
  const planRoot = own(result, 'planRoot');
  const resultRoot = own(result, 'resultRoot');
  if (
    version !== 1 ||
    !isDigest(stateRoot) ||
    !isDigest(planRoot) ||
    !isDigest(resultRoot) ||
    !hasOwn(result, 'plan')
  ) {
    throw new Error('Malformed V5 query result for history.');
  }
  const plan = snapshotPlan(own(result, 'plan'));
  const expectedPlanRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  if (planRoot !== expectedPlanRoot)
    throw new Error('V5 query history plan root mismatch.');
  const previous = snappedHistory.entries[snappedHistory.entries.length - 1];
  if (previous && at < previous.at)
    throw new Error('V5 query history time cannot move backwards.');
  const body = {
    at,
    plan,
    planRoot,
    resultRoot,
    sequence: snappedHistory.entries.length + 1,
    stateRoot,
    version: 1 as const,
  };
  const entry: KnowledgeQueryHistoryEntryV1 = {
    ...body,
    entryRoot: digestDomain(
      'query-history-entry',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
  return rebuild({ version: 1, entries: [...snappedHistory.entries, entry] });
}

export function verifyKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1
): void {
  snapshotAndVerifyHistory(history);
}

export function serializeKnowledgeQueryHistoryV1(
  history: KnowledgeQueryHistoryV1
): Uint8Array {
  const snapped = snapshotAndVerifyHistory(history);
  return canonicalCbor(historyToCbor(snapped));
}

export function deserializeKnowledgeQueryHistoryV1(
  bytes: Uint8Array
): KnowledgeQueryHistoryV1 {
  const copied = copyNonDetachedUint8Array(bytes);
  if (!copied)
    throw new Error('Malformed V5 query history bytes: expected Uint8Array.');
  const value = normalizeCbor(decodeCanonicalCbor(copied));
  const record = asRecord(value);
  const entriesValue = own(record, 'entries');
  if (!isDenseArray(entriesValue))
    throw new Error('Malformed V5 query history entries.');
  const history: KnowledgeQueryHistoryV1 = {
    version: asNumber(own(record, 'version')) as 1,
    entries: entriesValue.map(asEntry),
    historyRoot: asDigest(own(record, 'historyRoot')),
  };
  verifyKnowledgeQueryHistoryV5(history);
  const canonical = serializeKnowledgeQueryHistoryV1(history);
  if (canonical.length !== copied.length) {
    throw new Error('Non-canonical V5 query history.');
  }
  for (let i = 0; i < canonical.length; i += 1) {
    if (canonical[i] !== copied[i]) {
      throw new Error('Non-canonical V5 query history.');
    }
  }
  return history;
}

function rebuild(
  history: Omit<KnowledgeQueryHistoryV1, 'historyRoot'>
): KnowledgeQueryHistoryV1 {
  const next = {
    version: 1 as const,
    entries: history.entries.map((entry) => ({ ...entry })),
  };
  return { ...next, historyRoot: computeHistoryRoot(next) };
}
function computeHistoryRoot(
  history: Pick<KnowledgeQueryHistoryV1, 'version' | 'entries'>
): Digest {
  return digestDomain(
    'query-history',
    canonicalCbor({
      entries: history.entries.map(entryToCbor),
      version: history.version,
    } as unknown as CborValue)
  );
}
function historyToCbor(history: KnowledgeQueryHistoryV1): CborValue {
  return {
    entries: history.entries.map(entryToCbor),
    historyRoot: history.historyRoot,
    version: history.version,
  };
}
function entryToCbor(entry: KnowledgeQueryHistoryEntryV1): CborValue {
  return {
    at: entry.at,
    entryRoot: entry.entryRoot,
    plan: entry.plan as unknown as CborValue,
    planRoot: entry.planRoot,
    resultRoot: entry.resultRoot,
    sequence: entry.sequence,
    stateRoot: entry.stateRoot,
    version: entry.version,
  };
}
function asEntry(value: unknown): KnowledgeQueryHistoryEntryV1 {
  const entry = asRecord(value);
  return {
    version: asNumber(own(entry, 'version')) as 1,
    sequence: asNumber(own(entry, 'sequence')),
    at: asNumber(own(entry, 'at')),
    stateRoot: asDigest(own(entry, 'stateRoot')),
    plan: asPlan(own(entry, 'plan') as CborValue | undefined),
    planRoot: asDigest(own(entry, 'planRoot')),
    resultRoot: asDigest(own(entry, 'resultRoot')),
    entryRoot: asDigest(own(entry, 'entryRoot')),
  };
}
function asPlan(value: CborValue | undefined): KnowledgeQueryPlanV1 {
  const plan = asRecord(value as CborValue);
  const filters = own(plan, 'filters');
  if (!isDenseArray(filters))
    throw new Error('Malformed V5 query history plan filters.');
  const kind = own(plan, 'kind');
  const search = own(plan, 'search');
  const result: KnowledgeQueryPlanV1 = {
    version: asNumber(own(plan, 'version')) as 1,
    source: asString(own(plan, 'source')) as 'knowledge-image-v5',
    kind: kind === null ? null : asString(kind),
    filters: filters.map((filter) => {
      const item = asRecord(filter);
      if (own(item, 'op') !== '=')
        throw new Error('Malformed V5 query history filter.');
      return {
        field: asString(own(item, 'field')),
        op: '=' as const,
        value: scalar(own(item, 'value')),
      };
    }),
    search: search === null ? null : asString(search),
    limit: asNumber(own(plan, 'limit')),
  };
  if (own(plan, 'orderBy') !== undefined) {
    const order = asRecord(own(plan, 'orderBy'));
    result.orderBy = {
      field: asString(own(order, 'field')),
      direction: asString(own(order, 'direction')) as 'asc' | 'desc',
    };
  }
  if (own(plan, 'joins') !== undefined) {
    const joins = own(plan, 'joins');
    if (!isDenseArray(joins))
      throw new Error('Malformed V5 query history joins.');
    result.joins = joins.map((join) => {
      const item = asRecord(join);
      const joinKind = own(item, 'kind');
      return {
        kind: joinKind === null ? null : asString(joinKind),
        leftField: asString(own(item, 'leftField')),
        rightField: asString(own(item, 'rightField')),
      };
    });
  }
  if (own(plan, 'textQuery') !== undefined)
    result.textQuery = asTextQuery(
      own(plan, 'textQuery') as CborValue | undefined
    );
  validatePlan(result);
  return result;
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV1 {
  const textQuery = asRecord(value as CborValue);
  const mode = asString(own(textQuery, 'mode'));
  const rank = asString(own(textQuery, 'rank'));
  if (mode !== 'all' && mode !== 'any' && mode !== 'partial')
    throw new Error('Malformed V5 query history text query.');
  if (rank !== 'id' && rank !== 'relevance')
    throw new Error('Malformed V5 query history text query.');
  const terms = own(textQuery, 'terms');
  if (!isDenseArray(terms))
    throw new Error('Malformed V5 query history text query.');
  return {
    mode,
    rank,
    terms: terms.map((term) => {
      const item = asRecord(term);
      const phrase = own(item, 'phrase');
      if (typeof phrase !== 'boolean')
        throw new Error('Malformed V5 query history text query term.');
      const text = asString(own(item, 'text'));
      if (!text) throw new Error('Malformed V5 query history text query term.');
      return { phrase, text };
    }),
  };
}
function validatePlan(plan: KnowledgeQueryPlanV1): void {
  if (
    !isPlainObject(plan) ||
    own(plan, 'version') !== 1 ||
    own(plan, 'source') !== 'knowledge-image-v5' ||
    (own(plan, 'kind') !== null && typeof own(plan, 'kind') !== 'string') ||
    !Array.isArray(own(plan, 'filters')) ||
    (own(plan, 'search') !== null && typeof own(plan, 'search') !== 'string') ||
    !isSafeIntegerNoNegZero(own(plan, 'limit')) ||
    plan.limit < 1 ||
    plan.limit > 1000
  ) {
    throw new Error('Malformed V5 query history plan.');
  }
  for (let i = 0; i < plan.filters.length; i += 1) {
    if (!hasOwn(plan.filters, i))
      throw new Error('Malformed V5 query history filter.');
    const filter = plan.filters[i];
    if (
      !isPlainObject(filter) ||
      typeof own(filter, 'field') !== 'string' ||
      own(filter, 'op') !== '=' ||
      !isScalar(own(filter, 'value'))
    )
      throw new Error('Malformed V5 query history filter.');
  }
  const orderBy = own(plan, 'orderBy');
  if (orderBy !== undefined) {
    if (
      !isPlainObject(orderBy) ||
      typeof own(orderBy, 'field') !== 'string' ||
      (own(orderBy, 'direction') !== 'asc' &&
        own(orderBy, 'direction') !== 'desc')
    )
      throw new Error('Malformed V5 query history ordering.');
  }
  const joins = own(plan, 'joins');
  if (joins !== undefined) {
    if (!Array.isArray(joins))
      throw new Error('Malformed V5 query history joins.');
    for (let i = 0; i < joins.length; i += 1) {
      if (!hasOwn(joins, i))
        throw new Error('Malformed V5 query history joins.');
      const join = joins[i];
      if (
        !isPlainObject(join) ||
        typeof own(join, 'leftField') !== 'string' ||
        typeof own(join, 'rightField') !== 'string' ||
        (own(join, 'kind') !== null && typeof own(join, 'kind') !== 'string')
      )
        throw new Error('Malformed V5 query history joins.');
    }
  }
  const textQuery = own(plan, 'textQuery');
  if (textQuery !== undefined) {
    if (
      !isPlainObject(textQuery) ||
      plan.search !== null ||
      (own(textQuery, 'mode') !== 'all' &&
        own(textQuery, 'mode') !== 'any' &&
        own(textQuery, 'mode') !== 'partial') ||
      (own(textQuery, 'rank') !== 'id' &&
        own(textQuery, 'rank') !== 'relevance') ||
      !Array.isArray(own(textQuery, 'terms'))
    )
      throw new Error('Malformed V5 query history text query.');
    const terms = textQuery.terms as unknown[];
    for (let i = 0; i < terms.length; i += 1) {
      if (!hasOwn(terms, i))
        throw new Error('Malformed V5 query history text query.');
      const term = terms[i];
      if (
        !isPlainObject(term) ||
        typeof own(term, 'text') !== 'string' ||
        (own(term, 'text') as string).length === 0 ||
        typeof own(term, 'phrase') !== 'boolean'
      )
        throw new Error('Malformed V5 query history text query.');
    }
  }
}
function scalar(value: unknown): null | boolean | number | string {
  if (isScalar(value)) return value;
  throw new Error('Malformed V5 query history scalar.');
}
function isScalar(value: unknown): value is null | boolean | number | string {
  return (
    value === null ||
    typeof value === 'boolean' ||
    isSafeIntegerNoNegZero(value) ||
    typeof value === 'string'
  );
}
function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
function own(record: object, key: string): unknown {
  return hasOwn(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  )
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function isDenseArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i)) return false;
  }
  return true;
}
function isSafeIntegerNoNegZero(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0)
  );
}
function isNonNegativeSafeInteger(value: unknown): value is number {
  return isSafeIntegerNoNegZero(value) && value >= 0;
}
function normalizeCbor(value: CborValue): CborValue {
  if (
    typeof value === 'bigint' &&
    value >= BigInt(Number.MIN_SAFE_INTEGER) &&
    value <= BigInt(Number.MAX_SAFE_INTEGER)
  )
    return Number(value);
  if (Array.isArray(value)) return value.map(normalizeCbor);
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeCbor(item)])
    ) as unknown as CborValue;
  return value;
}
function asRecord(value: unknown): Record<string, CborValue> {
  if (!isPlainObject(value))
    throw new Error('Malformed V5 query history record.');
  return value as Record<string, CborValue>;
}
function asString(value: unknown): string {
  if (typeof value !== 'string')
    throw new Error('Malformed V5 query history text.');
  return value;
}
function asNumber(value: unknown): number {
  if (!isSafeIntegerNoNegZero(value))
    throw new Error('Malformed V5 query history integer.');
  return value;
}
function asDigest(value: unknown): Digest {
  const digest = asString(value);
  try {
    digestBytes(digest);
    return digest;
  } catch {
    throw new Error('Malformed V5 query history digest.');
  }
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
function validateAt(at: number): void {
  if (!isNonNegativeSafeInteger(at))
    throw new Error(
      'V5 query history time must be a non-negative safe integer.'
    );
}
