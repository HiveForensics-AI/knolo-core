import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  defineDataV1,
  planVersionForTextQueryV1,
  snapshotPlanV1,
  snapshotRecordOnceV1,
  textQueryViolationV1,
  type KnowledgeQueryPlanV1,
  type KnowledgeQueryResultV1,
  type KnowledgeTextQueryV1,
} from './knowledge_query_v5.js';

// References to built-ins taken when the module loads, as in
// knowledge_query_v5.ts. The built-ins are assumed not polluted (see the
// threat model there); this is a convention, not a defence.
const arrayIsArray = Array.isArray;
const reflectOwnKeys = Reflect.ownKeys;
const reflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const numberIsSafeInteger = Number.isSafeInteger;
const hasOwnPropertyV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;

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
  const verified = snapshotHistory(history);
  validateAt(at);
  // The result is read once, through descriptors: version, plan, stateRoot,
  // planRoot and resultRoot are taken from that copy, so the roots that are
  // checked are the roots that are recorded.
  const snapshot = snapshotRecordOnceV1(
    result,
    'Malformed V5 query result for history.',
    { role: 'result', planMalformed: 'Malformed V5 query history plan.' }
  ) as unknown as KnowledgeQueryResultV1 | undefined;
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
  // main (#1230) reports a hole in the entries array as an entry error.
  // The snapshot rejects holes too, with the history message, so the hole is
  // reported first, reading only data descriptors.
  if (historyEntriesHaveHoleV1(history))
    throw new Error('Malformed V5 query history entry.');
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
  for (let index = 0; index < count; index++) {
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
function asPlan(value: CborValue | undefined): KnowledgeQueryPlanV1 {
  const plan = asRecord(value as CborValue);
  const filters = plan.filters;
  if (!Array.isArray(filters))
    throw new Error('Malformed V5 query history plan filters.');
  const joins = plan.joins;
  const result: KnowledgeQueryPlanV1 = {
    version: asNumber(plan.version) as 1,
    source: asString(plan.source) as 'knowledge-image-v5',
    kind: plan.kind === null ? null : asString(plan.kind),
    filters: filters.map((filter) => {
      const item = asRecord(filter);
      if (item.op !== '=')
        throw new Error('Malformed V5 query history filter.');
      return {
        field: asString(item.field),
        op: '=' as const,
        value: scalar(item.value),
      };
    }),
    search: plan.search === null ? null : asString(plan.search),
    limit: asNumber(plan.limit),
    ...(plan.orderBy !== undefined
      ? {
          orderBy:
            plan.orderBy === null
              ? (null as unknown as KnowledgeQueryPlanV1['orderBy'])
              : asOrder(plan.orderBy),
        }
      : {}),
    ...(joins !== undefined
      ? {
          joins: asJoinList(joins).map((join) => {
            const item = asRecord(join);
            return {
              kind: item.kind === null ? null : asString(item.kind),
              leftField: asString(item.leftField),
              rightField: asString(item.rightField),
            };
          }),
        }
      : {}),
    ...(plan.textQuery !== undefined
      ? { textQuery: asTextQuery(plan.textQuery) }
      : {}),
  };
  validatePlan(result);
  return result;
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
  return {
    field: asString(order.field),
    direction: asString(order.direction) as 'asc' | 'desc',
  };
}
function asTextQuery(value: CborValue | undefined): KnowledgeTextQueryV1 {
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
  const termList: KnowledgeTextQueryV1['terms'] = [];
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
  };
}
function validatePlan(input: KnowledgeQueryPlanV1): KnowledgeQueryPlanV1 {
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
  // In memory, orderBy and joins follow main and queryKnowledgeImageV5: a
  // falsy value (null, false, 0, '') is ignored, as the query ignores it; the
  // plan's canonical bytes still commit it. NaN is falsy too, but canonical
  // CBOR rejects it, as it does for the query. History deserialization decodes
  // these optional fields more strictly, as on main, and rejects an encoded
  // falsy value. A truthy orderBy, a filter and a join must
  // be records (not arrays, not primitives), so their fields are own fields
  // of a null-prototype copy.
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
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  )
    return value;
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

// True when the history's own entries property is a data property holding an
// array with a missing index. Accessors are not called.
function historyEntriesHaveHoleV1(history: unknown): boolean {
  if (typeof history !== 'object' || history === null) return false;
  try {
    const entriesDescriptor = reflectGetOwnPropertyDescriptor(
      history,
      'entries'
    );
    if (
      entriesDescriptor === undefined ||
      !hasOwnPropertyV1(entriesDescriptor, 'value')
    )
      return false;
    const entries: unknown = entriesDescriptor.value;
    if (!arrayIsArray(entries)) return false;
    const lengthDescriptor = reflectGetOwnPropertyDescriptor(
      entries as object,
      'length'
    );
    if (
      lengthDescriptor === undefined ||
      !hasOwnPropertyV1(lengthDescriptor, 'value')
    )
      return false;
    const length: unknown = lengthDescriptor.value;
    if (typeof length !== 'number' || !numberIsSafeInteger(length))
      return false;
    for (let index = 0; index < length; index++)
      if (!hasOwnPropertyV1(entries as object, `${index}`)) return true;
    return false;
  } catch {
    return false;
  }
}
