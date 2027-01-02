import { withPlanReason } from './plan_problem.js';
import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from './knowledge_image_v5.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_v5.js';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

export type KnowledgeQueryScalarV1 = null | boolean | number | string;
export type KnowledgeQueryFilterV1 = {
  field: string;
  op: '=';
  value: KnowledgeQueryScalarV1;
};
export type KnowledgeQueryOrderV1 = {
  field: string;
  direction: 'asc' | 'desc';
};
export type KnowledgeQueryJoinV1 = {
  kind: string | null;
  leftField: string;
  rightField: string;
};
export type KnowledgeTextQueryModeV1 = 'all' | 'any' | 'partial';
export type KnowledgeTextQueryRankV1 = 'id' | 'relevance';
export type KnowledgeTextQueryTermV1 = { text: string; phrase: boolean };
export type KnowledgeTextQueryV1 = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  rank: KnowledgeTextQueryRankV1;
};
export type KnowledgeQueryPlanV1 = {
  version: 1;
  source: 'knowledge-image-v5';
  kind: string | null;
  filters: KnowledgeQueryFilterV1[];
  search: string | null;
  limit: number;
  orderBy?: KnowledgeQueryOrderV1;
  joins?: KnowledgeQueryJoinV1[];
  textQuery?: KnowledgeTextQueryV1;
};
export type KnowledgeQueryHitV1 = {
  objectId: Digest;
  kind: KnowledgeObjectV1['kind'];
  joinedObjectIds?: Digest[];
};
export type KnowledgeQueryResultV1 = {
  version: 1;
  stateRoot: Digest;
  plan: KnowledgeQueryPlanV1;
  planRoot: Digest;
  hits: KnowledgeQueryHitV1[];
  resultRoot: Digest;
};

/**
 * Parse bounded EQL v1:
 * FROM <kind|*> [WHERE <field> = <literal> AND ...]
 *      [JOIN <kind|*> ON <field> = <field> ...]
 *      [SEARCH "text"] [ORDER BY <field> [ASC|DESC]] [LIMIT <positive integer>]
 *
 * Fields are `id`, `kind`, and scalar `meta.<key>` values. SEARCH matches
 * every normalized term against the UTF-8 object bytes. Joins are bounded
 * equality joins over scalar fields and ordering has a stable object-id tie
 * break. Mutation, authority, and embedded expressions remain unsupported.
 */
export function parseKnowledgeQueryV5(
  expression: string
): KnowledgeQueryPlanV1 {
  if (typeof expression !== 'string' || !expression.trim())
    throw new Error('V5 EQL query must be a non-empty string.');
  const tokens = lex(expression);
  let cursor = 0;
  expectWord(tokens, cursor++, 'FROM');
  const kindToken = tokens[cursor++];
  if (!kindToken || kindToken.type !== 'word')
    throw new Error('V5 EQL FROM requires an object kind or *.');
  const kind =
    kindToken.value === '*' ? null : normalizeQueryText(kindToken.value);
  if (kind !== null && !kind)
    throw new Error('V5 EQL object kind cannot be empty.');

  const filters: KnowledgeQueryFilterV1[] = [];
  const joins: KnowledgeQueryJoinV1[] = [];
  while (isWord(tokens[cursor], 'JOIN')) {
    cursor++;
    const joinKindToken = tokens[cursor++];
    if (!joinKindToken || joinKindToken.type !== 'word')
      throw new Error('V5 EQL JOIN requires an object kind or *.');
    const joinKind =
      joinKindToken.value === '*'
        ? null
        : normalizeQueryText(joinKindToken.value);
    if (joinKind !== null && !joinKind)
      throw new Error('V5 EQL JOIN object kind cannot be empty.');
    if (!isWord(tokens[cursor], 'ON'))
      throw new Error('V5 EQL JOIN requires ON.');
    cursor++;
    const leftField = tokens[cursor++];
    if (
      !leftField ||
      leftField.type !== 'word' ||
      !isSupportedField(leftField.value)
    )
      throw new Error(
        `Unsupported V5 EQL join field: ${leftField?.value ?? ''}.`
      );
    const operator = tokens[cursor++];
    if (!operator || operator.type !== 'equals')
      throw new Error('V5 EQL JOIN currently supports only equality (=).');
    const rightField = tokens[cursor++];
    if (
      !rightField ||
      rightField.type !== 'word' ||
      !isSupportedField(rightField.value)
    )
      throw new Error(
        `Unsupported V5 EQL join field: ${rightField?.value ?? ''}.`
      );
    joins.push({
      kind: joinKind,
      leftField: normalizeField(leftField.value),
      rightField: normalizeField(rightField.value),
    });
    if (joins.length > 4)
      throw new Error('V5 EQL JOIN is limited to 4 clauses.');
  }
  if (isWord(tokens[cursor], 'WHERE')) {
    cursor++;
    while (true) {
      const field = tokens[cursor++];
      if (!field || field.type !== 'word' || !isSupportedField(field.value))
        throw new Error(`Unsupported V5 EQL field: ${field?.value ?? ''}.`);
      const operator = tokens[cursor++];
      if (!operator || operator.type !== 'equals')
        throw new Error('V5 EQL WHERE currently supports only equality (=).');
      filters.push({
        field: normalizeField(field.value),
        op: '=',
        value: parseLiteral(tokens[cursor++]),
      });
      if (isWord(tokens[cursor], 'AND')) {
        cursor++;
        continue;
      }
      break;
    }
  }

  let search: string | null = null;
  if (isWord(tokens[cursor], 'SEARCH')) {
    cursor++;
    const token = tokens[cursor++];
    if (!token || token.type !== 'string')
      throw new Error('V5 EQL SEARCH requires a quoted string.');
    search = normalizeQueryText(token.value);
    if (!search) throw new Error('V5 EQL SEARCH cannot be empty.');
  }

  let orderBy: KnowledgeQueryOrderV1 | undefined;
  if (isWord(tokens[cursor], 'ORDER')) {
    cursor++;
    if (!isWord(tokens[cursor], 'BY'))
      throw new Error('V5 EQL ORDER requires BY.');
    cursor++;
    const field = tokens[cursor++];
    if (!field || field.type !== 'word' || !isSupportedField(field.value))
      throw new Error(`Unsupported V5 EQL order field: ${field?.value ?? ''}.`);
    let direction: KnowledgeQueryOrderV1['direction'] = 'asc';
    if (isWord(tokens[cursor], 'ASC') || isWord(tokens[cursor], 'DESC'))
      direction = tokens[
        cursor++
      ].value.toLowerCase() as KnowledgeQueryOrderV1['direction'];
    orderBy = { field: normalizeField(field.value), direction };
  }

  let limit = DEFAULT_LIMIT;
  if (isWord(tokens[cursor], 'LIMIT')) {
    cursor++;
    const token = tokens[cursor++];
    if (!token || token.type !== 'word' || !/^\d+$/.test(token.value))
      throw new Error('V5 EQL LIMIT requires a positive integer.');
    limit = Number(token.value);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT)
      throw new Error(`V5 EQL LIMIT must be between 1 and ${MAX_LIMIT}.`);
  }
  if (cursor !== tokens.length)
    throw new Error(`Unexpected V5 EQL token: ${tokens[cursor]?.value ?? ''}.`);

  filters.sort(
    (left, right) =>
      compareUtf8Text(left.field, right.field) ||
      compareUtf8Text(scalarKey(left.value), scalarKey(right.value))
  );
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind,
    filters,
    search,
    limit,
    ...(orderBy ? { orderBy } : {}),
    ...(joins.length ? { joins } : {}),
  };
}

export function queryKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  expression: string | KnowledgeQueryPlanV1,
  index?: KnowledgeQueryIndexV1
): KnowledgeQueryResultV1 {
  const image = isKnowledgeImage(input)
    ? mountKnowledgeImageV5(input.bytes)
    : mountKnowledgeImageV5(input);
  const plan =
    typeof expression === 'string'
      ? parseKnowledgeQueryV5(expression)
      : expression;
  assertExecutablePlan(plan);
  if (index) verifyKnowledgeQueryIndexV5(image, index);
  const candidates = index
    ? candidateObjectIdsForKnowledgeQueryIndexV1(index, plan)
    : undefined;
  const canonicalPlan = plan.filters.some(
    (filter) => typeof filter.value === 'number' && Object.is(filter.value, -0)
  )
    ? {
        ...plan,
        filters: plan.filters.map((filter) =>
          typeof filter.value === 'number' && Object.is(filter.value, -0)
            ? { ...filter, value: 0 }
            : filter
        ),
      }
    : plan;
  const planRoot = digestDomain(
    'query-plan',
    canonicalCbor(canonicalPlan as unknown as CborValue)
  );
  const rankByRelevance = plan.textQuery?.rank === 'relevance';
  const matched = image.objects
    .filter((object) => candidates === undefined || candidates.has(object.id))
    .filter((object) => matchesPlan(object, plan))
    .map((object) => ({
      object,
      joinedObjectIds: resolveJoins(image.objects, object, plan.joins ?? []),
      score:
        rankByRelevance && plan.textQuery
          ? relevanceScore(object, plan.textQuery.terms)
          : undefined,
    }))
    .filter((entry) => entry.joinedObjectIds !== undefined)
    .sort((left, right) => compareRanked(left, right, plan))
    .slice(0, plan.limit)
    .map(({ object, joinedObjectIds }) =>
      (joinedObjectIds ?? []).length
        ? {
            objectId: object.id,
            kind: object.kind,
            joinedObjectIds: joinedObjectIds ?? [],
          }
        : { objectId: object.id, kind: object.kind }
    );
  const hits = matched;
  const resultBody: Record<string, CborValue> = {
    stateRoot: image.stateRoot,
    planRoot,
    objectIds: hits.map((hit) => hit.objectId),
  };
  if (plan.joins?.length)
    resultBody.joinedObjectIds = hits.map((hit) => hit.joinedObjectIds ?? []);
  const resultRoot = digestDomain(
    'query-result',
    canonicalCbor({
      ...resultBody,
    } as unknown as CborValue)
  );
  return {
    version: 1,
    stateRoot: image.stateRoot,
    plan,
    planRoot,
    hits,
    resultRoot,
  };
}

export function verifyKnowledgeQueryResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  result: KnowledgeQueryResultV1
): void {
  const image = isKnowledgeImage(input)
    ? mountKnowledgeImageV5(input.bytes)
    : mountKnowledgeImageV5(input);
  if (!isPlainRecord(result)) {
    throw new Error('V5 query result state root mismatch.');
  }
  const version = ownField(result, 'version');
  const stateRoot = ownField(result, 'stateRoot');
  const plan = ownField(result, 'plan');
  const planRoot = ownField(result, 'planRoot');
  const resultRoot = ownField(result, 'resultRoot');
  const rawHits = ownField(result, 'hits');
  if (version !== 1 || stateRoot !== image.stateRoot) {
    throw new Error('V5 query result state root mismatch.');
  }
  const hitsSnap = snapshotDenseArray(
    rawHits,
    'Malformed V5 query result hits.'
  );
  for (const hit of hitsSnap) {
    if (!isPlainRecord(hit)) {
      throw new Error('Malformed V5 query result hit.');
    }
  }
  const expected = queryKnowledgeImageV5(image, plan as KnowledgeQueryPlanV1);
  // Undefined values are omitted, matching a missing field. Every other
  // enumerable field stays in the canonical bytes, so an extra field fails.
  const normalizeHits = (hits: readonly object[]): CborValue[] =>
    hits.map((hit) => {
      const normalized: { [key: string]: CborValue } = Object.create(null);
      for (const [key, value] of Object.entries(hit)) {
        if (value !== undefined) normalized[key] = value as CborValue;
      }
      return normalized;
    });
  const expectedHits = canonicalCbor(normalizeHits(expected.hits));
  const actualHits = canonicalCbor(normalizeHits(hitsSnap as object[]));
  const hitsMatch =
    expectedHits.length === actualHits.length &&
    expectedHits.every((byte, index) => byte === actualHits[index]);
  if (
    expected.planRoot !== planRoot ||
    expected.resultRoot !== resultRoot ||
    !hitsMatch
  ) {
    throw new Error('V5 query result root mismatch.');
  }
}

type Token = { type: 'word' | 'string' | 'equals'; value: string };

function lex(expression: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  while (cursor < expression.length) {
    while (/\s/u.test(expression[cursor] ?? '')) cursor++;
    if (cursor >= expression.length) break;
    if (expression[cursor] === '=') {
      tokens.push({ type: 'equals', value: '=' });
      cursor++;
      continue;
    }
    if (expression[cursor] === '"') {
      cursor++;
      let value = '';
      let closed = false;
      while (cursor < expression.length) {
        const char = expression[cursor++];
        if (char === '"') {
          closed = true;
          break;
        }
        if (char === '\\') {
          const escaped = expression[cursor++];
          if (escaped !== '"' && escaped !== '\\')
            throw new Error(
              'V5 EQL only supports escaped quotes and backslashes.'
            );
          value += escaped;
        } else {
          value += char;
        }
      }
      if (!closed) throw new Error('Unterminated V5 EQL string literal.');
      tokens.push({ type: 'string', value });
      continue;
    }
    const start = cursor;
    while (
      cursor < expression.length &&
      !/\s/u.test(expression[cursor] ?? '') &&
      expression[cursor] !== '='
    )
      cursor++;
    const value = expression.slice(start, cursor);
    if (!/^[A-Za-z0-9_.*-]+$/u.test(value))
      throw new Error(`Invalid V5 EQL token: ${value}.`);
    tokens.push({ type: 'word', value });
  }
  return tokens;
}

function expectWord(tokens: Token[], index: number, expected: string): void {
  if (!isWord(tokens[index], expected))
    throw new Error(`V5 EQL query must start with ${expected}.`);
}
function isWord(token: Token | undefined, expected: string): boolean {
  return token?.type === 'word' && token.value.toUpperCase() === expected;
}

function parseLiteral(token: Token | undefined): KnowledgeQueryScalarV1 {
  if (!token) throw new Error('V5 EQL WHERE requires a literal.');
  if (token.type === 'string') return normalizeQueryText(token.value);
  if (token.type !== 'word')
    throw new Error('V5 EQL WHERE requires a scalar literal.');
  const keyword = token.value.toLowerCase();
  if (keyword === 'true') return true;
  if (keyword === 'false') return false;
  if (keyword === 'null') return null;
  if (/^-?\d+$/u.test(token.value)) {
    const value = Number(token.value);
    if (Number.isSafeInteger(value)) return Object.is(value, -0) ? 0 : value;
  }
  throw new Error(`Invalid V5 EQL literal: ${token.value}.`);
}

function isSupportedField(field: string): boolean {
  return (
    field.toLowerCase() === 'id' ||
    field.toLowerCase() === 'kind' ||
    /^meta\.[A-Za-z0-9_-]+$/u.test(field)
  );
}
function normalizeField(field: string): string {
  const lower = field.toLowerCase();
  return lower === 'id' || lower === 'kind' ? lower : `meta.${lower.slice(5)}`;
}
function normalizeQueryText(value: string): string {
  return value.toLowerCase().replace(/\s+/gu, ' ').trim();
}
function scalarKey(value: KnowledgeQueryScalarV1): string {
  return value === null ? 'null:' : `${typeof value}:${String(value)}`;
}
function compareUtf8Text(left: string, right: string): number {
  const a = getTextEncoder().encode(left);
  const b = getTextEncoder().encode(right);
  for (let index = 0; index < Math.min(a.length, b.length); index++)
    if (a[index] !== b[index]) return a[index] - b[index];
  return a.length - b.length;
}

function assertExecutablePlan(plan: KnowledgeQueryPlanV1): void {
  withPlanReason(plan, () => checkPlan(plan));
}

function checkPlan(plan: KnowledgeQueryPlanV1): void {
  if (
    !isPlainRecord(plan) ||
    ownField(plan, 'version') !== 1 ||
    ownField(plan, 'source') !== 'knowledge-image-v5'
  ) {
    throw new Error('Malformed V5 query plan.');
  }
  const limit = ownField(plan, 'limit');
  // A caller can pass a plan object directly, so check what the EQL parser would have checked.
  if (
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    Object.is(limit, -0) ||
    limit < 1 ||
    limit > 1000
  ) {
    throw new Error('V5 query plan limit must be between 1 and 1000.');
  }
  const kind = ownField(plan, 'kind');
  const rawFilters = ownField(plan, 'filters');
  const search = ownField(plan, 'search');
  if (
    (kind !== null && typeof kind !== 'string') ||
    !isArraySafe(rawFilters) ||
    (search !== null && (typeof search !== 'string' || search.length === 0))
  ) {
    throw new Error('Malformed V5 query plan.');
  }
  const filters = snapshotDenseArray(
    rawFilters,
    'Malformed V5 query plan filters.'
  );
  for (const filter of filters) {
    if (!isPlainRecord(filter)) {
      throw new Error('Malformed V5 query plan filter.');
    }
    const field = ownField(filter, 'field');
    const op = ownField(filter, 'op');
    const val = ownField(filter, 'value');
    if (
      typeof field !== 'string' ||
      !isSupportedField(field) ||
      op !== '=' ||
      !isScalar(val) ||
      (typeof val === 'number' && !Number.isFinite(val))
    ) {
      throw new Error('Malformed V5 query plan filter.');
    }
  }
  const orderBy = ownField(plan, 'orderBy');
  if (orderBy !== undefined) {
    if (!isPlainRecord(orderBy)) {
      throw new Error('Malformed V5 query plan ordering.');
    }
    const orderByField = ownField(orderBy, 'field');
    const orderByDir = ownField(orderBy, 'direction');
    if (
      typeof orderByField !== 'string' ||
      !isSupportedField(orderByField) ||
      (orderByDir !== 'asc' && orderByDir !== 'desc')
    ) {
      throw new Error('Malformed V5 query plan ordering.');
    }
  }
  const rawJoins = ownField(plan, 'joins');
  if (rawJoins !== undefined) {
    const joins = snapshotDenseArray(
      rawJoins,
      'Malformed V5 query plan joins.'
    );
    if (joins.length > 4) {
      throw new Error('V5 EQL JOIN is limited to 4 clauses.');
    }
    for (const join of joins) {
      if (!isPlainRecord(join)) {
        throw new Error('Malformed V5 query plan join.');
      }
      const joinKind = ownField(join, 'kind');
      const leftField = ownField(join, 'leftField');
      const rightField = ownField(join, 'rightField');
      if (
        (joinKind !== null &&
          (typeof joinKind !== 'string' || joinKind.length === 0)) ||
        typeof leftField !== 'string' ||
        !isSupportedField(leftField) ||
        typeof rightField !== 'string' ||
        !isSupportedField(rightField)
      ) {
        throw new Error('Malformed V5 query plan join.');
      }
    }
  }
  const textQuery = ownField(plan, 'textQuery');
  if (textQuery === undefined) return;
  if (search !== null) {
    throw new Error('V5 query plan cannot set search and textQuery together.');
  }
  if (!isPlainRecord(textQuery)) {
    throw new Error('Malformed V5 text query.');
  }
  const mode = ownField(textQuery, 'mode');
  const rank = ownField(textQuery, 'rank');
  const rawTerms = ownField(textQuery, 'terms');
  if (
    (mode !== 'all' && mode !== 'any' && mode !== 'partial') ||
    (rank !== 'id' && rank !== 'relevance') ||
    !isArraySafe(rawTerms)
  ) {
    throw new Error('Malformed V5 text query.');
  }
  const terms = snapshotDenseArray(rawTerms, 'Malformed V5 text query terms.');
  for (const term of terms) {
    if (!isPlainRecord(term)) {
      throw new Error('Malformed V5 text query term.');
    }
    const text = ownField(term, 'text');
    const phrase = ownField(term, 'phrase');
    if (
      typeof text !== 'string' ||
      text.length === 0 ||
      typeof phrase !== 'boolean'
    ) {
      throw new Error('Malformed V5 text query term.');
    }
  }
}

function matchesPlan(
  object: KnowledgeObjectV1,
  plan: KnowledgeQueryPlanV1
): boolean {
  if (plan.kind !== null && object.kind !== plan.kind) return false;
  for (const filter of plan.filters) {
    const actual =
      filter.field === 'id'
        ? object.id
        : filter.field === 'kind'
          ? object.kind
          : object.meta[filter.field.slice(5)];
    if (!isScalar(actual) || !sameScalar(actual, filter.value)) return false;
  }
  if (plan.textQuery) return matchesTextQuery(object, plan.textQuery);
  if (plan.search !== null) {
    const text = normalizeQueryText(getTextDecoder().decode(object.bytes));
    if (!plan.search.split(' ').every((term) => text.includes(term)))
      return false;
  }
  return true;
}

function matchesTextQuery(
  object: KnowledgeObjectV1,
  textQuery: KnowledgeTextQueryV1
): boolean {
  if (textQuery.terms.length === 0) return false;
  const matched = termHits(decodedLower(object), textQuery.terms).matched;
  return textQuery.mode === 'all'
    ? matched === textQuery.terms.length
    : matched > 0;
}

type RelevanceScore = { matched: number; title: number; body: number };
type RankedMatch = { object: KnowledgeObjectV1; score?: RelevanceScore };

function relevanceScore(
  object: KnowledgeObjectV1,
  terms: KnowledgeTextQueryTermV1[]
): RelevanceScore {
  const raw = decodedLower(object);
  const lines = raw.split(/\r?\n/u);
  const title = `${pathSegment(object).toLowerCase()}\n${lines[0] ?? ''}`;
  return {
    matched: termHits(raw, terms).matched,
    title: termHits(title, terms).occurrences,
    body: termHits(lines.slice(1).join('\n'), terms).occurrences,
  };
}

function compareRanked(
  left: RankedMatch,
  right: RankedMatch,
  plan: KnowledgeQueryPlanV1
): number {
  if (plan.orderBy) {
    const leftValue = queryField(left.object, plan.orderBy.field);
    const rightValue = queryField(right.object, plan.orderBy.field);
    const comparison = compareScalars(leftValue, rightValue);
    // Missing values sort after present values in both directions, so DESC
    // only reverses the order of present values.
    if (comparison !== 0)
      return plan.orderBy.direction === 'desc' &&
        isScalar(leftValue) &&
        isScalar(rightValue)
        ? -comparison
        : comparison;
  }
  if (plan.textQuery?.rank === 'relevance' && left.score && right.score) {
    const byMatched = right.score.matched - left.score.matched;
    if (byMatched !== 0) return byMatched;
    const byTitle = right.score.title - left.score.title;
    if (byTitle !== 0) return byTitle;
    const byBody = right.score.body - left.score.body;
    if (byBody !== 0) return byBody;
  }
  return compareUtf8Text(left.object.id, right.object.id);
}

function decodedLower(object: KnowledgeObjectV1): string {
  return getTextDecoder().decode(object.bytes).toLowerCase();
}

function pathSegment(object: KnowledgeObjectV1): string {
  const value = object.meta.path;
  if (typeof value !== 'string') return '';
  const parts = value.split(/[\\/]/u).filter((part) => part.length > 0);
  return parts[parts.length - 1] ?? '';
}

function termHits(
  text: string,
  terms: KnowledgeTextQueryTermV1[]
): { matched: number; occurrences: number } {
  let matched = 0;
  let occurrences = 0;
  for (const term of terms) {
    const count = wholeWordCount(text, term.text);
    if (count > 0) matched += 1;
    occurrences += count;
  }
  return { matched, occurrences };
}

function wholeWordCount(text: string, term: string): number {
  const needle = normalizeQueryText(term);
  const haystack = normalizeQueryText(text);
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) break;
    // indexOf returns UTF-16 offsets. A neighboring letter can occupy two
    // code units, so test only the code point touching each edge. A combining
    // mark belongs to the letter before it, so it is part of the word too.
    const afterIndex = index + needle.length;
    const before = haystack.slice(Math.max(0, index - 2), index);
    const after = haystack.slice(afterIndex, afterIndex + 2);
    if (!/(?:\p{L}|\p{M})$/u.test(before) && !/^(?:\p{L}|\p{M})/u.test(after))
      count += 1;
    from = index + 1;
  }
  return count;
}

function resolveJoins(
  objects: KnowledgeObjectV1[],
  source: KnowledgeObjectV1,
  joins: KnowledgeQueryJoinV1[]
): Digest[] | undefined {
  if (!joins.length) return [];
  const joined: Digest[] = [];
  for (const join of joins) {
    const value = queryField(source, join.leftField);
    // sameScalar normalizes the candidate text but expects a normalized
    // literal, so normalize the source side the same way WHERE does.
    const left = typeof value === 'string' ? normalizeQueryText(value) : value;
    const matches = objects
      .filter(
        (candidate) =>
          (join.kind === null || candidate.kind === join.kind) &&
          isScalar(left) &&
          sameScalar(queryField(candidate, join.rightField), left)
      )
      .map((candidate) => candidate.id)
      .sort(compareUtf8Text);
    if (!matches.length) return undefined;
    joined.push(...matches);
  }
  return [...new Set(joined)].sort(compareUtf8Text);
}

function queryField(object: KnowledgeObjectV1, field: string): unknown {
  return field === 'id'
    ? object.id
    : field === 'kind'
      ? object.kind
      : object.meta[field.slice(5)];
}
function compareScalars(left: unknown, right: unknown): number {
  const leftMissing = !isScalar(left);
  const rightMissing = !isScalar(right);
  if (leftMissing || rightMissing)
    return leftMissing === rightMissing ? 0 : leftMissing ? 1 : -1;
  if (left === right) return 0;
  if (typeof left === 'number' && typeof right === 'number')
    return left < right ? -1 : 1;
  if (
    (typeof left === 'number' || typeof left === 'bigint') &&
    (typeof right === 'number' || typeof right === 'bigint')
  ) {
    const leftInteger = typeof left === 'bigint' ? left : BigInt(left);
    const rightInteger = typeof right === 'bigint' ? right : BigInt(right);
    return leftInteger < rightInteger ? -1 : 1;
  }
  if (typeof left === 'string' && typeof right === 'string')
    return compareUtf8Text(normalizeQueryText(left), normalizeQueryText(right));
  if (typeof left === 'boolean' && typeof right === 'boolean')
    return left ? 1 : -1;
  return compareUtf8Text(
    scalarKey(left as KnowledgeQueryScalarV1),
    scalarKey(right as KnowledgeQueryScalarV1)
  );
}

function isScalar(value: unknown): value is KnowledgeQueryScalarV1 | bigint {
  return (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'bigint'
  );
}
function sameScalar(actual: unknown, expected: unknown): boolean {
  if (typeof actual === 'bigint' && typeof expected === 'number')
    return Number.isSafeInteger(expected) && actual === BigInt(expected);
  if (typeof actual === 'string' && typeof expected === 'string')
    return normalizeQueryText(actual) === expected;
  return (
    actual === expected ||
    (typeof actual === 'number' &&
      typeof expected === 'number' &&
      Object.is(actual, expected))
  );
}
function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  if (typeof input !== 'object' || input === null) return false;
  try {
    return 'stateRoot' in input && 'objects' in input;
  } catch {
    return false;
  }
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

function ownField(record: Record<string, unknown>, key: string): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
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

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function snapshotDenseArray(value: unknown, message: string): unknown[] {
  let isArr = false;
  let len = 0;
  let keyCount = 0;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) {
      len = (value as unknown[]).length;
      if (
        typeof len === 'number' &&
        Number.isSafeInteger(len) &&
        len >= 0 &&
        !Object.is(len, -0)
      ) {
        keyCount = Object.keys(value as object).length;
      }
    }
  } catch {
    throw new Error(message);
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    keyCount < len
  ) {
    throw new Error(message);
  }
  const arr = value as unknown[];
  const out: unknown[] = [];
  for (let index = 0; index < len; index += 1) {
    let present = false;
    let item: unknown;
    let afterLen = -1;
    try {
      present = REFLECT_APPLY(HAS_OWN, arr, [index]);
      if (present) {
        item = arr[index];
        afterLen = arr.length;
      }
    } catch {
      throw new Error(message);
    }
    if (!present || afterLen !== len) {
      throw new Error(message);
    }
    out.push(item);
  }
  return out;
}
