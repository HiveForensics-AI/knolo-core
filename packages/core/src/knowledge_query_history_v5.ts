import { canonicalCbor, decodeCanonicalCbor, digestBytes, digestDomain, type CborValue, type Digest } from './knowledge_image_v5.js';
import type { KnowledgeQueryPlanV1, KnowledgeQueryResultV1, KnowledgeTextQueryV1 } from './knowledge_query_v5.js';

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

export function appendKnowledgeQueryHistoryV5(history: KnowledgeQueryHistoryV1, result: KnowledgeQueryResultV1, at: number): KnowledgeQueryHistoryV1 {
  const verifiedHistory = snapshotAndVerifyHistory(history);
  validateAt(at);
  if (!isPlainObject(result)) {
    throw new Error('Malformed V5 query result for history.');
  }
  const version = own(result, 'version');
  const stateRoot = own(result, 'stateRoot');
  const planRoot = own(result, 'planRoot');
  const resultRoot = own(result, 'resultRoot');
  const hasPlan = hasOwn(result, 'plan');
  const rawPlan = hasPlan ? own(result, 'plan') : undefined;
  if (
    version !== 1 ||
    !isDigest(stateRoot) ||
    !isDigest(planRoot) ||
    !isDigest(resultRoot) ||
    !hasPlan
  ) {
    throw new Error('Malformed V5 query result for history.');
  }
  const plan = snapshotPlan(rawPlan);
  const expectedPlanRoot = digestDomain('query-plan', canonicalCbor(plan as unknown as CborValue));
  if (planRoot !== expectedPlanRoot) throw new Error('V5 query history plan root mismatch.');
  const previous = verifiedHistory.entries[verifiedHistory.entries.length - 1];
  if (previous && at < previous.at) throw new Error('V5 query history time cannot move backwards.');
  const body = { at, plan, planRoot, resultRoot, sequence: verifiedHistory.entries.length + 1, stateRoot, version: 1 as const };
  const entry: KnowledgeQueryHistoryEntryV1 = { ...body, entryRoot: digestDomain('query-history-entry', canonicalCbor(body as unknown as CborValue)) };
  return rebuild({ version: 1, entries: [...verifiedHistory.entries, entry] });
}

export function verifyKnowledgeQueryHistoryV5(history: KnowledgeQueryHistoryV1): void {
  snapshotAndVerifyHistory(history);
}

export function serializeKnowledgeQueryHistoryV1(history: KnowledgeQueryHistoryV1): Uint8Array {
  const verified = snapshotAndVerifyHistory(history);
  return canonicalCbor(historyToCbor(verified));
}

export function deserializeKnowledgeQueryHistoryV1(bytes: Uint8Array): KnowledgeQueryHistoryV1 {
  const byteCopy = snapshotUint8Array(bytes);
  if (!byteCopy) throw new Error('Malformed V5 query history bytes: expected Uint8Array.');
  const value = normalizeCbor(decodeCanonicalCbor(byteCopy));
  const record = asRecord(value);
  const entriesValue = own(record, 'entries');
  if (!isDenseArray(entriesValue)) throw new Error('Malformed V5 query history entries.');
  const history: KnowledgeQueryHistoryV1 = { version: asNumber(own(record, 'version')) as 1, entries: entriesValue.map(asEntry), historyRoot: asDigest(own(record, 'historyRoot')) };
  const verified = snapshotAndVerifyHistory(history);
  if (!bytesEqual(serializeKnowledgeQueryHistoryV1(verified), byteCopy)) throw new Error('Non-canonical V5 query history.');
  return verified;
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
  const entryCount = rawEntries.length;
  const entries: KnowledgeQueryHistoryEntryV1[] = [];
  let previousAt = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (rawEntries.length !== entryCount) throw new Error('Malformed V5 query history entry.');
    if (!hasOwn(rawEntries, index)) throw new Error('Malformed V5 query history entry.');
    const rawEntry = rawEntries[index];
    if (!isPlainObject(rawEntry)) throw new Error('Malformed V5 query history entry.');
    const entryVersion = own(rawEntry, 'version');
    const sequence = own(rawEntry, 'sequence');
    const at = own(rawEntry, 'at');
    const stateRoot = own(rawEntry, 'stateRoot');
    const planRoot = own(rawEntry, 'planRoot');
    const resultRoot = own(rawEntry, 'resultRoot');
    const entryRoot = own(rawEntry, 'entryRoot');
    const hasPlan = hasOwn(rawEntry, 'plan');
    const rawPlan = hasPlan ? own(rawEntry, 'plan') : undefined;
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
      !hasPlan
    ) {
      throw new Error('Malformed V5 query history entry.');
    }
    const plan = snapshotPlan(rawPlan);
    if (digestDomain('query-plan', canonicalCbor(plan as unknown as CborValue)) !== planRoot) throw new Error('V5 query history plan root mismatch.');
    const body = { at, plan, planRoot, resultRoot, sequence, stateRoot, version: 1 as const };
    if (digestDomain('query-history-entry', canonicalCbor(body as unknown as CborValue)) !== entryRoot) throw new Error('V5 query history entry root mismatch.');
    entries.push({ ...body, entryRoot });
    previousAt = at;
  }
  if (rawEntries.length !== entryCount) throw new Error('Malformed V5 query history entry.');
  const snapshot: KnowledgeQueryHistoryV1 = { version: 1, entries, historyRoot };
  if (historyRoot !== computeHistoryRoot(snapshot)) throw new Error('V5 query history root mismatch.');
  return snapshot;
}

function rebuild(history: Omit<KnowledgeQueryHistoryV1, 'historyRoot'>): KnowledgeQueryHistoryV1 { const next = { version: 1 as const, entries: history.entries.map((entry) => ({ ...entry })) }; return { ...next, historyRoot: computeHistoryRoot(next) }; }
function computeHistoryRoot(history: Pick<KnowledgeQueryHistoryV1, 'version' | 'entries'>): Digest { return digestDomain('query-history', canonicalCbor({ entries: history.entries.map(entryToCbor), version: history.version } as unknown as CborValue)); }
function historyToCbor(history: KnowledgeQueryHistoryV1): CborValue { return { entries: history.entries.map(entryToCbor), historyRoot: history.historyRoot, version: history.version }; }
function entryToCbor(entry: KnowledgeQueryHistoryEntryV1): CborValue { return { at: entry.at, entryRoot: entry.entryRoot, plan: entry.plan as unknown as CborValue, planRoot: entry.planRoot, resultRoot: entry.resultRoot, sequence: entry.sequence, stateRoot: entry.stateRoot, version: entry.version }; }
function asEntry(value: unknown): KnowledgeQueryHistoryEntryV1 { const entry = asRecord(value); return { version: asNumber(own(entry, 'version')) as 1, sequence: asNumber(own(entry, 'sequence')), at: asNumber(own(entry, 'at')), stateRoot: asDigest(own(entry, 'stateRoot')), plan: asPlan(own(entry, 'plan') as CborValue | undefined), planRoot: asDigest(own(entry, 'planRoot')), resultRoot: asDigest(own(entry, 'resultRoot')), entryRoot: asDigest(own(entry, 'entryRoot')) }; }
function asPlan(value: CborValue | undefined): KnowledgeQueryPlanV1 {
  const plan = asRecord(value as CborValue);
  const filters = own(plan, 'filters');
  if (!isDenseArray(filters)) throw new Error('Malformed V5 query history plan filters.');
  const kind = own(plan, 'kind');
  const search = own(plan, 'search');
  const orderBy = own(plan, 'orderBy');
  const joins = own(plan, 'joins');
  const textQuery = own(plan, 'textQuery');
  const result: KnowledgeQueryPlanV1 = {
    version: asNumber(own(plan, 'version')) as 1,
    source: asString(own(plan, 'source')) as 'knowledge-image-v5',
    kind: kind === null ? null : asString(kind),
    filters: filters.map((filter) => {
      const item = asRecord(filter);
      if (own(item, 'op') !== '=') throw new Error('Malformed V5 query history filter.');
      return { field: asString(own(item, 'field')), op: '=' as const, value: scalar(own(item, 'value')) };
    }),
    search: search === null ? null : asString(search),
    limit: asNumber(own(plan, 'limit')),
  };
  if (orderBy !== undefined) {
    const order = asRecord(orderBy);
    result.orderBy = { field: asString(own(order, 'field')), direction: asString(own(order, 'direction')) as 'asc' | 'desc' };
  }
  if (joins !== undefined) {
    if (!isDenseArray(joins)) throw new Error('Malformed V5 query history joins.');
    result.joins = joins.map((join) => {
      const item = asRecord(join);
      const joinKind = own(item, 'kind');
      return { kind: joinKind === null ? null : asString(joinKind), leftField: asString(own(item, 'leftField')), rightField: asString(own(item, 'rightField')) };
    });
  }
  if (textQuery !== undefined) result.textQuery = asTextQuery(textQuery as CborValue | undefined);
  return snapshotPlan(result);
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV1 { const textQuery = asRecord(value as CborValue); const mode = asString(own(textQuery, 'mode')); const rank = asString(own(textQuery, 'rank')); if (mode !== 'all' && mode !== 'any' && mode !== 'partial') throw new Error('Malformed V5 query history text query.'); if (rank !== 'id' && rank !== 'relevance') throw new Error('Malformed V5 query history text query.'); const terms = own(textQuery, 'terms'); if (!isDenseArray(terms)) throw new Error('Malformed V5 query history text query.'); return { mode, rank, terms: terms.map((term) => { const item = asRecord(term); const phrase = own(item, 'phrase'); if (typeof phrase !== 'boolean') throw new Error('Malformed V5 query history text query term.'); const text = asString(own(item, 'text')); if (!text) throw new Error('Malformed V5 query history text query term.'); return { phrase, text }; }) }; }
function snapshotPlan(plan: unknown): KnowledgeQueryPlanV1 {
  if (!isPlainObject(plan)) {
    throw new Error('Malformed V5 query history plan.');
  }
  const version = own(plan, 'version');
  const source = own(plan, 'source');
  const kind = own(plan, 'kind');
  const rawFilters = own(plan, 'filters');
  const search = own(plan, 'search');
  const limit = own(plan, 'limit');
  if (
    version !== 1 ||
    source !== 'knowledge-image-v5' ||
    (kind !== null && typeof kind !== 'string') ||
    !Array.isArray(rawFilters) ||
    (search !== null && typeof search !== 'string') ||
    !isSafeIntegerNoNegZero(limit) ||
    limit < 1 ||
    limit > 1000
  ) {
    throw new Error('Malformed V5 query history plan.');
  }
  const filterCount = rawFilters.length;
  const filters: KnowledgeQueryPlanV1['filters'] = [];
  for (let i = 0; i < filterCount; i += 1) {
    if (rawFilters.length !== filterCount || !hasOwn(rawFilters, i)) throw new Error('Malformed V5 query history filter.');
    const rawFilter = rawFilters[i];
    if (!isPlainObject(rawFilter)) throw new Error('Malformed V5 query history filter.');
    const field = own(rawFilter, 'field');
    const op = own(rawFilter, 'op');
    const value = own(rawFilter, 'value');
    if (typeof field !== 'string' || op !== '=' || !isScalar(value)) throw new Error('Malformed V5 query history filter.');
    filters.push({ field, op: '=', value });
  }
  if (rawFilters.length !== filterCount) throw new Error('Malformed V5 query history filter.');

  const snapshot: KnowledgeQueryPlanV1 = {
    version: 1,
    source: 'knowledge-image-v5',
    kind,
    filters,
    search,
    limit,
  };

  const rawOrderBy = own(plan, 'orderBy');
  if (rawOrderBy !== undefined) {
    if (!isPlainObject(rawOrderBy)) throw new Error('Malformed V5 query history ordering.');
    const field = own(rawOrderBy, 'field');
    const direction = own(rawOrderBy, 'direction');
    if (typeof field !== 'string' || (direction !== 'asc' && direction !== 'desc')) throw new Error('Malformed V5 query history ordering.');
    snapshot.orderBy = { field, direction };
  }

  const rawJoins = own(plan, 'joins');
  if (rawJoins !== undefined) {
    if (!Array.isArray(rawJoins)) throw new Error('Malformed V5 query history joins.');
    const joinCount = rawJoins.length;
    const joins: NonNullable<KnowledgeQueryPlanV1['joins']> = [];
    for (let i = 0; i < joinCount; i += 1) {
      if (rawJoins.length !== joinCount || !hasOwn(rawJoins, i)) throw new Error('Malformed V5 query history joins.');
      const rawJoin = rawJoins[i];
      if (!isPlainObject(rawJoin)) throw new Error('Malformed V5 query history joins.');
      const joinKind = own(rawJoin, 'kind');
      const leftField = own(rawJoin, 'leftField');
      const rightField = own(rawJoin, 'rightField');
      if (typeof leftField !== 'string' || typeof rightField !== 'string' || (joinKind !== null && typeof joinKind !== 'string')) throw new Error('Malformed V5 query history joins.');
      joins.push({ kind: joinKind, leftField, rightField });
    }
    if (rawJoins.length !== joinCount) throw new Error('Malformed V5 query history joins.');
    snapshot.joins = joins;
  }

  const rawTextQuery = own(plan, 'textQuery');
  if (rawTextQuery !== undefined) {
    if (!isPlainObject(rawTextQuery) || search !== null) throw new Error('Malformed V5 query history text query.');
    const mode = own(rawTextQuery, 'mode');
    const rank = own(rawTextQuery, 'rank');
    const rawTerms = own(rawTextQuery, 'terms');
    if ((mode !== 'all' && mode !== 'any' && mode !== 'partial') || (rank !== 'id' && rank !== 'relevance') || !Array.isArray(rawTerms)) throw new Error('Malformed V5 query history text query.');
    const termCount = rawTerms.length;
    const terms: KnowledgeTextQueryV1['terms'] = [];
    for (let i = 0; i < termCount; i += 1) {
      if (rawTerms.length !== termCount || !hasOwn(rawTerms, i)) throw new Error('Malformed V5 query history text query.');
      const rawTerm = rawTerms[i];
      if (!isPlainObject(rawTerm)) throw new Error('Malformed V5 query history text query.');
      const text = own(rawTerm, 'text');
      const phrase = own(rawTerm, 'phrase');
      if (typeof text !== 'string' || text.length === 0 || typeof phrase !== 'boolean') throw new Error('Malformed V5 query history text query.');
      terms.push({ phrase, text });
    }
    if (rawTerms.length !== termCount) throw new Error('Malformed V5 query history text query.');
    snapshot.textQuery = { mode, rank, terms };
  }

  return snapshot;
}

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (Error as unknown as { isError?: (value: unknown) => boolean }).isError;

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) return false;
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    const tag = OBJECT_TO_STRING.call(value);
    if (tag !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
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
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try { DATA_VIEW_BYTE_LENGTH.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  const globals = globalThis as unknown as {
    WeakRef?: { prototype: { deref: () => unknown } };
    FinalizationRegistry?: {
      prototype: { unregister: (token: object) => boolean };
    };
  };
  try { globals.WeakRef!.prototype.deref.call(value); return true; } catch { /* not WeakRef */ }
  try { globals.FinalizationRegistry!.prototype.unregister.call(value, {}); return true; } catch { /* not FinalizationRegistry */ }
  return false;
}

function snapshotUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  if (!TYPED_ARRAY_TAG || !TYPED_ARRAY_BUFFER || !TYPED_ARRAY_BYTE_OFFSET || !TYPED_ARRAY_BYTE_LENGTH) {
    return null;
  }
  try {
    if (TYPED_ARRAY_TAG.call(value) !== 'Uint8Array') return null;
    const buffer = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
    const backingLength =
      typeof SharedArrayBuffer === 'function' && SHARED_ARRAY_BUFFER_BYTE_LENGTH
        ? (() => {
            try {
              return ARRAY_BUFFER_BYTE_LENGTH!.call(buffer) as number;
            } catch {
              return SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(buffer) as number;
            }
          })()
        : (ARRAY_BUFFER_BYTE_LENGTH!.call(buffer) as number);
    if (typeof byteOffset !== 'number' || typeof byteLength !== 'number' || byteOffset + byteLength > backingLength) {
      return null;
    }
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return null;
      } catch {
        // SharedArrayBuffer does not support ArrayBuffer.prototype.detached.
      }
    }
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(view.length);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function isUint8ArrayBrand(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return false;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function scalar(value: unknown): null | boolean | number | string { if (isScalar(value)) return value; throw new Error('Malformed V5 query history scalar.'); }
function isScalar(value: unknown): value is null | boolean | number | string { return value === null || typeof value === 'boolean' || isSafeIntegerNoNegZero(value) || typeof value === 'string'; }
function hasOwn(record: object, key: PropertyKey): boolean { return HAS_OWN.call(record, key); }
function own(record: object, key: string): unknown { return hasOwn(record, key) ? (record as Record<string, unknown>)[key] : undefined; }
function isPlainObject(value: unknown): value is Record<string, unknown> {
  try { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const proto = Object.getPrototypeOf(value); if (proto !== Object.prototype && proto !== null) return false; return !hasExoticBrand(value); 
  } catch {
    return false;
  }
}
function isDenseArray(value: unknown): value is unknown[] { if (!Array.isArray(value)) return false; for (let i = 0; i < value.length; i += 1) { if (!hasOwn(value, i)) return false; } return true; }
function isSafeIntegerNoNegZero(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0); }
function isNonNegativeSafeInteger(value: unknown): value is number { return isSafeIntegerNoNegZero(value) && value >= 0; }
function normalizeCbor(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeCbor); if (value && typeof value === 'object' && !isUint8ArrayBrand(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeCbor(item)])) as unknown as CborValue; return value; }
function asRecord(value: unknown): Record<string, CborValue> { if (!isPlainObject(value)) throw new Error('Malformed V5 query history record.'); return value as Record<string, CborValue>; }
function asString(value: unknown): string { if (typeof value !== 'string') throw new Error('Malformed V5 query history text.'); return value; }
function asNumber(value: unknown): number { if (!isSafeIntegerNoNegZero(value)) throw new Error('Malformed V5 query history integer.'); return value; }
function asDigest(value: unknown): Digest { const digest = asString(value); try { digestBytes(digest); return digest; } catch { throw new Error('Malformed V5 query history digest.'); } }
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function validateAt(at: number): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 query history time must be a non-negative safe integer.'); }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { if (left.length !== right.length) return false; for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false; return true; }
