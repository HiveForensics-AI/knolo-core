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
  const verifiedHistory = snapshotAndVerifyHistory(history);
  validateAt(at);
  if (!isPlainObject(result))
    throw new Error('Malformed V5 query result for history.');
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
  const plan = snapshotAndValidatePlan(rawPlan);
  const expectedPlanRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  if (planRoot !== expectedPlanRoot)
    throw new Error('V5 query history plan root mismatch.');
  const previous = verifiedHistory.entries[verifiedHistory.entries.length - 1];
  if (previous && at < previous.at)
    throw new Error('V5 query history time cannot move backwards.');
  const body = {
    at,
    plan,
    planRoot,
    resultRoot,
    sequence: verifiedHistory.entries.length + 1,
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
  return rebuild({ version: 1, entries: [...verifiedHistory.entries, entry] });
}

export function verifyKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1
): void {
  snapshotAndVerifyHistory(history);
}

function snapshotAndVerifyHistory(
  history: KnowledgeQueryHistoryV1
): KnowledgeQueryHistoryV1 {
  if (!isPlainObject(history)) throw new Error('Malformed V5 query history.');
  assertOnlyKeys(history, HISTORY_KEYS, 'Malformed V5 query history.');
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
    if (!hasOwn(rawEntries, index))
      throw new Error('Malformed V5 query history entry.');
    const rawEntry = rawEntries[index];
    if (rawEntries.length !== entryCount)
      throw new Error('Malformed V5 query history entry.');
    if (!isPlainObject(rawEntry))
      throw new Error('Malformed V5 query history entry.');
    assertOnlyKeys(rawEntry, ENTRY_KEYS, 'Malformed V5 query history entry.');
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
    const plan = snapshotAndValidatePlan(rawPlan);
    if (
      digestDomain(
        'query-plan',
        canonicalCbor(plan as unknown as CborValue)
      ) !== planRoot
    )
      throw new Error('V5 query history plan root mismatch.');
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
    )
      throw new Error('V5 query history entry root mismatch.');
    entries.push({ ...body, entryRoot });
    previousAt = at;
  }
  const verified: KnowledgeQueryHistoryV1 = {
    version: 1,
    entries,
    historyRoot,
  };
  if (historyRoot !== computeHistoryRoot(verified))
    throw new Error('V5 query history root mismatch.');
  return verified;
}

export function serializeKnowledgeQueryHistoryV1(
  history: KnowledgeQueryHistoryV1
): Uint8Array {
  const verified = snapshotAndVerifyHistory(history);
  return canonicalCbor(historyToCbor(verified));
}

export function deserializeKnowledgeQueryHistoryV1(
  bytes: Uint8Array
): KnowledgeQueryHistoryV1 {
  if (!(bytes instanceof Uint8Array))
    throw new Error('Malformed V5 query history bytes: expected Uint8Array.');
  const value = normalizeCbor(decodeCanonicalCbor(bytes));
  const record = asRecord(value);
  assertOnlyKeys(record, HISTORY_KEYS, 'Malformed V5 query history.');
  const entriesValue = own(record, 'entries');
  if (!isDenseArray(entriesValue))
    throw new Error('Malformed V5 query history entries.');
  const history: KnowledgeQueryHistoryV1 = {
    version: asNumber(own(record, 'version')) as 1,
    entries: entriesValue.map(asEntry),
    historyRoot: asDigest(own(record, 'historyRoot')),
  };
  verifyKnowledgeQueryHistoryV5(history);
  return history;
}

const HISTORY_KEYS = new Set(['version', 'entries', 'historyRoot']);
const ENTRY_KEYS = new Set([
  'version',
  'sequence',
  'at',
  'stateRoot',
  'plan',
  'planRoot',
  'resultRoot',
  'entryRoot',
]);
const PLAN_KEYS = new Set([
  'version',
  'source',
  'kind',
  'filters',
  'search',
  'limit',
  'orderBy',
  'joins',
  'textQuery',
]);
const FILTER_KEYS = new Set(['field', 'op', 'value']);
const ORDER_BY_KEYS = new Set(['field', 'direction']);
const JOIN_KEYS = new Set(['kind', 'leftField', 'rightField']);
const TEXT_QUERY_KEYS = new Set(['mode', 'rank', 'terms']);
const TEXT_TERM_KEYS = new Set(['phrase', 'text']);

function assertOnlyKeys(
  record: Record<string, unknown>,
  allowed: Set<string>,
  message: string
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) throw new Error(message);
  }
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
  assertOnlyKeys(entry, ENTRY_KEYS, 'Malformed V5 query history entry.');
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
  assertOnlyKeys(plan, PLAN_KEYS, 'Malformed V5 query history plan.');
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
      assertOnlyKeys(item, FILTER_KEYS, 'Malformed V5 query history filter.');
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
  if (hasOwn(plan, 'orderBy') && own(plan, 'orderBy') !== undefined) {
    const order = asRecord(own(plan, 'orderBy'));
    assertOnlyKeys(
      order,
      ORDER_BY_KEYS,
      'Malformed V5 query history ordering.'
    );
    result.orderBy = {
      field: asString(own(order, 'field')),
      direction: asString(own(order, 'direction')) as 'asc' | 'desc',
    };
  }
  if (hasOwn(plan, 'joins') && own(plan, 'joins') !== undefined) {
    const joins = own(plan, 'joins');
    if (!isDenseArray(joins))
      throw new Error('Malformed V5 query history joins.');
    result.joins = joins.map((join) => {
      const item = asRecord(join);
      assertOnlyKeys(item, JOIN_KEYS, 'Malformed V5 query history joins.');
      const joinKind = own(item, 'kind');
      return {
        kind: joinKind === null ? null : asString(joinKind),
        leftField: asString(own(item, 'leftField')),
        rightField: asString(own(item, 'rightField')),
      };
    });
  }
  if (hasOwn(plan, 'textQuery') && own(plan, 'textQuery') !== undefined)
    result.textQuery = asTextQuery(
      own(plan, 'textQuery') as CborValue | undefined
    );
  return snapshotAndValidatePlan(result);
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV1 {
  const textQuery = asRecord(value as CborValue);
  assertOnlyKeys(
    textQuery,
    TEXT_QUERY_KEYS,
    'Malformed V5 query history text query.'
  );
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
      assertOnlyKeys(
        item,
        TEXT_TERM_KEYS,
        'Malformed V5 query history text query term.'
      );
      const phrase = own(item, 'phrase');
      if (typeof phrase !== 'boolean')
        throw new Error('Malformed V5 query history text query term.');
      const text = asString(own(item, 'text'));
      if (!text) throw new Error('Malformed V5 query history text query term.');
      return { phrase, text };
    }),
  };
}
function snapshotAndValidatePlan(rawPlan: unknown): KnowledgeQueryPlanV1 {
  if (!isPlainObject(rawPlan))
    throw new Error('Malformed V5 query history plan.');
  assertOnlyKeys(rawPlan, PLAN_KEYS, 'Malformed V5 query history plan.');
  const version = own(rawPlan, 'version');
  const source = own(rawPlan, 'source');
  const kind = own(rawPlan, 'kind');
  const rawFilters = own(rawPlan, 'filters');
  const search = own(rawPlan, 'search');
  const limit = own(rawPlan, 'limit');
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
  const filterLen = rawFilters.length;
  const filters: KnowledgeQueryPlanV1['filters'] = [];
  for (let i = 0; i < filterLen; i += 1) {
    if (!hasOwn(rawFilters, i))
      throw new Error('Malformed V5 query history filter.');
    const rawFilter = rawFilters[i];
    if (rawFilters.length !== filterLen)
      throw new Error('Malformed V5 query history filter.');
    if (!isPlainObject(rawFilter))
      throw new Error('Malformed V5 query history filter.');
    assertOnlyKeys(
      rawFilter,
      FILTER_KEYS,
      'Malformed V5 query history filter.'
    );
    const field = own(rawFilter, 'field');
    const op = own(rawFilter, 'op');
    const value = own(rawFilter, 'value');
    if (typeof field !== 'string' || op !== '=' || !isScalar(value))
      throw new Error('Malformed V5 query history filter.');
    filters.push({ field, op: '=', value });
  }
  const out: KnowledgeQueryPlanV1 = {
    version: 1,
    source: 'knowledge-image-v5',
    kind,
    filters,
    search,
    limit,
  };
  const rawOrderBy = own(rawPlan, 'orderBy');
  if (rawOrderBy !== undefined) {
    if (!isPlainObject(rawOrderBy))
      throw new Error('Malformed V5 query history ordering.');
    assertOnlyKeys(
      rawOrderBy,
      ORDER_BY_KEYS,
      'Malformed V5 query history ordering.'
    );
    const field = own(rawOrderBy, 'field');
    const direction = own(rawOrderBy, 'direction');
    if (
      typeof field !== 'string' ||
      (direction !== 'asc' && direction !== 'desc')
    )
      throw new Error('Malformed V5 query history ordering.');
    out.orderBy = { field, direction };
  }
  const rawJoins = own(rawPlan, 'joins');
  if (rawJoins !== undefined) {
    if (!Array.isArray(rawJoins))
      throw new Error('Malformed V5 query history joins.');
    const joinLen = rawJoins.length;
    const joins: NonNullable<KnowledgeQueryPlanV1['joins']> = [];
    for (let i = 0; i < joinLen; i += 1) {
      if (!hasOwn(rawJoins, i))
        throw new Error('Malformed V5 query history joins.');
      const rawJoin = rawJoins[i];
      if (rawJoins.length !== joinLen)
        throw new Error('Malformed V5 query history joins.');
      if (!isPlainObject(rawJoin))
        throw new Error('Malformed V5 query history joins.');
      assertOnlyKeys(rawJoin, JOIN_KEYS, 'Malformed V5 query history joins.');
      const leftField = own(rawJoin, 'leftField');
      const rightField = own(rawJoin, 'rightField');
      const joinKind = own(rawJoin, 'kind');
      if (
        typeof leftField !== 'string' ||
        typeof rightField !== 'string' ||
        (joinKind !== null && typeof joinKind !== 'string')
      )
        throw new Error('Malformed V5 query history joins.');
      joins.push({ kind: joinKind, leftField, rightField });
    }
    out.joins = joins;
  }
  const rawTextQuery = own(rawPlan, 'textQuery');
  if (rawTextQuery !== undefined) {
    if (!isPlainObject(rawTextQuery))
      throw new Error('Malformed V5 query history text query.');
    assertOnlyKeys(
      rawTextQuery,
      TEXT_QUERY_KEYS,
      'Malformed V5 query history text query.'
    );
    const mode = own(rawTextQuery, 'mode');
    const rank = own(rawTextQuery, 'rank');
    const rawTerms = own(rawTextQuery, 'terms');
    if (
      search !== null ||
      (mode !== 'all' && mode !== 'any' && mode !== 'partial') ||
      (rank !== 'id' && rank !== 'relevance') ||
      !Array.isArray(rawTerms)
    )
      throw new Error('Malformed V5 query history text query.');
    const termLen = rawTerms.length;
    const terms: KnowledgeTextQueryV1['terms'] = [];
    for (let i = 0; i < termLen; i += 1) {
      if (!hasOwn(rawTerms, i))
        throw new Error('Malformed V5 query history text query.');
      const rawTerm = rawTerms[i];
      if (rawTerms.length !== termLen)
        throw new Error('Malformed V5 query history text query.');
      if (!isPlainObject(rawTerm))
        throw new Error('Malformed V5 query history text query.');
      assertOnlyKeys(
        rawTerm,
        TEXT_TERM_KEYS,
        'Malformed V5 query history text query.'
      );
      const text = own(rawTerm, 'text');
      const phrase = own(rawTerm, 'phrase');
      if (
        typeof text !== 'string' ||
        text.length === 0 ||
        typeof phrase !== 'boolean'
      )
        throw new Error('Malformed V5 query history text query.');
      terms.push({ phrase, text });
    }
    out.textQuery = { mode, rank, terms };
  }
  return out;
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
    value instanceof Uint8Array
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
  if (value && typeof value === 'object' && !(value instanceof Uint8Array)) {
    const out = Object.create(null) as Record<string, CborValue>;
    for (const [key, item] of Object.entries(value)) {
      Object.defineProperty(out, key, {
        value: normalizeCbor(item),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out as unknown as CborValue;
  }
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
