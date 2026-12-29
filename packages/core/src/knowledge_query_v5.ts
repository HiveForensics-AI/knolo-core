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
  const planRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  const hits: KnowledgeQueryHitV1[] = [];
  const resolveJoins = createJoinResolver(image.objects, plan.joins ?? []);
  for (const object of orderedMatches(image.objects, plan, candidates)) {
    const joinedObjectIds = resolveJoins(object);
    if (!joinedObjectIds) continue;
    const hit: KnowledgeQueryHitV1 = { objectId: object.id, kind: object.kind };
    if (joinedObjectIds.length) hit.joinedObjectIds = joinedObjectIds;
    hits.push(hit);
    if (hits.length === plan.limit) break;
  }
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
  if (!result || result.version !== 1 || result.stateRoot !== image.stateRoot)
    throw new Error('V5 query result state root mismatch.');
  const expected = queryKnowledgeImageV5(image, result.plan);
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
  const actualHits = canonicalCbor(normalizeHits(result.hits));
  const hitsMatch =
    expectedHits.length === actualHits.length &&
    expectedHits.every((byte, index) => byte === actualHits[index]);
  if (
    expected.planRoot !== result.planRoot ||
    expected.resultRoot !== result.resultRoot ||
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
  if (token.value === 'true') return true;
  if (token.value === 'false') return false;
  if (token.value === 'null') return null;
  if (/^-?\d+$/u.test(token.value)) {
    const value = Number(token.value);
    if (Number.isSafeInteger(value)) return value;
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
function scalarKey(value: KnowledgeQueryScalarV1 | bigint): string {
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
  if (!plan || plan.version !== 1 || plan.source !== 'knowledge-image-v5')
    throw new Error('Malformed V5 query plan.');
  // A caller can pass a plan object directly, so check what the EQL parser would have checked.
  if (
    !Number.isSafeInteger(plan.limit) ||
    Object.is(plan.limit, -0) ||
    plan.limit < 1 ||
    plan.limit > 1000
  )
    throw new Error('V5 query plan limit must be between 1 and 1000.');
  if (
    (plan.kind !== null && typeof plan.kind !== 'string') ||
    !Array.isArray(plan.filters) ||
    (plan.search !== null &&
      (typeof plan.search !== 'string' || plan.search.length === 0))
  )
    throw new Error('Malformed V5 query plan.');
  if (
    plan.orderBy !== undefined &&
    (!plan.orderBy ||
      typeof plan.orderBy.field !== 'string' ||
      (plan.orderBy.direction !== 'asc' && plan.orderBy.direction !== 'desc'))
  )
    throw new Error('Malformed V5 query plan ordering.');
  if (plan.textQuery === undefined) return;
  if (plan.search !== null)
    throw new Error('V5 query plan cannot set search and textQuery together.');
  const textQuery = plan.textQuery;
  if (
    !textQuery ||
    (textQuery.mode !== 'all' &&
      textQuery.mode !== 'any' &&
      textQuery.mode !== 'partial') ||
    (textQuery.rank !== 'id' && textQuery.rank !== 'relevance') ||
    !Array.isArray(textQuery.terms)
  ) {
    throw new Error('Malformed V5 text query.');
  }
  for (const term of textQuery.terms) {
    if (
      !term ||
      typeof term.text !== 'string' ||
      term.text.length === 0 ||
      typeof term.phrase !== 'boolean'
    )
      throw new Error('Malformed V5 text query term.');
  }
}

// A join can disqualify a source, but it cannot change its rank. Visit
// sources in result order so the caller can stop after LIMIT successful joins.
function* orderedMatches(
  objects: KnowledgeObjectV1[],
  plan: KnowledgeQueryPlanV1,
  candidates?: Set<Digest>
): Generator<KnowledgeObjectV1> {
  const { orderBy, textQuery } = plan;
  const eligible = (object: KnowledgeObjectV1) =>
    (!candidates || candidates.has(object.id)) && matchesFilters(object, plan);

  // The writer emits objects in id order. A mounted image need not.
  const byId = objects.every((row, i) => i === 0 || objects[i - 1].id <= row.id)
    ? objects
    : [...objects].sort((a, b) => compareUtf8Text(a.id, b.id));
  const rank = textQuery?.rank === 'relevance';
  if (orderBy?.field === 'id' || (!orderBy && !rank)) {
    const reverse = orderBy?.direction === 'desc';
    for (let i = 0; i < byId.length; i++) {
      const object = byId[reverse ? byId.length - 1 - i : i];
      if (eligible(object) && matchesText(object, plan)) yield object;
    }
    return;
  }

  const sources = byId.filter(eligible);
  const groups = orderBy ? orderedGroups(sources, orderBy) : [sources];
  for (const group of groups) {
    if (rank && group.length > 1) {
      yield* rankGroup(group, textQuery);
    } else {
      for (const object of group) {
        if (matchesText(object, plan)) yield object;
      }
    }
  }
}

// Relevance only breaks ties in the primary order. Stable sorting keeps
// equal scores in ascending id order.
function* rankGroup(
  group: KnowledgeObjectV1[],
  query: KnowledgeTextQueryV1
): Generator<KnowledgeObjectV1> {
  const ranked = [];
  for (const object of group) {
    const score = relevanceScore(object, query);
    if (score) ranked.push({ object, score });
  }
  ranked.sort(
    (a, b) =>
      b.score.matched - a.score.matched ||
      b.score.title - a.score.title ||
      b.score.body - a.score.body
  );
  for (const row of ranked) yield row.object;
}

type FieldKey = KnowledgeQueryScalarV1 | bigint;
type FieldGroups = Map<FieldKey, KnowledgeObjectV1[]>;

// ORDER BY ties and JOIN equality use the same normalized scalar values.
// Mounted integers are bigint. Null is a value, missing fields are not.
function fieldKey(
  object: KnowledgeObjectV1,
  field: string
): FieldKey | undefined {
  const value = queryField(object, field);
  if (!isScalar(value)) return undefined;
  return typeof value === 'string' ? normalizeQueryText(value) : value;
}

function groupByField(
  objects: KnowledgeObjectV1[],
  field: string,
  kind: string | null
) {
  const groups: FieldGroups = new Map();
  const missing: KnowledgeObjectV1[] = [];
  for (const object of objects) {
    if (kind !== null && object.kind !== kind) continue;
    const key = fieldKey(object, field);
    if (key === undefined) {
      missing.push(object);
      continue;
    }
    const group = groups.get(key);
    if (group) group.push(object);
    else groups.set(key, [object]);
  }
  return { groups, missing };
}

function* orderedGroups(
  objects: KnowledgeObjectV1[],
  order: KnowledgeQueryOrderV1
): Generator<KnowledgeObjectV1[]> {
  const { groups, missing } = groupByField(objects, order.field, null);
  const entries = [...groups];
  const direction = order.direction === 'asc' ? 1 : -1;
  entries.sort(([a], [b]) => direction * compareScalars(a, b));
  for (const [, group] of entries) yield group;
  if (missing.length) yield missing;
}

function matchesFilters(
  object: KnowledgeObjectV1,
  plan: KnowledgeQueryPlanV1
): boolean {
  if (plan.kind !== null && object.kind !== plan.kind) return false;
  for (const filter of plan.filters) {
    const actual = queryField(object, filter.field);
    if (!isScalar(actual) || !sameScalar(actual, filter.value)) return false;
  }
  return true;
}

function matchesText(
  object: KnowledgeObjectV1,
  plan: KnowledgeQueryPlanV1
): boolean {
  if (plan.textQuery)
    return matchingTerms(decodedLower(object), plan.textQuery) > 0;
  if (plan.search === null) return true;
  const text = normalizeQueryText(getTextDecoder().decode(object.bytes));
  return plan.search.split(' ').every((term) => text.includes(term));
}

function matchingTerms(text: string, query: KnowledgeTextQueryV1): number {
  const { matched } = termHits(text, query.terms);
  return query.mode === 'all' && matched < query.terms.length ? 0 : matched;
}

function relevanceScore(
  object: KnowledgeObjectV1,
  query: KnowledgeTextQueryV1
) {
  const raw = decodedLower(object);
  const matched = matchingTerms(raw, query);
  if (!matched) return;
  const lines = raw.split(/\r?\n/u);
  const title = `${pathSegment(object).toLowerCase()}\n${lines[0] ?? ''}`;
  return {
    matched,
    title: termHits(title, query.terms).occurrences,
    body: termHits(lines.slice(1).join('\n'), query.terms).occurrences,
  };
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
  const normalized = normalizeQueryText(text);
  let matched = 0;
  let occurrences = 0;
  for (const term of terms) {
    const count = wholeWordCount(normalized, term.text);
    if (count > 0) matched += 1;
    occurrences += count;
  }
  return { matched, occurrences };
}

function wholeWordCount(haystack: string, term: string): number {
  const needle = normalizeQueryText(term);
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

function createJoinResolver(
  objects: KnowledgeObjectV1[],
  joins: KnowledgeQueryJoinV1[]
) {
  const targets = new Map<KnowledgeQueryJoinV1, FieldGroups>();
  return (source: KnowledgeObjectV1): Digest[] | undefined => {
    if (!joins.length) return [];
    const matchedGroups: KnowledgeObjectV1[][] = [];
    for (const join of joins) {
      const key = fieldKey(source, join.leftField);
      if (key === undefined) return undefined;
      // Index each clause only when reached, over the whole image. The
      // candidate filter applies to sources, not their join targets.
      let groups = targets.get(join);
      if (!groups) {
        groups = groupByField(objects, join.rightField, join.kind).groups;
        targets.set(join, groups);
      }
      const matches = groups.get(key);
      if (!matches) return undefined;
      matchedGroups.push(matches);
    }
    // A later clause can reject the row even if the first matches many IDs.
    const joined = new Set<Digest>();
    for (const matches of matchedGroups) {
      for (const match of matches) joined.add(match.id);
    }
    // Verified IDs are ASCII digests.
    return [...joined].sort();
  };
}

function queryField(object: KnowledgeObjectV1, field: string): unknown {
  return field === 'id'
    ? object.id
    : field === 'kind'
      ? object.kind
      : object.meta[field.slice(5)];
}
function compareScalars(left: FieldKey, right: FieldKey): number {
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
  if (typeof left === 'string' && typeof right === 'string') {
    // UTF-16 and UTF-8 order agree for BMP strings.
    if (/[\uD800-\uDFFF]/.test(left) || /[\uD800-\uDFFF]/.test(right))
      return compareUtf8Text(left, right);
    return left < right ? -1 : 1;
  }
  if (typeof left === 'boolean' && typeof right === 'boolean')
    return left ? 1 : -1;
  return compareUtf8Text(scalarKey(left), scalarKey(right));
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
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}
