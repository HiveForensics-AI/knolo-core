import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  assertCanonicalV2PlanV1,
  defineDataV1,
  planVersionForTextQueryV1,
  snapshotPlanV1,
  snapshotRecordOnceV1,
  textQueryViolationV1,
  type KnowledgeQueryPlanV5,
  type KnowledgeQueryResultV5,
  type KnowledgeTextQueryV5,
} from './knowledge_query_v5.js';

// References to built-ins taken when the module loads, as in
// knowledge_query_v5.ts. The built-ins are assumed not polluted (see the
// threat model there); this is a convention, not a defence.
const arrayIsArray = Array.isArray;
const reflectOwnKeys = Reflect.ownKeys;
const numberIsSafeInteger = Number.isSafeInteger;
const hasOwnPropertyV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;

export type KnowledgeQueryHistoryEntryV1 = {
  version: 1;
  sequence: number;
  at: number;
  stateRoot: Digest;
  plan: KnowledgeQueryPlanV5;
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
  result: KnowledgeQueryResultV5,
  at: number
): KnowledgeQueryHistoryV1 {
  const verified = snapshotHistory(history);
  validateAt(at);
  // The result is read once, through descriptors: version, plan, stateRoot,
  // planRoot and resultRoot are taken from that copy, so the roots that are
  // checked are the roots that are recorded.
  const snapshot = snapshotRecordOnceV1(
    result,
    'Malformed V5 query result for history.',
    { role: 'result', planMalformed: 'Malformed V5 query history plan.' }
  ) as unknown as KnowledgeQueryResultV5 | undefined;
  if (
    !snapshot ||
    snapshot.version !== 1 ||
    !isDigest(snapshot.stateRoot) ||
    !isDigest(snapshot.planRoot) ||
    !isDigest(snapshot.resultRoot)
  )
    throw new Error('Malformed V5 query result for history.');
  const plan = validatePlan(snapshot.plan);
  const expectedPlanRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  if (snapshot.planRoot !== expectedPlanRoot)
    throw new Error('V5 query history plan root mismatch.');
  // An empty history has no previous entry: index -1 is never read.
  const count = verified.entries.length;
  const previous = count === 0 ? undefined : verified.entries[count - 1];
  if (previous && at < previous.at)
    throw new Error('V5 query history time cannot move backwards.');
  const body = {
    at,
    plan,
    planRoot: snapshot.planRoot,
    resultRoot: snapshot.resultRoot,
    sequence: verified.entries.length + 1,
    stateRoot: snapshot.stateRoot,
    version: 1 as const,
  };
  const entry: KnowledgeQueryHistoryEntryV1 = {
    ...body,
    entryRoot: digestDomain(
      'query-history-entry',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
  // The returned history is snapshotted like any history that is verified,
  // so the object-reference budget (and every other snapshot rule) applies
  // to the final history too: extra entry fields kept from the input can
  // put an input history exactly at the budget, and the new entry would
  // push the result over it. Every history returned here therefore passes
  // verifyKnowledgeQueryHistoryV5, or the append fails.
  return snapshotHistory(
    rebuild({ version: 1, entries: [...verified.entries, entry] })
  );
}

export function verifyKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1
): void {
  snapshotHistory(history);
}

// Every field of the history and of each entry is read once, through its
// descriptor, and an accessor, a symbol key or a non-plain object is rejected
// without being called. Each entry plan is a snapshot (see snapshotPlanV1), so
// the roots that are checked are the roots of the plans that are returned,
// serialized or appended to.

function snapshotHistory(
  history: KnowledgeQueryHistoryV1
): KnowledgeQueryHistoryV1 {
  const malformed = 'Malformed V5 query history.';
  // One snapshot of the history, taken before any other read. A hole in the
  // entries array is kept in the copy and reported below, where main reports
  // it, after the history envelope is checked.
  const top = snapshotRecordOnceV1(history, malformed, {
    role: 'history',
    planMalformed: 'Malformed V5 query history plan.',
  }) as unknown as KnowledgeQueryHistoryV1 | undefined;
  if (!top || typeof top !== 'object') throw new Error(malformed);
  const version = top.version;
  const entriesInput = top.entries;
  const historyRoot = top.historyRoot;
  if (version !== 1 || !arrayIsArray(entriesInput) || !isDigest(historyRoot))
    throw new Error(malformed);
  let previousAt = -1;
  const entries: KnowledgeQueryHistoryEntryV1[] = [];
  const count = entriesInput.length;
  // The snapshot copy is an ordinary array whose holes are absent indices.
  // Walking its own keys, not its length, keeps this bounded when a Proxy
  // reported a huge length and no index.
  const entryKeys = reflectOwnKeys(entriesInput);
  const present =
    entryKeys[entryKeys.length - 1] === 'length'
      ? entryKeys.length - 1
      : entryKeys.length;
  for (let index = 0; index < count; index++) {
    // main (#1230) reports a hole in the entries array as an entry error.
    if (index >= present || entryKeys[index] !== `${index}`) {
      if (index >= present || !hasOwnPropertyV1(entriesInput, `${index}`))
        throw new Error('Malformed V5 query history entry.');
    }
    const source = entriesInput[index];
    // An entry must be a record: the copy of an array keeps Array.prototype,
    // so reading an entry field from it could consult that prototype.
    if (!isPlainRecord(source))
      throw new Error('Malformed V5 query history entry.');
    const entry = {
      version: source.version,
      sequence: source.sequence,
      at: source.at,
      stateRoot: source.stateRoot,
      planRoot: source.planRoot,
      resultRoot: source.resultRoot,
      entryRoot: source.entryRoot,
    };
    if (
      entry.version !== 1 ||
      entry.sequence !== index + 1 ||
      !numberIsSafeInteger(entry.at) ||
      Object.is(entry.at, -0) ||
      entry.at < previousAt ||
      !isDigest(entry.stateRoot) ||
      !isDigest(entry.planRoot) ||
      !isDigest(entry.resultRoot) ||
      !isDigest(entry.entryRoot)
    )
      throw new Error('Malformed V5 query history entry.');
    const plan = validatePlan(source.plan);
    if (
      digestDomain(
        'query-plan',
        canonicalCbor(plan as unknown as CborValue)
      ) !== entry.planRoot
    )
      throw new Error('V5 query history plan root mismatch.');
    const body = {
      at: entry.at,
      plan,
      planRoot: entry.planRoot,
      resultRoot: entry.resultRoot,
      sequence: entry.sequence,
      stateRoot: entry.stateRoot,
      version: 1 as const,
    };
    if (
      digestDomain(
        'query-history-entry',
        canonicalCbor(body as unknown as CborValue)
      ) !== entry.entryRoot
    )
      throw new Error('V5 query history entry root mismatch.');
    previousAt = entry.at;
    // Written by index with defineProperty. Other own fields of the entry are
    // kept, as on
    // main (whose append spreads each entry): they come from the snapshot,
    // and the roots never cover them.
    defineDataV1(
      entries,
      `${index}`,
      { ...source, ...entry, version: 1, plan },
      true
    );
  }
  const snapshot: KnowledgeQueryHistoryV1 = {
    version: 1,
    entries,
    historyRoot,
  };
  if (historyRoot !== computeHistoryRoot(snapshot))
    throw new Error('V5 query history root mismatch.');
  return snapshot;
}

export function serializeKnowledgeQueryHistoryV1(
  history: KnowledgeQueryHistoryV1
): Uint8Array {
  return canonicalCbor(historyToCbor(snapshotHistory(history)));
}

// The input is bytes. Everything read below is this module's own data:
// decodeCanonicalCbor builds plain records (own fields defined with
// defineProperty) and arrays, and normalizeCbor copies them with
// Object.fromEntries, which also defines own fields, so a "__proto__" key in
// the bytes stays an own field. No caller object, accessor or Proxy can reach
// asEntry or asPlan. A field a plan omits is an ordinary missing property, as
// on main; under the threat model Object.prototype holds no such field. The
// result is then snapshotted (snapshotHistory): planRoot, entryRoot and
// historyRoot are recomputed, while stateRoot and resultRoot are only
// validated as digests (they are bound into entryRoot, not replayed).
export function deserializeKnowledgeQueryHistoryV1(
  bytes: Uint8Array
): KnowledgeQueryHistoryV1 {
  const value = normalizeCbor(decodeCanonicalCbor(bytes));
  const record = asRecord(value);
  const entriesValue = record.entries;
  if (!Array.isArray(entriesValue))
    throw new Error('Malformed V5 query history entries.');
  const history: KnowledgeQueryHistoryV1 = {
    version: asNumber(record.version) as 1,
    entries: entriesValue.map(asEntry),
    historyRoot: asDigest(record.historyRoot),
  };
  return snapshotHistory(history);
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
function asEntry(value: CborValue): KnowledgeQueryHistoryEntryV1 {
  const entry = asRecord(value);
  return {
    version: asNumber(entry.version) as 1,
    sequence: asNumber(entry.sequence),
    at: asNumber(entry.at),
    stateRoot: asDigest(entry.stateRoot),
    plan: asPlan(entry.plan),
    planRoot: asDigest(entry.planRoot),
    resultRoot: asDigest(entry.resultRoot),
    entryRoot: asDigest(entry.entryRoot),
  };
}
function asPlan(value: CborValue | undefined): KnowledgeQueryPlanV5 {
  const plan = asRecord(value as CborValue);
  // Fields are read as own fields, as on main (#1230).
  const own = (key: string): CborValue | undefined =>
    hasOwnPropertyV1(plan, key) ? plan[key] : undefined;
  const filters = own('filters');
  if (!Array.isArray(filters))
    throw new Error('Malformed V5 query history plan filters.');
  const rawVersion = asNumber(own('version'));
  if (
    rawVersion === 2 &&
    hasKeyOutside(plan, [
      'version',
      'source',
      'kind',
      'filters',
      'search',
      'limit',
      'orderBy',
      'joins',
      'textQuery',
    ])
  )
    throw new Error('Malformed V5 version 2 query plan: unknown key.');
  const result: Record<string, unknown> = {
    version: rawVersion as 1 | 2,
    source: asString(own('source')) as 'knowledge-image-v5',
    kind: own('kind') === null ? null : asString(own('kind')),
    filters: filters.map((filter) => {
      const item = asRecord(filter);
      const ownItem = (key: string): CborValue | undefined =>
        hasOwnPropertyV1(item, key) ? item[key] : undefined;
      if (
        rawVersion === 2 &&
        hasKeyOutside(item, ['field', 'op', 'value'])
      )
        throw new Error('Malformed V5 version 2 query filter.');
      if (ownItem('op') !== '=')
        throw new Error('Malformed V5 query history filter.');
      return {
        field: asString(ownItem('field')),
        op: '=' as const,
        value: scalar(ownItem('value')),
      };
    }),
    search: own('search') === null ? null : asString(own('search')),
    limit: asNumber(own('limit')),
  };
  // orderBy: null is not a record, as on main (#1230).
  if (own('orderBy') !== undefined) {
    const rawOrder = asRecord(own('orderBy') as CborValue);
    if (rawVersion === 2 && hasKeyOutside(rawOrder, ['field', 'direction']))
      throw new Error('Malformed V5 version 2 query plan ordering.');
    result.orderBy = asOrder(rawOrder);
  }
  const joins = own('joins');
  if (joins !== undefined) {
    result.joins = asJoinList(joins).map((join) => {
      const item = asRecord(join);
      if (
        rawVersion === 2 &&
        hasKeyOutside(item, ['kind', 'leftField', 'rightField'])
      )
        throw new Error('Malformed V5 version 2 query plan join.');
      const ownItem = (key: string): CborValue | undefined =>
        hasOwnPropertyV1(item, key) ? item[key] : undefined;
      return {
        kind: ownItem('kind') === null ? null : asString(ownItem('kind')),
        leftField: asString(ownItem('leftField')),
        rightField: asString(ownItem('rightField')),
      };
    });
  }
  if (own('textQuery') !== undefined)
    result.textQuery = asTextQuery(own('textQuery'));
  const typed = result as unknown as KnowledgeQueryPlanV5;
  validatePlan(typed);
  return typed;
}
function asJoinList(value: CborValue): CborValue[] {
  if (!Array.isArray(value))
    throw new Error('Malformed V5 query history joins.');
  return value;
}
function asOrder(value: CborValue): {
  field: string;
  direction: 'asc' | 'desc';
} {
  const order = asRecord(value);
  const own = (key: string): CborValue | undefined =>
    hasOwnPropertyV1(order, key) ? order[key] : undefined;
  return {
    field: asString(own('field')),
    direction: asString(own('direction')) as 'asc' | 'desc',
  };
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV5 {
  const textQuery = asRecord(value as CborValue);
  const own = (key: string): CborValue | undefined =>
    hasOwnPropertyV1(textQuery, key) ? textQuery[key] : undefined;
  const mode = asString(own('mode') as CborValue);
  const rank = asString(own('rank') as CborValue);
  const terms = own('terms');
  if (mode !== 'all' && mode !== 'any' && mode !== 'partial')
    throw new Error('Malformed V5 query history text query.');
  if (rank !== 'id' && rank !== 'relevance')
    throw new Error('Malformed V5 query history text query.');
  if (!arrayIsArray(terms))
    throw new Error('Malformed V5 query history text query.');
  const hasMatcher = hasOwnPropertyV1(textQuery, 'matcher');
  if (
    hasMatcher &&
    hasKeyOutside(textQuery, ['mode', 'terms', 'rank', 'matcher'])
  )
    throw new Error('Malformed V5 query history text query.');
  const matcher = hasMatcher ? textQuery.matcher : undefined;
  if (hasMatcher && matcher !== 'legacy-v1' && matcher !== 'unicode-nfkc-v2')
    throw new Error('Malformed V5 query history text query matcher.');
  // An indexed loop over the decoded array.
  const termList: KnowledgeTextQueryV5['terms'] = [];
  for (let index = 0; index < terms.length; index++) {
    const item = asRecord(terms[index]);
    if (hasMatcher && hasKeyOutside(item, ['phrase', 'text']))
      throw new Error('Malformed V5 query history text query term.');
    if (
      !hasOwnPropertyV1(item, 'phrase') ||
      !hasOwnPropertyV1(item, 'text') ||
      typeof item.phrase !== 'boolean'
    )
      throw new Error('Malformed V5 query history text query term.');
    const text = asString(item.text);
    if (!text) throw new Error('Malformed V5 query history text query term.');
    defineDataV1(termList, `${index}`, { phrase: item.phrase, text }, true);
  }
  return {
    mode,
    rank,
    ...(hasMatcher
      ? { matcher: matcher as 'legacy-v1' | 'unicode-nfkc-v2' }
      : {}),
    terms: termList,
  } as KnowledgeTextQueryV5;
}
function validatePlan(input: KnowledgeQueryPlanV5): KnowledgeQueryPlanV5 {
  const plan = snapshotPlanV1(input, 'Malformed V5 query history plan.');
  const version = plan.version;
  const textQuery = plan.textQuery;
  if (
    (version !== 1 && version !== 2) ||
    plan.source !== 'knowledge-image-v5' ||
    (plan.kind !== null && typeof plan.kind !== 'string') ||
    !arrayIsArray(plan.filters) ||
    (plan.search !== null && typeof plan.search !== 'string') ||
    !numberIsSafeInteger(plan.limit) ||
    Object.is(plan.limit, -0) ||
    plan.limit < 1 ||
    plan.limit > 1000
  )
    throw new Error('Malformed V5 query history plan.');
  // Indexed loops over the snapshot copy: no array iterator or array method
  // is looked up.
  const filters = plan.filters;
  for (let index = 0; index < filters.length; index++) {
    const filter = filters[index];
    if (
      !isPlainRecord(filter) ||
      typeof filter.field !== 'string' ||
      filter.op !== '=' ||
      !isScalar(filter.value)
    )
      throw new Error('Malformed V5 query history filter.');
  }
  // orderBy and joins: a falsy value (null, false, 0, '') is rejected here,
  // in memory and after deserialization. queryKnowledgeImageV5 also rejects
  // a falsy orderBy (as on main since #1654) and ignores only a falsy joins.
  // An orderBy, a filter and a join must be records
  // (not arrays, not primitives), so their fields are own fields of a
  // null-prototype copy.
  const orderBy = plan.orderBy;
  if (
    orderBy !== undefined &&
    (!orderBy ||
      !isPlainRecord(orderBy) ||
      typeof orderBy.field !== 'string' ||
      (orderBy.direction !== 'asc' && orderBy.direction !== 'desc'))
  )
    throw new Error('Malformed V5 query history ordering.');
  const joins = plan.joins;
  if (joins !== undefined) {
    if (!arrayIsArray(joins))
      throw new Error('Malformed V5 query history joins.');
    for (let index = 0; index < joins.length; index++) {
      const join = joins[index];
      if (
        !isPlainRecord(join) ||
        typeof join.leftField !== 'string' ||
        typeof join.rightField !== 'string' ||
        (join.kind !== null && typeof join.kind !== 'string')
      )
        throw new Error('Malformed V5 query history joins.');
    }
  }
  if (textQuery !== undefined) {
    if (plan.search !== null || !isHistoryTextQuery(textQuery))
      throw new Error('Malformed V5 query history text query.');
  }
  if (version !== planVersionForTextQueryV1(textQuery))
    throw new Error('Malformed V5 query history plan.');
  assertCanonicalV2PlanV1(plan);
  return plan;
}
// The rules queryKnowledgeImageV5 applies to a textQuery, for plans that never
// went through CBOR. It is the same function (textQueryViolationV1): only own
// properties are read, an own matcher must be an enumerable data property
// holding 'legacy-v1' or 'unicode-nfkc-v2' (undefined included is rejected), a
// plan with a matcher must not carry other keys in textQuery or its terms, and
// unicode-nfkc-v2 terms must be well-formed UTF-16. A plan without a matcher is
// accepted with extra keys, as before matcher existed.
// A term that is an array is rejected by textQueryViolationV1 on the
// snapshot (its copy has no own text or phrase), as it is by the query.
function isHistoryTextQuery(value: unknown): boolean {
  return isPlainRecord(value) && textQueryViolationV1(value) === undefined;
}
// Whether value has an own key that is not in allowed (indexed loops only).
function hasKeyOutside(value: object, allowed: readonly string[]): boolean {
  const keys = reflectOwnKeys(value);
  for (let index = 0; index < keys.length; index++) {
    let found = false;
    for (let at = 0; at < allowed.length; at++)
      if (keys[index] === allowed[at]) found = true;
    if (!found) return true;
  }
  return false;
}
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !arrayIsArray(value);
}
function scalar(
  value: CborValue | undefined
): null | boolean | number | string {
  // Same rule as main (#1230): -0, a non-integer and NaN are not scalars.
  if (isScalar(value)) return value;
  throw new Error('Malformed V5 query history scalar.');
}
function isScalar(value: unknown): value is null | boolean | number | string {
  return (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' &&
      numberIsSafeInteger(value) &&
      !Object.is(value, -0)) ||
    typeof value === 'string'
  );
}
function normalizeCbor(value: CborValue): CborValue {
  if (
    typeof value === 'bigint' &&
    value >= BigInt(Number.MIN_SAFE_INTEGER) &&
    value <= BigInt(Number.MAX_SAFE_INTEGER)
  )
    return Number(value);
  if (Array.isArray(value)) return value.map(normalizeCbor);
  if (value && typeof value === 'object' && !(value instanceof Uint8Array))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeCbor(item)])
    ) as unknown as CborValue;
  return value;
}
function asRecord(value: CborValue): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  )
    throw new Error('Malformed V5 query history record.');
  return value as Record<string, CborValue>;
}
function asString(value: CborValue | undefined): string {
  if (typeof value !== 'string')
    throw new Error('Malformed V5 query history text.');
  return value;
}
function asNumber(value: CborValue | undefined): number {
  if (
    typeof value !== 'number' ||
    !numberIsSafeInteger(value) ||
    Object.is(value, -0)
  )
    throw new Error('Malformed V5 query history integer.');
  return value;
}
function asDigest(value: CborValue | undefined): Digest {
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
  if (!numberIsSafeInteger(at) || Object.is(at, -0) || at < 0)
    throw new Error(
      'V5 query history time must be a non-negative safe integer.'
    );
}
