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

export function appendKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1,
  result: KnowledgeQueryResultV1,
  at: number
): KnowledgeQueryHistoryV1 {
  verifyKnowledgeQueryHistoryV5(history);
  validateAt(at);
  if (!isPlainObject(result)) {
    throw new Error(
      'Malformed V5 query result for history. result must be a plain object.'
    );
  }
  if (own(result, 'version') !== 1) {
    throw new Error(
      'Malformed V5 query result for history. result.version must be 1.'
    );
  }
  if (!isDigest(own(result, 'stateRoot'))) {
    throw new Error(
      'Malformed V5 query result for history. result.stateRoot must be a sha256 digest.'
    );
  }
  if (!isDigest(own(result, 'planRoot'))) {
    throw new Error(
      'Malformed V5 query result for history. result.planRoot must be a sha256 digest.'
    );
  }
  if (!isDigest(own(result, 'resultRoot'))) {
    throw new Error(
      'Malformed V5 query result for history. result.resultRoot must be a sha256 digest.'
    );
  }
  if (!hasOwn(result, 'plan')) {
    throw new Error(
      'Malformed V5 query result for history. result.plan is required.'
    );
  }
  const plan = own(result, 'plan') as KnowledgeQueryPlanV1;
  validatePlan(plan, 'result.plan');
  const expectedPlanRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  if (result.planRoot !== expectedPlanRoot) {
    throw new Error(
      'V5 query history plan root mismatch. result.planRoot does not match result.plan.'
    );
  }
  const previous = history.entries[history.entries.length - 1];
  if (previous && at < previous.at) {
    throw new Error(
      `V5 query history time cannot move backwards. at (${at}) is earlier than entries[${history.entries.length - 1}].at (${previous.at}).`
    );
  }
  const body = {
    at,
    plan,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
    sequence: history.entries.length + 1,
    stateRoot: result.stateRoot,
    version: 1 as const,
  };
  const entry: KnowledgeQueryHistoryEntryV1 = {
    ...body,
    entryRoot: digestDomain(
      'query-history-entry',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
  return rebuild({ version: 1, entries: [...history.entries, entry] });
}

export function verifyKnowledgeQueryHistoryV5(
  history: KnowledgeQueryHistoryV1
): void {
  if (!isPlainObject(history)) {
    throw new Error(
      'Malformed V5 query history. history must be a plain object.'
    );
  }
  if (own(history, 'version') !== 1) {
    throw new Error('Malformed V5 query history. history.version must be 1.');
  }
  if (!Array.isArray(own(history, 'entries'))) {
    throw new Error(
      'Malformed V5 query history. history.entries must be an array.'
    );
  }
  if (!isDigest(own(history, 'historyRoot'))) {
    throw new Error(
      'Malformed V5 query history. history.historyRoot must be a sha256 digest.'
    );
  }
  const entries = history.entries;
  let previousAt = 0;
  for (let index = 0; index < entries.length; index += 1) {
    const entryPath = `entries[${index}]`;
    if (!hasOwn(entries, index)) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath} must not be a sparse hole.`
      );
    }
    const entry = entries[index];
    if (!isPlainObject(entry)) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath} must be a plain object.`
      );
    }
    if (own(entry, 'version') !== 1) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath}.version must be 1.`
      );
    }
    if (
      !isSafeIntegerNoNegZero(own(entry, 'sequence')) ||
      entry.sequence !== index + 1
    ) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath}.sequence must be ${index + 1}.`
      );
    }
    if (!isNonNegativeSafeInteger(own(entry, 'at'))) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath}.at must be a non-negative safe integer (not -0).`
      );
    }
    if (entry.at < previousAt) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath}.at (${entry.at}) is earlier than previous timestamp (${previousAt}).`
      );
    }
    for (const digestField of [
      'stateRoot',
      'planRoot',
      'resultRoot',
      'entryRoot',
    ] as const) {
      if (!isDigest(own(entry, digestField))) {
        throw new Error(
          `Malformed V5 query history entry. ${entryPath}.${digestField} must be a sha256 digest.`
        );
      }
    }
    if (!hasOwn(entry, 'plan')) {
      throw new Error(
        `Malformed V5 query history entry. ${entryPath}.plan is required.`
      );
    }
    validatePlan(entry.plan, `${entryPath}.plan`);
    if (
      digestDomain(
        'query-plan',
        canonicalCbor(entry.plan as unknown as CborValue)
      ) !== entry.planRoot
    ) {
      throw new Error(
        `V5 query history plan root mismatch. ${entryPath}.planRoot does not match ${entryPath}.plan.`
      );
    }
    const body = {
      at: entry.at,
      plan: entry.plan,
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
    ) {
      throw new Error(
        `V5 query history entry root mismatch. ${entryPath}.entryRoot does not match the entry fields.`
      );
    }
    previousAt = entry.at;
  }
  if (history.historyRoot !== computeHistoryRoot(history)) {
    throw new Error(
      'V5 query history root mismatch. history.historyRoot does not match the history entries.'
    );
  }
}

export function serializeKnowledgeQueryHistoryV1(
  history: KnowledgeQueryHistoryV1
): Uint8Array {
  verifyKnowledgeQueryHistoryV5(history);
  return canonicalCbor(historyToCbor(history));
}

export function deserializeKnowledgeQueryHistoryV1(
  bytes: Uint8Array
): KnowledgeQueryHistoryV1 {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error(
      'Malformed V5 query history bytes: expected Uint8Array.'
    );
  }
  const value = normalizeCbor(decodeCanonicalCbor(bytes));
  const record = asRecord(value, 'history');
  const entriesValue = own(record, 'entries');
  if (!isDenseArray(entriesValue)) {
    throw new Error(
      'Malformed V5 query history entries. history.entries must be a dense array.'
    );
  }
  const history: KnowledgeQueryHistoryV1 = {
    version: asNumber(own(record, 'version'), 'history.version') as 1,
    entries: entriesValue.map((item, idx) => asEntry(item, `entries[${idx}]`)),
    historyRoot: asDigest(own(record, 'historyRoot'), 'history.historyRoot'),
  };
  verifyKnowledgeQueryHistoryV5(history);
  if (!bytesEqual(serializeKnowledgeQueryHistoryV1(history), bytes)) {
    throw new Error('Non-canonical V5 query history.');
  }
  return history;
}

function rebuild(history: Omit<KnowledgeQueryHistoryV1, 'historyRoot'>): KnowledgeQueryHistoryV1 { const next = { version: 1 as const, entries: history.entries.map((entry) => ({ ...entry })) }; return { ...next, historyRoot: computeHistoryRoot(next) }; }
function computeHistoryRoot(history: Pick<KnowledgeQueryHistoryV1, 'version' | 'entries'>): Digest { return digestDomain('query-history', canonicalCbor({ entries: history.entries.map(entryToCbor), version: history.version } as unknown as CborValue)); }
function historyToCbor(history: KnowledgeQueryHistoryV1): CborValue { return { entries: history.entries.map(entryToCbor), historyRoot: history.historyRoot, version: history.version }; }
function entryToCbor(entry: KnowledgeQueryHistoryEntryV1): CborValue { return { at: entry.at, entryRoot: entry.entryRoot, plan: entry.plan as unknown as CborValue, planRoot: entry.planRoot, resultRoot: entry.resultRoot, sequence: entry.sequence, stateRoot: entry.stateRoot, version: entry.version }; }
function asEntry(
  value: unknown,
  path: string
): KnowledgeQueryHistoryEntryV1 {
  const entry = asRecord(value, path);
  return {
    version: asNumber(own(entry, 'version'), `${path}.version`) as 1,
    sequence: asNumber(own(entry, 'sequence'), `${path}.sequence`),
    at: asNumber(own(entry, 'at'), `${path}.at`),
    stateRoot: asDigest(own(entry, 'stateRoot'), `${path}.stateRoot`),
    plan: asPlan(own(entry, 'plan') as CborValue | undefined, `${path}.plan`),
    planRoot: asDigest(own(entry, 'planRoot'), `${path}.planRoot`),
    resultRoot: asDigest(own(entry, 'resultRoot'), `${path}.resultRoot`),
    entryRoot: asDigest(own(entry, 'entryRoot'), `${path}.entryRoot`),
  };
}
function asPlan(
  value: CborValue | undefined,
  path: string
): KnowledgeQueryPlanV1 {
  const plan = asRecord(value as CborValue, path);
  const filters = own(plan, 'filters');
  if (!isDenseArray(filters)) {
    throw new Error(
      `Malformed V5 query history plan filters. ${path}.filters must be a dense array.`
    );
  }
  const kind = own(plan, 'kind');
  const search = own(plan, 'search');
  const result: KnowledgeQueryPlanV1 = {
    version: asNumber(own(plan, 'version'), `${path}.version`) as 1,
    source: asString(
      own(plan, 'source'),
      `${path}.source`
    ) as 'knowledge-image-v5',
    kind: kind === null ? null : asString(kind, `${path}.kind`),
    filters: filters.map((filter, idx) => {
      const fPath = `${path}.filters[${idx}]`;
      const item = asRecord(filter, fPath);
      if (own(item, 'op') !== '=') {
        throw new Error(
          `Malformed V5 query history filter. ${fPath}.op must be "=".`
        );
      }
      return {
        field: asString(own(item, 'field'), `${fPath}.field`),
        op: '=' as const,
        value: scalar(own(item, 'value'), `${fPath}.value`),
      };
    }),
    search: search === null ? null : asString(search, `${path}.search`),
    limit: asNumber(own(plan, 'limit'), `${path}.limit`),
  };
  if (own(plan, 'orderBy') !== undefined) {
    const order = asRecord(own(plan, 'orderBy'), `${path}.orderBy`);
    result.orderBy = {
      field: asString(own(order, 'field'), `${path}.orderBy.field`),
      direction: asString(
        own(order, 'direction'),
        `${path}.orderBy.direction`
      ) as 'asc' | 'desc',
    };
  }
  if (own(plan, 'joins') !== undefined) {
    const joins = own(plan, 'joins');
    if (!isDenseArray(joins)) {
      throw new Error(
        `Malformed V5 query history joins. ${path}.joins must be a dense array.`
      );
    }
    result.joins = joins.map((join, idx) => {
      const jPath = `${path}.joins[${idx}]`;
      const item = asRecord(join, jPath);
      const joinKind = own(item, 'kind');
      return {
        kind: joinKind === null ? null : asString(joinKind, `${jPath}.kind`),
        leftField: asString(own(item, 'leftField'), `${jPath}.leftField`),
        rightField: asString(own(item, 'rightField'), `${jPath}.rightField`),
      };
    });
  }
  if (own(plan, 'textQuery') !== undefined) {
    result.textQuery = asTextQuery(
      own(plan, 'textQuery') as CborValue | undefined,
      `${path}.textQuery`
    );
  }
  validatePlan(result, path);
  return result;
}
function asTextQuery(
  value: CborValue | undefined,
  path: string
): KnowledgeTextQueryV1 {
  const textQuery = asRecord(value as CborValue, path);
  const mode = asString(own(textQuery, 'mode'), `${path}.mode`);
  const rank = asString(own(textQuery, 'rank'), `${path}.rank`);
  if (mode !== 'all' && mode !== 'any' && mode !== 'partial') {
    throw new Error(
      `Malformed V5 query history text query. ${path}.mode must be "all", "any", or "partial".`
    );
  }
  if (rank !== 'id' && rank !== 'relevance') {
    throw new Error(
      `Malformed V5 query history text query. ${path}.rank must be "id" or "relevance".`
    );
  }
  const terms = own(textQuery, 'terms');
  if (!isDenseArray(terms)) {
    throw new Error(
      `Malformed V5 query history text query. ${path}.terms must be a dense array.`
    );
  }
  return {
    mode,
    rank,
    terms: terms.map((term, idx) => {
      const tPath = `${path}.terms[${idx}]`;
      const item = asRecord(term, tPath);
      const phrase = own(item, 'phrase');
      if (typeof phrase !== 'boolean') {
        throw new Error(
          `Malformed V5 query history text query term. ${tPath}.phrase must be a boolean.`
        );
      }
      const text = asString(own(item, 'text'), `${tPath}.text`);
      if (!text) {
        throw new Error(
          `Malformed V5 query history text query term. ${tPath}.text must be a non-empty string.`
        );
      }
      return { phrase, text };
    }),
  };
}
function validatePlan(plan: KnowledgeQueryPlanV1, path = 'plan'): void {
  if (!isPlainObject(plan)) {
    throw new Error(
      `Malformed V5 query history plan. ${path} must be a plain object.`
    );
  }
  if (own(plan, 'version') !== 1) {
    throw new Error(
      `Malformed V5 query history plan. ${path}.version must be 1.`
    );
  }
  if (own(plan, 'source') !== 'knowledge-image-v5') {
    throw new Error(
      `Malformed V5 query history plan. ${path}.source must be "knowledge-image-v5".`
    );
  }
  if (own(plan, 'kind') !== null && typeof own(plan, 'kind') !== 'string') {
    throw new Error(
      `Malformed V5 query history plan. ${path}.kind must be a string or null.`
    );
  }
  if (!Array.isArray(own(plan, 'filters'))) {
    throw new Error(
      `Malformed V5 query history plan. ${path}.filters must be an array.`
    );
  }
  if (own(plan, 'search') !== null && typeof own(plan, 'search') !== 'string') {
    throw new Error(
      `Malformed V5 query history plan. ${path}.search must be a string or null.`
    );
  }
  if (
    !isSafeIntegerNoNegZero(own(plan, 'limit')) ||
    plan.limit < 1 ||
    plan.limit > 1000
  ) {
    throw new Error(
      `Malformed V5 query history plan. ${path}.limit must be an integer between 1 and 1000.`
    );
  }
  for (let i = 0; i < plan.filters.length; i += 1) {
    const fPath = `${path}.filters[${i}]`;
    if (!hasOwn(plan.filters, i)) {
      throw new Error(
        `Malformed V5 query history filter. ${fPath} must not be a sparse hole.`
      );
    }
    const filter = plan.filters[i];
    if (!isPlainObject(filter)) {
      throw new Error(
        `Malformed V5 query history filter. ${fPath} must be a plain object.`
      );
    }
    if (typeof own(filter, 'field') !== 'string') {
      throw new Error(
        `Malformed V5 query history filter. ${fPath}.field must be a string.`
      );
    }
    if (own(filter, 'op') !== '=') {
      throw new Error(
        `Malformed V5 query history filter. ${fPath}.op must be "=".`
      );
    }
    if (!isScalar(own(filter, 'value'))) {
      throw new Error(
        `Malformed V5 query history filter. ${fPath}.value must be a scalar (null, boolean, safe integer, or string).`
      );
    }
  }
  const orderBy = own(plan, 'orderBy');
  if (orderBy !== undefined) {
    if (!isPlainObject(orderBy)) {
      throw new Error(
        `Malformed V5 query history ordering. ${path}.orderBy must be a plain object.`
      );
    }
    if (typeof own(orderBy, 'field') !== 'string') {
      throw new Error(
        `Malformed V5 query history ordering. ${path}.orderBy.field must be a string.`
      );
    }
    if (
      own(orderBy, 'direction') !== 'asc' &&
      own(orderBy, 'direction') !== 'desc'
    ) {
      throw new Error(
        `Malformed V5 query history ordering. ${path}.orderBy.direction must be "asc" or "desc".`
      );
    }
  }
  const joins = own(plan, 'joins');
  if (joins !== undefined) {
    if (!Array.isArray(joins)) {
      throw new Error(
        `Malformed V5 query history joins. ${path}.joins must be an array.`
      );
    }
    for (let i = 0; i < joins.length; i += 1) {
      const jPath = `${path}.joins[${i}]`;
      if (!hasOwn(joins, i)) {
        throw new Error(
          `Malformed V5 query history joins. ${jPath} must not be a sparse hole.`
        );
      }
      const join = joins[i];
      if (!isPlainObject(join)) {
        throw new Error(
          `Malformed V5 query history joins. ${jPath} must be a plain object.`
        );
      }
      if (typeof own(join, 'leftField') !== 'string') {
        throw new Error(
          `Malformed V5 query history joins. ${jPath}.leftField must be a string.`
        );
      }
      if (typeof own(join, 'rightField') !== 'string') {
        throw new Error(
          `Malformed V5 query history joins. ${jPath}.rightField must be a string.`
        );
      }
      if (own(join, 'kind') !== null && typeof own(join, 'kind') !== 'string') {
        throw new Error(
          `Malformed V5 query history joins. ${jPath}.kind must be a string or null.`
        );
      }
    }
  }
  const textQuery = own(plan, 'textQuery');
  if (textQuery !== undefined) {
    const tqPath = `${path}.textQuery`;
    if (!isPlainObject(textQuery)) {
      throw new Error(
        `Malformed V5 query history text query. ${tqPath} must be a plain object.`
      );
    }
    if (plan.search !== null) {
      throw new Error(
        `Malformed V5 query history text query. ${path}.search must be null when ${tqPath} is set.`
      );
    }
    if (
      own(textQuery, 'mode') !== 'all' &&
      own(textQuery, 'mode') !== 'any' &&
      own(textQuery, 'mode') !== 'partial'
    ) {
      throw new Error(
        `Malformed V5 query history text query. ${tqPath}.mode must be "all", "any", or "partial".`
      );
    }
    if (
      own(textQuery, 'rank') !== 'id' &&
      own(textQuery, 'rank') !== 'relevance'
    ) {
      throw new Error(
        `Malformed V5 query history text query. ${tqPath}.rank must be "id" or "relevance".`
      );
    }
    if (!Array.isArray(own(textQuery, 'terms'))) {
      throw new Error(
        `Malformed V5 query history text query. ${tqPath}.terms must be an array.`
      );
    }
    const terms = textQuery.terms as unknown[];
    for (let i = 0; i < terms.length; i += 1) {
      const termPath = `${tqPath}.terms[${i}]`;
      if (!hasOwn(terms, i)) {
        throw new Error(
          `Malformed V5 query history text query. ${termPath} must not be a sparse hole.`
        );
      }
      const term = terms[i];
      if (!isPlainObject(term)) {
        throw new Error(
          `Malformed V5 query history text query. ${termPath} must be a plain object.`
        );
      }
      if (
        typeof own(term, 'text') !== 'string' ||
        (own(term, 'text') as string).length === 0
      ) {
        throw new Error(
          `Malformed V5 query history text query. ${termPath}.text must be a non-empty string.`
        );
      }
      if (typeof own(term, 'phrase') !== 'boolean') {
        throw new Error(
          `Malformed V5 query history text query. ${termPath}.phrase must be a boolean.`
        );
      }
    }
  }
}
function scalar(value: unknown, path: string): null | boolean | number | string {
  if (isScalar(value)) return value;
  throw new Error(
    `Malformed V5 query history scalar. ${path} must be null, boolean, safe integer, or string.`
  );
}
function isScalar(value: unknown): value is null | boolean | number | string { return value === null || typeof value === 'boolean' || isSafeIntegerNoNegZero(value) || typeof value === 'string'; }
function hasOwn(record: object, key: PropertyKey): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
function own(record: object, key: string): unknown { return hasOwn(record, key) ? (record as Record<string, unknown>)[key] : undefined; }
function isPlainObject(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) return false; const proto = Object.getPrototypeOf(value); return proto === Object.prototype || proto === null; }
function isDenseArray(value: unknown): value is unknown[] { if (!Array.isArray(value)) return false; for (let i = 0; i < value.length; i += 1) { if (!hasOwn(value, i)) return false; } return true; }
function isSafeIntegerNoNegZero(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0); }
function isNonNegativeSafeInteger(value: unknown): value is number { return isSafeIntegerNoNegZero(value) && value >= 0; }
function normalizeCbor(value: CborValue): CborValue { if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value); if (Array.isArray(value)) return value.map(normalizeCbor); if (value && typeof value === 'object' && !(value instanceof Uint8Array)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeCbor(item)])) as unknown as CborValue; return value; }
function asRecord(value: unknown, path: string): Record<string, CborValue> {
  if (!isPlainObject(value)) {
    throw new Error(
      `Malformed V5 query history record. ${path} must be a plain object.`
    );
  }
  return value as Record<string, CborValue>;
}
function asString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new Error(
      `Malformed V5 query history text. ${path} must be a string.`
    );
  }
  return value;
}
function asNumber(value: unknown, path: string): number {
  if (!isSafeIntegerNoNegZero(value)) {
    throw new Error(
      `Malformed V5 query history integer. ${path} must be a safe integer (not -0).`
    );
  }
  return value;
}
function asDigest(value: unknown, path: string): Digest {
  const digest = asString(value, path);
  try {
    digestBytes(digest);
    return digest;
  } catch {
    throw new Error(
      `Malformed V5 query history digest. ${path} must be a sha256 digest.`
    );
  }
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function validateAt(at: number): void { if (!isNonNegativeSafeInteger(at)) throw new Error('V5 query history time must be a non-negative safe integer.'); }
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean { if (left.length !== right.length) return false; for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false; return true; }
