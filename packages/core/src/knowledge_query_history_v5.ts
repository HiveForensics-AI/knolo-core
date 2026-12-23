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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function readDenseItems(value: unknown, errorMessage: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error(errorMessage);
  const arr = value as unknown[];
  const len = arr.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(arr).length < len
  ) {
    throw new Error(errorMessage);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwn(arr, i)) throw new Error(errorMessage);
    out.push(arr[i]);
    if (arr.length !== len) throw new Error(errorMessage);
  }
  return out;
}

function snapshotPlan(plan: unknown): KnowledgeQueryPlanV1 {
  if (!isPlainObject(plan)) throw new Error('Malformed V5 query history plan.');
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
    (search !== null && typeof search !== 'string') ||
    !isSafeIntegerNoNegZero(limit) ||
    limit < 1 ||
    limit > 1000
  ) {
    throw new Error('Malformed V5 query history plan.');
  }
  const filterItems = readDenseItems(
    rawFilters,
    'Malformed V5 query history filter.'
  );
  const filters: KnowledgeQueryPlanV1['filters'] = [];
  for (let i = 0; i < filterItems.length; i += 1) {
    const filter = filterItems[i];
    if (!isPlainObject(filter))
      throw new Error('Malformed V5 query history filter.');
    const field = own(filter, 'field');
    const op = own(filter, 'op');
    const value = own(filter, 'value');
    if (typeof field !== 'string' || op !== '=' || !isScalar(value)) {
      throw new Error('Malformed V5 query history filter.');
    }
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
  const orderBy = own(plan, 'orderBy');
  if (orderBy !== undefined) {
    if (!isPlainObject(orderBy))
      throw new Error('Malformed V5 query history ordering.');
    const field = own(orderBy, 'field');
    const direction = own(orderBy, 'direction');
    if (
      typeof field !== 'string' ||
      (direction !== 'asc' && direction !== 'desc')
    ) {
      throw new Error('Malformed V5 query history ordering.');
    }
    out.orderBy = { field, direction };
  }
  const rawJoins = own(plan, 'joins');
  if (rawJoins !== undefined) {
    const joinItems = readDenseItems(
      rawJoins,
      'Malformed V5 query history joins.'
    );
    const joins: NonNullable<KnowledgeQueryPlanV1['joins']> = [];
    for (let i = 0; i < joinItems.length; i += 1) {
      const join = joinItems[i];
      if (!isPlainObject(join))
        throw new Error('Malformed V5 query history joins.');
      const leftField = own(join, 'leftField');
      const rightField = own(join, 'rightField');
      const joinKind = own(join, 'kind');
      if (
        typeof leftField !== 'string' ||
        typeof rightField !== 'string' ||
        (joinKind !== null && typeof joinKind !== 'string')
      ) {
        throw new Error('Malformed V5 query history joins.');
      }
      joins.push({ kind: joinKind, leftField, rightField });
    }
    out.joins = joins;
  }
  const textQuery = own(plan, 'textQuery');
  if (textQuery !== undefined) {
    if (!isPlainObject(textQuery) || search !== null) {
      throw new Error('Malformed V5 query history text query.');
    }
    const mode = own(textQuery, 'mode');
    const rank = own(textQuery, 'rank');
    const rawTerms = own(textQuery, 'terms');
    if (
      (mode !== 'all' && mode !== 'any' && mode !== 'partial') ||
      (rank !== 'id' && rank !== 'relevance')
    ) {
      throw new Error('Malformed V5 query history text query.');
    }
    const termItems = readDenseItems(
      rawTerms,
      'Malformed V5 query history text query.'
    );
    const terms: KnowledgeTextQueryV1['terms'] = [];
    for (let i = 0; i < termItems.length; i += 1) {
      const term = termItems[i];
      if (!isPlainObject(term))
        throw new Error('Malformed V5 query history text query.');
      const text = own(term, 'text');
      const phrase = own(term, 'phrase');
      if (
        typeof text !== 'string' ||
        text.length === 0 ||
        typeof phrase !== 'boolean'
      ) {
        throw new Error('Malformed V5 query history text query.');
      }
      terms.push({ phrase, text });
    }
    out.textQuery = { mode, rank, terms };
  }
  return out;
}

function snapshotAndVerifyHistory(
  history: KnowledgeQueryHistoryV1
): KnowledgeQueryHistoryV1 {
  if (!isPlainObject(history)) throw new Error('Malformed V5 query history.');
  const version = own(history, 'version');
  const rawEntries = own(history, 'entries');
  const historyRoot = own(history, 'historyRoot');
  if (version !== 1 || !isDigest(historyRoot)) {
    throw new Error('Malformed V5 query history.');
  }
  const entryItems = readDenseItems(rawEntries, 'Malformed V5 query history.');
  const entries: KnowledgeQueryHistoryEntryV1[] = [];
  let previousAt = 0;
  for (let index = 0; index < entryItems.length; index += 1) {
    const entry = entryItems[index];
    if (!isPlainObject(entry))
      throw new Error('Malformed V5 query history entry.');
    const entryVersion = own(entry, 'version');
    const sequence = own(entry, 'sequence');
    const at = own(entry, 'at');
    const stateRoot = own(entry, 'stateRoot');
    const planRoot = own(entry, 'planRoot');
    const resultRoot = own(entry, 'resultRoot');
    const entryRoot = own(entry, 'entryRoot');
    const rawPlan = own(entry, 'plan');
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
      rawPlan === undefined
    ) {
      throw new Error('Malformed V5 query history entry.');
    }
    const plan = snapshotPlan(rawPlan);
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
  const verified: KnowledgeQueryHistoryV1 = {
    version: 1,
    entries,
    historyRoot,
  };
  if (historyRoot !== computeHistoryRoot(verified)) {
    throw new Error('V5 query history root mismatch.');
  }
  return verified;
}

export function appendKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1,
  result: KnowledgeQueryResultV1,
  at: number
): KnowledgeQueryHistoryV1 {
  const verifiedHistory = snapshotAndVerifyHistory(history);
  validateAt(at);
  if (!isPlainObject(result)) {
    throw new Error('Malformed V5 query result for history.');
  }
  const version = own(result, 'version');
  const stateRoot = own(result, 'stateRoot');
  const planRoot = own(result, 'planRoot');
  const resultRoot = own(result, 'resultRoot');
  const rawPlan = own(result, 'plan');
  if (
    version !== 1 ||
    !isDigest(stateRoot) ||
    !isDigest(planRoot) ||
    !isDigest(resultRoot) ||
    rawPlan === undefined
  ) {
    throw new Error('Malformed V5 query result for history.');
  }
  const plan = snapshotPlan(rawPlan);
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
  snapshotPlan(plan);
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
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}
function own(record: object, key: string): unknown {
  return hasOwn(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}
function isDenseArray(value: unknown): value is unknown[] {
  if (!ARRAY_IS_ARRAY(value)) return false;
  const len = value.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  )
    return false;
  if (Object.keys(value).length < len) return false;
  for (let i = 0; i < len; i += 1) {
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
  if (value && typeof value === 'object' && !(value instanceof Uint8Array))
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
