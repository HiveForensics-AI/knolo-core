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
  collapseUnicode17WhiteSpace,
  foldUnicodeNfkcCasefoldV2,
  isUnicode17WordCodePoint,
} from './unicode_nfkc_casefold_v2.js';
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
/**
 * How a textQuery compares words. A plan without `matcher` uses
 * `legacy-v1`, the matcher every textQuery plan used before this field
 * existed. Replay never adds the field, so recorded plan roots stay valid.
 * `unicode-nfkc-v2` folds the text, the path segment and every term with
 * toNFKC_Casefold from frozen Unicode 17.0 tables (after the UAX #15
 * Stream-Safe step), collapses Unicode White_Space and reads word boundaries
 * as whole code points. See KIP-0007.
 */
export const KNOWLEDGE_TEXT_QUERY_MATCHERS_V1 = Object.freeze([
  'legacy-v1',
  'unicode-nfkc-v2',
] as const);
export type KnowledgeTextQueryMatcherV1 =
  (typeof KNOWLEDGE_TEXT_QUERY_MATCHERS_V1)[number];
export type KnowledgeTextQueryV1 = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  rank: KnowledgeTextQueryRankV1;
  matcher?: KnowledgeTextQueryMatcherV1;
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
  const rankByRelevance = plan.textQuery?.rank === 'relevance';
  // Terms are folded once per query, and each object's text once per query.
  const textQuery = plan.textQuery
    ? prepareTextQuery(plan.textQuery, rankByRelevance)
    : undefined;
  const matched = image.objects
    .filter((object) => candidates === undefined || candidates.has(object.id))
    .filter((object) => matchesPlan(object, plan, textQuery))
    .map((object) => ({
      object,
      joinedObjectIds: resolveJoins(image.objects, object, plan.joins ?? []),
      score:
        rankByRelevance && textQuery
          ? relevanceScore(object, textQuery)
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
  if (!result || result.version !== 1 || result.stateRoot !== image.stateRoot)
    throw new Error('V5 query result state root mismatch.');
  const expected = queryKnowledgeImageV5(image, result.plan);
  // Undefined values are omitted, matching a missing field. Every other
  // enumerable field stays in the canonical bytes, so an extra field fails.
  const normalizeHits = (hits: readonly object[]): CborValue[] =>
    hits.map((hit) => {
      const normalized: { [key: string]: CborValue } = {};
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
  if (!plan || plan.version !== 1 || plan.source !== 'knowledge-image-v5')
    throw new Error('Malformed V5 query plan.');
  if (plan.textQuery === undefined) return;
  if (plan.search !== null)
    throw new Error('V5 query plan cannot set search and textQuery together.');
  const textQuery = plan.textQuery;
  if (!textQuery || typeof textQuery !== 'object')
    throw new Error('Malformed V5 text query.');
  // Own properties only: a key inherited from Object.prototype is not part of
  // the plan's canonical bytes and must not change how the plan executes.
  const mode = ownValue(textQuery, 'mode');
  const rank = ownValue(textQuery, 'rank');
  const terms = ownValue(textQuery, 'terms');
  if (
    (mode !== 'all' && mode !== 'any' && mode !== 'partial') ||
    (rank !== 'id' && rank !== 'relevance') ||
    !Array.isArray(terms)
  ) {
    throw new Error('Malformed V5 text query.');
  }
  for (const key of Object.keys(textQuery)) {
    if (!TEXT_QUERY_KEYS.has(key))
      throw new Error(
        `Unknown V5 text query key ${describeForError(key)}. Allowed keys: mode, terms, rank, matcher.`
      );
  }
  if (hasOwn(textQuery, 'matcher')) {
    const matcher: unknown = textQuery.matcher;
    if (
      typeof matcher !== 'string' ||
      !(KNOWLEDGE_TEXT_QUERY_MATCHERS_V1 as readonly string[]).includes(matcher)
    )
      throw new Error(
        `Unsupported V5 text query matcher ${describeForError(matcher)}. Use 'legacy-v1' or 'unicode-nfkc-v2', or omit matcher for legacy-v1.`
      );
  }
  for (const term of terms as unknown[]) {
    const text = term && typeof term === 'object' ? ownValue(term, 'text') : 0;
    if (
      typeof text !== 'string' ||
      text.length === 0 ||
      typeof ownValue(term as object, 'phrase') !== 'boolean'
    )
      throw new Error('Malformed V5 text query term.');
  }
}

const hasOwnProperty = Object.prototype.hasOwnProperty;

function hasOwn(value: object, key: string): boolean {
  return hasOwnProperty.call(value, key);
}

function ownValue(value: object, key: string): unknown {
  return hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/**
 * The matcher a validated textQuery runs with. Only an own 'matcher' key
 * counts, so a polluted Object.prototype cannot turn a legacy plan into a
 * unicode-nfkc-v2 plan.
 */
export function textQueryMatcherOfV1(
  textQuery: KnowledgeTextQueryV1 | undefined
): KnowledgeTextQueryMatcherV1 {
  return !!textQuery &&
    typeof textQuery === 'object' &&
    hasOwn(textQuery, 'matcher') &&
    textQuery.matcher === 'unicode-nfkc-v2'
    ? 'unicode-nfkc-v2'
    : 'legacy-v1';
}

const TEXT_QUERY_KEYS = new Set(['mode', 'terms', 'rank', 'matcher']);

// Error messages quote untrusted plan values. Keep them short and printable.
function describeForError(value: unknown): string {
  if (typeof value !== 'string')
    return value === null ? 'null' : `of type ${typeof value}`;
  const short = value.length > 40 ? `${value.slice(0, 40)}...` : value;
  return JSON.stringify(short).replace(
    /[^\x20-\x7e]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

function matchesPlan(
  object: KnowledgeObjectV1,
  plan: KnowledgeQueryPlanV1,
  textQuery: PreparedTextQuery | undefined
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
  if (textQuery) return matchesTextQuery(object, textQuery);
  if (plan.search !== null) {
    const text = normalizeQueryText(getTextDecoder().decode(object.bytes));
    if (!plan.search.split(' ').every((term) => text.includes(term)))
      return false;
  }
  return true;
}

function matchesTextQuery(
  object: KnowledgeObjectV1,
  textQuery: PreparedTextQuery
): boolean {
  if (textQuery.terms.length === 0) return false;
  const matched = termHits(textQuery, textQuery.foldObject(object)).matched;
  const ok =
    textQuery.mode === 'all' ? matched === textQuery.terms.length : matched > 0;
  // Folded text can be much longer than the source (U+FDFA folds to 18
  // code units), so only a hit keeps it for ranking.
  if (!ok) textQuery.release(object);
  return ok;
}

type RelevanceScore = { matched: number; title: number; body: number };
type RankedMatch = { object: KnowledgeObjectV1; score?: RelevanceScore };

// The title is the folded last path segment, a newline, and the first line
// of the folded text. The body is every later line. Lines split on \n or
// \r\n after folding.
function relevanceScore(
  object: KnowledgeObjectV1,
  textQuery: PreparedTextQuery
): RelevanceScore {
  const raw = textQuery.foldObject(object);
  textQuery.release(object);
  const lines = raw.split(/\r?\n/u);
  const title = `${textQuery.fold(pathSegment(object))}\n${lines[0] ?? ''}`;
  return {
    matched: termHits(textQuery, raw).matched,
    title: termHits(textQuery, title).occurrences,
    body: termHits(textQuery, lines.slice(1).join('\n')).occurrences,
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

function decodeText(object: KnowledgeObjectV1): string {
  return getTextDecoder().decode(object.bytes);
}

function pathSegment(object: KnowledgeObjectV1): string {
  const value = object.meta.path;
  if (typeof value !== 'string') return '';
  const parts = value.split(/[\\/]/u).filter((part) => part.length > 0);
  return parts[parts.length - 1] ?? '';
}

// A textQuery prepared once per query: the matcher is chosen, every term is
// folded once, and each object's decoded text is folded at most once.
type PreparedTextQuery = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  fold(text: string): string;
  foldObject(object: KnowledgeObjectV1): string;
  // Drops the cached folded text of an object that no longer needs it.
  release(object: KnowledgeObjectV1): void;
  // Prepares folded text once for all terms (White_Space collapse for v2).
  haystack(foldedText: string): string;
  // Counts whole-word occurrences of terms[termIndex] in a prepared haystack.
  count(haystack: string, termIndex: number): number;
};

function prepareTextQuery(
  textQuery: KnowledgeTextQueryV1,
  keepFolded: boolean
): PreparedTextQuery {
  const terms = textQuery.terms;
  const v2 = textQueryMatcherOfV1(textQuery) === 'unicode-nfkc-v2';
  // legacy-v1 is the matcher every textQuery plan used before
  // textQuery.matcher existed. It must stay byte-for-byte compatible with
  // recorded plan and result roots.
  const fold = v2
    ? foldUnicodeNfkcCasefoldV2
    : (text: string) => text.toLowerCase();
  const needles = v2
    ? terms.map((term) =>
        collapseUnicode17WhiteSpace(foldUnicodeNfkcCasefoldV2(term.text))
      )
    : [];
  const folded = new Map<KnowledgeObjectV1, string>();
  return {
    mode: textQuery.mode,
    terms,
    fold,
    foldObject(object) {
      let text = folded.get(object);
      if (text === undefined) {
        text = fold(decodeText(object));
        if (keepFolded) folded.set(object, text);
      }
      return text;
    },
    release(object) {
      folded.delete(object);
    },
    haystack: v2 ? collapseUnicode17WhiteSpace : (text) => text,
    count: v2
      ? (haystack, termIndex) => wholeWordCountV2(haystack, needles[termIndex])
      : (text, termIndex) => wholeWordCount(text, terms[termIndex].text),
  };
}

function termHits(
  textQuery: PreparedTextQuery,
  text: string
): { matched: number; occurrences: number } {
  let matched = 0;
  let occurrences = 0;
  const haystack = textQuery.haystack(text);
  for (let index = 0; index < textQuery.terms.length; index++) {
    const count = textQuery.count(haystack, index);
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
    const before = index === 0 ? '' : (haystack[index - 1] ?? '');
    const afterIndex = index + needle.length;
    const after =
      afterIndex >= haystack.length ? '' : (haystack[afterIndex] ?? '');
    if (!isLetter(before) && !isLetter(after)) count += 1;
    from = index + 1;
  }
  return count;
}

function isLetter(char: string): boolean {
  return char !== '' && /\p{L}/u.test(char);
}

// haystack is folded text and needle a folded term, both with White_Space
// collapsed.
// Matches may overlap: the search resumes one code unit after each match
// start. A Unicode 17.0 letter or mark (General_Category L* or M*) on either
// side, read as a whole code point, means the match is inside a longer word.
// Digits, underscore, punctuation and symbols are boundaries.
function wholeWordCountV2(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) break;
    const after = index + needle.length;
    if (
      !(
        index > 0 && isUnicode17WordCodePoint(codePointBefore(haystack, index))
      ) &&
      !(
        after < haystack.length &&
        isUnicode17WordCodePoint(haystack.codePointAt(after) as number)
      )
    )
      count += 1;
    from = index + 1;
  }
  return count;
}

function codePointBefore(text: string, index: number): number {
  const low = text.charCodeAt(index - 1);
  if (low >= 0xdc00 && low <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff)
      return (high - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
  }
  return low;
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
  return scalarKey(left as KnowledgeQueryScalarV1).localeCompare(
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
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}
