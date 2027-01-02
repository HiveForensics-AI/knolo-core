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
  verifyKnowledgeQueryHistoryV5(history);
  return rebuild({ version: 1, entries: [...history.entries, createEntry(history, result, at)] });
}

/**
 * Internal. Appends to a history that was verified before and that nobody but
 * the caller can reach, such as the one a durable store holds. Only the new
 * entry is checked. It is read back from its canonical bytes, so it shares no
 * object with `result`.
 */
export function appendToOwnedKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1,
  result: KnowledgeQueryResultV1,
  at: number
): KnowledgeQueryHistoryV1 {
  const bytes = canonicalCbor(entryToCbor(createEntry(history, result, at)));
  const entry = asEntry(normalizeCbor(decodeCanonicalCbor(bytes)));
  // Reading drops plan fields that the format does not know, and a getter in
  // `result` can answer differently on each read. So check what was read back.
  verifyEntryRoots(entry);
  return rebuild({ version: 1, entries: [...history.entries, entry] });
}

function createEntry(history: KnowledgeQueryHistoryV1, result: KnowledgeQueryResultV1, at: number): KnowledgeQueryHistoryEntryV1 {
  validateAt(at);
  if (
    !isPlainObject(result) ||
    own(result, 'version') !== 1 ||
    !isDigest(own(result, 'stateRoot')) ||
    !isDigest(own(result, 'planRoot')) ||
    !isDigest(own(result, 'resultRoot')) ||
    !hasOwn(result, 'plan')
  ) {
    throw new Error('Malformed V5 query result for history.');
  }
  const plan = own(result, 'plan') as KnowledgeQueryPlanV1;
  validatePlan(plan);
  const expectedPlanRoot = digestDomain('query-plan', canonicalCbor(plan as unknown as CborValue));
  if (result.planRoot !== expectedPlanRoot) throw new Error('V5 query history plan root mismatch.');
  const previous = history.entries[history.entries.length - 1];
  if (previous && at < previous.at) throw new Error('V5 query history time cannot move backwards.');
  const body = { at, plan, planRoot: result.planRoot, resultRoot: result.resultRoot, sequence: history.entries.length + 1, stateRoot: result.stateRoot, version: 1 as const };
  return { ...body, entryRoot: digestDomain('query-history-entry', canonicalCbor(body as unknown as CborValue)) };
}

export function verifyKnowledgeQueryHistoryV5(history: KnowledgeQueryHistoryV1): void {
  if (
    !isPlainObject(history) ||
    own(history, 'version') !== 1 ||
    !Array.isArray(own(history, 'entries')) ||
    !isDigest(own(history, 'historyRoot'))
  ) {
    throw new Error('Malformed V5 query history.');
  }
  const entries = history.entries;
  let previousAt = 0;
  for (let index = 0; index < entries.length; index += 1) {
    if (!hasOwn(entries, index)) throw new Error('Malformed V5 query history entry.');
    const entry = entries[index];
    if (
      !isPlainObject(entry) ||
      own(entry, 'version') !== 1 ||
      !isSafeIntegerNoNegZero(own(entry, 'sequence')) ||
      entry.sequence !== index + 1 ||
      !isNonNegativeSafeInteger(own(entry, 'at')) ||
      entry.at < previousAt ||
      !isDigest(own(entry, 'stateRoot')) ||
      !isDigest(own(entry, 'planRoot')) ||
      !isDigest(own(entry, 'resultRoot')) ||
      !isDigest(own(entry, 'entryRoot')) ||
      !hasOwn(entry, 'plan')
    ) {
      throw new Error('Malformed V5 query history entry.');
    }
    validatePlan(entry.plan);
    verifyEntryRoots(entry);
    previousAt = entry.at;
  }
  if (history.historyRoot !== computeHistoryRoot(history)) throw new Error('V5 query history root mismatch.');
}

function verifyEntryRoots(entry: KnowledgeQueryHistoryEntryV1): void {
  if (digestDomain('query-plan', canonicalCbor(entry.plan as unknown as CborValue)) !== entry.planRoot) throw new Error('V5 query history plan root mismatch.');
  const body = { at: entry.at, plan: entry.plan, planRoot: entry.planRoot, resultRoot: entry.resultRoot, sequence: entry.sequence, stateRoot: entry.stateRoot, version: 1 as const };
  if (digestDomain('query-history-entry', canonicalCbor(body as unknown as CborValue)) !== entry.entryRoot) throw new Error('V5 query history entry root mismatch.');
}

export function serializeKnowledgeQueryHistoryV1(history: KnowledgeQueryHistoryV1): Uint8Array {
  verifyKnowledgeQueryHistoryV5(history);
  return encodeOwnedKnowledgeQueryHistoryV1(history);
}

/** Internal. The bytes of a history that was verified before and that nobody but the caller can reach. */
export function encodeOwnedKnowledgeQueryHistoryV1(
  history: KnowledgeQueryHistoryV1
): Uint8Array {
  return canonicalCbor(historyToCbor(history));
}

export function deserializeKnowledgeQueryHistoryV1(bytes: Uint8Array): KnowledgeQueryHistoryV1 {
  if (!(bytes instanceof Uint8Array)) throw new Error('Malformed V5 query history bytes: expected Uint8Array.');
  const value = normalizeCbor(decodeCanonicalCbor(bytes));
  const record = asRecord(value);
  const entriesValue = own(record, 'entries');
  if (!isDenseArray(entriesValue)) throw new Error('Malformed V5 query history entries.');
  const history: KnowledgeQueryHistoryV1 = { version: asNumber(own(record, 'version')) as 1, entries: entriesValue.map(asEntry), historyRoot: asDigest(own(record, 'historyRoot')) };
  verifyKnowledgeQueryHistoryV5(history);
  if (!bytesEqual(encodeOwnedKnowledgeQueryHistoryV1(history), bytes)) throw new Error('Non-canonical V5 query history.');
  return history;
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
  if (own(plan, 'orderBy') !== undefined) {
    const order = asRecord(own(plan, 'orderBy'));
    result.orderBy = { field: asString(own(order, 'field')), direction: asString(own(order, 'direction')) as 'asc' | 'desc' };
  }
  if (own(plan, 'joins') !== undefined) {
    const joins = own(plan, 'joins');
    if (!isDenseArray(joins)) throw new Error('Malformed V5 query history joins.');
    result.joins = joins.map((join) => {
      const item = asRecord(join);
      const joinKind = own(item, 'kind');
      return { kind: joinKind === null ? null : asString(joinKind), leftField: asString(own(item, 'leftField')), rightField: asString(own(item, 'rightField')) };
    });
  }
  if (own(plan, 'textQuery') !== undefined) result.textQuery = asTextQuery(own(plan, 'textQuery') as CborValue | undefined);
  validatePlan(result);
  return result;
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV1 { const textQuery = asRecord(value as CborValue); const mode = asString(own(textQuery, 'mode')); const rank = asString(own(textQuery, 'rank')); if (mode !== 'all' && mode !== 'any' && mode !== 'partial') throw new Error('Malformed V5 query history text query.'); if (rank !== 'id' && rank !== 'relevance') throw new Error('Malformed V5 query history text query.'); const terms = own(textQuery, 'terms'); if (!isDenseArray(terms)) throw new Error('Malformed V5 query history text query.'); return { mode, rank, terms: terms.map((term) => { const item = asRecord(term); const phrase = own(item, 'phrase'); if (typeof phrase !== 'boolean') throw new Error('Malformed V5 query history text query term.'); const text = asString(own(item, 'text')); if (!text) throw new Error('Malformed V5 query history text query term.'); return { phrase, text }; }) }; }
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
    if (!hasOwn(plan.filters, i)) throw new Error('Malformed V5 query history filter.');
    const filter = plan.filters[i];
    if (!isPlainObject(filter) || typeof own(filter, 'field') !== 'string' || own(filter, 'op') !== '=' || !isScalar(own(filter, 'value'))) throw new Error('Malformed V5 query history filter.');
  }
  const orderBy = own(plan, 'orderBy');
  if (orderBy !== undefined) {
    if (!isPlainObject(orderBy) || typeof own(orderBy, 'field') !== 'string' || (own(orderBy, 'direction') !== 'asc' && own(orderBy, 'direction') !== 'desc')) throw new Error('Malformed V5 query history ordering.');
  }
  const joins = own(plan, 'joins');
  if (joins !== undefined) {
    if (!Array.isArray(joins)) throw new Error('Malformed V5 query history joins.');
    for (let i = 0; i < joins.length; i += 1) {
      if (!hasOwn(joins, i)) throw new Error('Malformed V5 query history joins.');
      const join = joins[i];
      if (!isPlainObject(join) || typeof own(join, 'leftField') !== 'string' || typeof own(join, 'rightField') !== 'string' || (own(join, 'kind') !== null && typeof own(join, 'kind') !== 'string')) throw new Error('Malformed V5 query history joins.');
    }
  }
  const textQuery = own(plan, 'textQuery');
  if (textQuery !== undefined) {
    if (!isPlainObject(textQuery) || plan.search !== null || (own(textQuery, 'mode') !== 'all' && own(textQuery, 'mode') !== 'any' && own(textQuery, 'mode') !== 'partial') || (own(textQuery, 'rank') !== 'id' && own(textQuery, 'rank') !== 'relevance') || !Array.isArray(own(textQuery, 'terms'))) throw new Error('Malformed V5 query history text query.');
    const terms = textQuery.terms as unknown[];
    for (let i = 0; i < terms.length; i += 1) {
      if (!hasOwn(terms, i)) throw new Error('Malformed V5 query history text query.');
      const term = terms[i];
      if (!isPlainObject(term) || typeof own(term, 'text') !== 'string' || (own(term, 'text') as string).length === 0 || typeof own(term, 'phrase') !== 'boolean') throw new Error('Malformed V5 query history text query.');
    }
  }
}
function scalar(value: unknown): null | boolean | number | string { if (isScalar(value)) return value; throw new Error('Malformed V5 query history scalar.'); }
function isScalar(value: unknown): value is null | boolean | number | string { return value === null || typeof value === 'boolean' || isSafeIntegerNoNegZero(value) || typeof value === 'string'; }
function hasOwn(record: object, key: PropertyKey): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
function own(record: object, key: string): unknown { return hasOwn(record, key) ? (record as Record<string, unknown>)[key] : undefined; }
function isPlainObject(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) return false; const proto = Object.getPrototypeOf(value); return proto === Object.prototype || proto === null; }
function isDenseArray(value: unknown): value is unknown[] { if (!Array.isArray(value)) return false; for (let i = 0; i < value.length; i += 1) { if (!hasOwn(value, i)) return false; } return true; }
function isSafeIntegerNoNegZero(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0); }
function isNonNegativeSafeInteger(value: unknown): value is number { return isSafeIntegerNoNegZero(value) && value >= 0; }
function normalizeCbor(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeCbor); if (value && typeof value === 'object' && !(value instanceof Uint8Array)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeCbor(item)])) as unknown as CborValue; return value; }
function asRecord(value: unknown): Record<string, CborValue> { if (!isPlainObject(value)) throw new Error('Malformed V5 query history record.'); return value as Record<string, CborValue>; }
function asString(value: unknown): string { if (typeof value !== 'string') throw new Error('Malformed V5 query history text.'); return value; }
function asNumber(value: unknown): number { if (!isSafeIntegerNoNegZero(value)) throw new Error('Malformed V5 query history integer.'); return value; }
function asDigest(value: unknown): Digest { const digest = asString(value); try { digestBytes(digest); return digest; } catch { throw new Error('Malformed V5 query history digest.'); } }
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function validateAt(at: number): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 query history time must be a non-negative safe integer.'); }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { if (left.length !== right.length) return false; for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false; return true; }
