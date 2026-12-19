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
  matcher?: 'legacy-v1';
};
export type KnowledgeTextQueryV2 = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  rank: KnowledgeTextQueryRankV1;
  matcher: 'unicode-nfkc-v2';
};
export type KnowledgeTextQueryV5 = KnowledgeTextQueryV1 | KnowledgeTextQueryV2;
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
export type KnowledgeQueryPlanV2 = {
  version: 2;
  source: 'knowledge-image-v5';
  kind: string | null;
  filters: KnowledgeQueryFilterV1[];
  search: null;
  limit: number;
  orderBy?: KnowledgeQueryOrderV1;
  joins?: KnowledgeQueryJoinV1[];
  textQuery: KnowledgeTextQueryV2;
};
export type KnowledgeQueryPlanV5 = KnowledgeQueryPlanV1 | KnowledgeQueryPlanV2;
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
export type KnowledgeQueryResultV2 = {
  version: 1;
  stateRoot: Digest;
  plan: KnowledgeQueryPlanV2;
  planRoot: Digest;
  hits: KnowledgeQueryHitV1[];
  resultRoot: Digest;
};
export type KnowledgeQueryResultV5 =
  KnowledgeQueryResultV1 | KnowledgeQueryResultV2;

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
  const kindToken = tokenAtV1(tokens, cursor++);
  if (!kindToken || kindToken.type !== 'word')
    throw new Error('V5 EQL FROM requires an object kind or *.');
  const kind =
    kindToken.value === '*' ? null : normalizeQueryText(kindToken.value);
  if (kind !== null && !kind)
    throw new Error('V5 EQL object kind cannot be empty.');

  const filters: KnowledgeQueryFilterV1[] = [];
  const joins: KnowledgeQueryJoinV1[] = [];
  while (isWord(tokenAtV1(tokens, cursor), 'JOIN')) {
    cursor++;
    const joinKindToken = tokenAtV1(tokens, cursor++);
    if (!joinKindToken || joinKindToken.type !== 'word')
      throw new Error('V5 EQL JOIN requires an object kind or *.');
    const joinKind =
      joinKindToken.value === '*'
        ? null
        : normalizeQueryText(joinKindToken.value);
    if (joinKind !== null && !joinKind)
      throw new Error('V5 EQL JOIN object kind cannot be empty.');
    if (!isWord(tokenAtV1(tokens, cursor), 'ON'))
      throw new Error('V5 EQL JOIN requires ON.');
    cursor++;
    const leftField = tokenAtV1(tokens, cursor++);
    if (
      !leftField ||
      leftField.type !== 'word' ||
      !isSupportedField(leftField.value)
    )
      throw new Error(
        `Unsupported V5 EQL join field: ${leftField?.value ?? ''}.`
      );
    const operator = tokenAtV1(tokens, cursor++);
    if (!operator || operator.type !== 'equals')
      throw new Error('V5 EQL JOIN currently supports only equality (=).');
    const rightField = tokenAtV1(tokens, cursor++);
    if (
      !rightField ||
      rightField.type !== 'word' ||
      !isSupportedField(rightField.value)
    )
      throw new Error(
        `Unsupported V5 EQL join field: ${rightField?.value ?? ''}.`
      );
    appendV1(joins, {
      kind: joinKind,
      leftField: normalizeField(leftField.value),
      rightField: normalizeField(rightField.value),
    });
    if (joins.length > 4)
      throw new Error('V5 EQL JOIN is limited to 4 clauses.');
  }
  if (isWord(tokenAtV1(tokens, cursor), 'WHERE')) {
    cursor++;
    while (true) {
      const field = tokenAtV1(tokens, cursor++);
      if (!field || field.type !== 'word' || !isSupportedField(field.value))
        throw new Error(`Unsupported V5 EQL field: ${field?.value ?? ''}.`);
      const operator = tokenAtV1(tokens, cursor++);
      if (!operator || operator.type !== 'equals')
        throw new Error('V5 EQL WHERE currently supports only equality (=).');
      appendV1(filters, {
        field: normalizeField(field.value),
        op: '=',
        value: parseLiteral(tokenAtV1(tokens, cursor++)),
      });
      if (isWord(tokenAtV1(tokens, cursor), 'AND')) {
        cursor++;
        continue;
      }
      break;
    }
  }

  let search: string | null = null;
  if (isWord(tokenAtV1(tokens, cursor), 'SEARCH')) {
    cursor++;
    const token = tokenAtV1(tokens, cursor++);
    if (!token || token.type !== 'string')
      throw new Error('V5 EQL SEARCH requires a quoted string.');
    search = normalizeQueryText(token.value);
    if (!search) throw new Error('V5 EQL SEARCH cannot be empty.');
  }

  let orderBy: KnowledgeQueryOrderV1 | undefined;
  if (isWord(tokenAtV1(tokens, cursor), 'ORDER')) {
    cursor++;
    if (!isWord(tokenAtV1(tokens, cursor), 'BY'))
      throw new Error('V5 EQL ORDER requires BY.');
    cursor++;
    const field = tokenAtV1(tokens, cursor++);
    if (!field || field.type !== 'word' || !isSupportedField(field.value))
      throw new Error(`Unsupported V5 EQL order field: ${field?.value ?? ''}.`);
    let direction: KnowledgeQueryOrderV1['direction'] = 'asc';
    if (
      isWord(tokenAtV1(tokens, cursor), 'ASC') ||
      isWord(tokenAtV1(tokens, cursor), 'DESC')
    )
      direction = (
        tokenAtV1(tokens, cursor++) as Token
      ).value.toLowerCase() as KnowledgeQueryOrderV1['direction'];
    orderBy = { field: normalizeField(field.value), direction };
  }

  let limit = DEFAULT_LIMIT;
  if (isWord(tokenAtV1(tokens, cursor), 'LIMIT')) {
    cursor++;
    const token = tokenAtV1(tokens, cursor++);
    if (!token || token.type !== 'word' || !/^\d+$/.test(token.value))
      throw new Error('V5 EQL LIMIT requires a positive integer.');
    limit = Number(token.value);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT)
      throw new Error(`V5 EQL LIMIT must be between 1 and ${MAX_LIMIT}.`);
  }
  if (cursor !== tokens.length)
    throw new Error(
      `Unexpected V5 EQL token: ${tokenAtV1(tokens, cursor)?.value ?? ''}.`
    );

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

/** Internal: the error message of a malformed plan given to the query. */
export const QUERY_PLAN_MALFORMED_V1 =
  'V5 query plan must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';
/** Internal: the error message of a malformed query result. */
export const QUERY_RESULT_MALFORMED_V1 =
  'V5 query result must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';

export function queryKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  expression: string | KnowledgeQueryPlanV1,
  index?: KnowledgeQueryIndexV1
): KnowledgeQueryResultV1;
export function queryKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  expression: KnowledgeQueryPlanV2,
  index?: KnowledgeQueryIndexV1
): KnowledgeQueryResultV2;
export function queryKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  expression: string | KnowledgeQueryPlanV5,
  index?: KnowledgeQueryIndexV1
): KnowledgeQueryResultV5;
export function queryKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  expression: string | KnowledgeQueryPlanV5,
  index?: KnowledgeQueryIndexV1
): KnowledgeQueryResultV5 {
  const image = isKnowledgeImage(input)
    ? mountKnowledgeImageV5(input.bytes)
    : mountKnowledgeImageV5(input);
  // A plan parsed from EQL goes through the same snapshot as a plan object,
  // so every plan that is validated and runs is a null-prototype copy. For
  // EQL, result.plan stays the parser's fresh plan object, as on main: it
  // holds the same own data (same canonical bytes) and no caller holds it.
  const parsed =
    typeof expression === 'string'
      ? parseKnowledgeQueryV5(expression)
      : undefined;
  const plan = snapshotPlanV1(
    parsed ?? (expression as KnowledgeQueryPlanV5),
    QUERY_PLAN_MALFORMED_V1
  );
  assertExecutablePlan(plan);
  if (index) verifyKnowledgeQueryIndexV5(image, index);
  const candidates = index
    ? candidateObjectIdsForKnowledgeQueryIndexV1(index, plan)
    : undefined;
  const planRoot = digestDomain(
    'query-plan',
    canonicalCbor(plan as unknown as CborValue)
  );
  // A falsy joins is ignored, as on main (checked above: otherwise an array).
  const joins: KnowledgeQueryJoinV1[] = plan.joins ? plan.joins : [];
  const rankByRelevance = plan.textQuery?.rank === 'relevance';
  // unicode-nfkc-v2 terms are folded once per query (legacy-v1 keeps per-call normalization).
  const textQuery = plan.textQuery
    ? prepareTextQuery(plan.textQuery)
    : undefined;
  const ranked: Array<{
    object: KnowledgeObjectV1;
    joinedObjectIds: Digest[];
    score: RelevanceScore | undefined;
  }> = [];
  for (const object of image.objects) {
    if (candidates !== undefined && !candidates.has(object.id)) continue;
    if (!matchesPlanFiltersAndSearch(object, plan, textQuery !== undefined))
      continue;
    let score: RelevanceScore | undefined;
    if (textQuery) {
      if (textQuery.terms.length === 0) continue;
      const folded = textQuery.foldObject(object);
      const matchedTerms = termHits(textQuery, folded).matched;
      const ok =
        textQuery.mode === 'all'
          ? matchedTerms === textQuery.terms.length
          : matchedTerms > 0;
      if (!ok) continue;
      const joinedObjectIds = resolveJoins(image.objects, object, joins);
      if (joinedObjectIds === undefined) continue;
      if (rankByRelevance) {
        score = relevanceScoreFromFolded(
          object,
          textQuery,
          folded,
          matchedTerms
        );
      }
      ranked.push({ object, joinedObjectIds, score });
      continue;
    }
    const joinedObjectIds = resolveJoins(image.objects, object, joins);
    if (joinedObjectIds === undefined) continue;
    ranked.push({ object, joinedObjectIds, score: undefined });
  }
  const matched = ranked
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
    ...(joins.length
      ? {
          joinedObjectIds: hits.map((hit) => hit.joinedObjectIds ?? []),
        }
      : {}),
  };
  const resultRoot = digestDomain(
    'query-result',
    canonicalCbor({
      ...resultBody,
    } as unknown as CborValue)
  );
  return {
    version: 1,
    stateRoot: image.stateRoot,
    plan: parsed ?? plan,
    planRoot,
    hits,
    resultRoot,
  } as KnowledgeQueryResultV5;
}

export function verifyKnowledgeQueryResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  result: KnowledgeQueryResultV5
): void {
  const image = isKnowledgeImage(input)
    ? mountKnowledgeImageV5(input.bytes)
    : mountKnowledgeImageV5(input);
  // The result is snapshotted once, so every field is read once and the plan,
  // roots and hits that are checked are the ones the caller passed.
  const snapshot = snapshotRecordOnceV1(result, QUERY_RESULT_MALFORMED_V1, {
    role: 'result',
    planMalformed: QUERY_PLAN_MALFORMED_V1,
  }) as KnowledgeQueryResultV5 | undefined;
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    snapshot.version !== 1 ||
    snapshot.stateRoot !== image.stateRoot
  )
    throw new Error('V5 query result state root mismatch.');
  // A result holds the plan object that ran, never an EQL string: a plan
  // that is not a record is rejected before it is replayed, so no field is
  // read from String.prototype or another prototype.
  const plan: unknown = snapshot.plan;
  if (!isRecordValueV1(plan)) throw new Error(QUERY_PLAN_MALFORMED_V1);
  const expected = queryKnowledgeImageV5(image, plan as KnowledgeQueryPlanV5);
  // hits must be an array of records before a hit field is read.
  const hits: unknown = snapshot.hits;
  let hitsMatch = arrayIsArray(hits);
  for (let index = 0; hitsMatch && index < (hits as unknown[]).length; index++)
    if (!isRecordValueV1((hits as unknown[])[index])) hitsMatch = false;
  if (hitsMatch) {
    const expectedHits = canonicalCbor(normalizeHitsV1(expected.hits));
    const actualHits = canonicalCbor(normalizeHitsV1(hits as object[]));
    hitsMatch =
      expectedHits.length === actualHits.length &&
      expectedHits.every((byte, index) => byte === actualHits[index]);
  }
  if (
    expected.planRoot !== snapshot.planRoot ||
    expected.resultRoot !== snapshot.resultRoot ||
    !hitsMatch
  ) {
    throw new Error('V5 query result root mismatch.');
  }
}

// Undefined values are omitted, matching a missing field. Every other own
// field stays in the canonical bytes, so an extra field fails. The copies are
// null-prototype records written with defineProperty, so a "__proto__" key
// stays an own field.
function normalizeHitsV1(hits: readonly object[]): CborValue[] {
  const out: CborValue[] = [];
  for (let index = 0; index < hits.length; index++) {
    const hit = hits[index];
    const normalized = objectCreate(null) as { [key: string]: CborValue };
    const keys = reflectOwnKeys(hit);
    for (let at = 0; at < keys.length; at++) {
      const key = keys[at];
      if (typeof key !== 'string') continue;
      const value = dataValueV1(reflectGetOwnPropertyDescriptor(hit, key));
      if (value !== undefined) defineDataV1(normalized, key, value, true);
    }
    defineDataV1(out, `${index}`, normalized, true);
  }
  return out;
}

type Token = { type: 'word' | 'string' | 'equals'; value: string };

// The parser reads its token list and the EQL string only inside their
// length.
function tokenAtV1(tokens: readonly Token[], index: number): Token | undefined {
  return index < tokens.length ? tokens[index] : undefined;
}
function charAtV1(text: string, index: number): string | undefined {
  return index < text.length ? text[index] : undefined;
}
function appendV1<T>(list: T[], value: T): void {
  defineDataV1(list, `${list.length}`, value, true);
}

function lex(expression: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  while (cursor < expression.length) {
    while (/\s/u.test(charAtV1(expression, cursor) ?? '')) cursor++;
    if (cursor >= expression.length) break;
    if (charAtV1(expression, cursor) === '=') {
      appendV1(tokens, { type: 'equals', value: '=' });
      cursor++;
      continue;
    }
    if (charAtV1(expression, cursor) === '"') {
      cursor++;
      let value = '';
      let closed = false;
      while (cursor < expression.length) {
        const char = charAtV1(expression, cursor++);
        if (char === '"') {
          closed = true;
          break;
        }
        if (char === '\\') {
          const escaped = charAtV1(expression, cursor++);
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
      appendV1(tokens, { type: 'string', value });
      continue;
    }
    const start = cursor;
    while (
      cursor < expression.length &&
      !/\s/u.test(charAtV1(expression, cursor) ?? '') &&
      charAtV1(expression, cursor) !== '='
    )
      cursor++;
    const value = expression.slice(start, cursor);
    if (!/^[A-Za-z0-9_.*-]+$/u.test(value))
      throw new Error(`Invalid V5 EQL token: ${value}.`);
    appendV1(tokens, { type: 'word', value });
  }
  return tokens;
}

function expectWord(tokens: Token[], index: number, expected: string): void {
  if (!isWord(tokenAtV1(tokens, index), expected))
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

// One generic snapshot of a whole plan, taken before any other read.
//
// Threat model: a caller-supplied value may be hostile (accessors, Proxies,
// odd shapes, non-records). The process's own intrinsics are assumed not to
// be polluted, as on main; nothing here claims resistance to global
// prototype pollution.
//
// Within one snapshot invocation, the snapshot reads a caller object's
// prototype, own keys and their descriptors through Reflect, at most once
// per inspected object or key, and classifies values with Array.isArray and
// ArrayBuffer.isView. On an object that is not a Proxy it performs no
// [[Get]], [[HasProperty]] or [[Set]]. For a Proxy, the engine reads traps
// and their results with ordinary reads, so caller code can still run.
// Records are accepted only with prototype Object.prototype or null, arrays
// only with Array.prototype; symbol keys, accessors, non-enumerable own
// properties, functions, cycles, holes and extra array keys are rejected.
// Shared references are copied once per invocation. The snapshot limits the
// number of object references and the nesting on any path (see
// SNAPSHOT_MAX_VISITS_V1 and SNAPSHOT_MAX_DEPTH_V1). Record copies have a
// null prototype.
export function snapshotPlanV1(
  plan: KnowledgeQueryPlanV5,
  malformed: string
): KnowledgeQueryPlanV5 {
  return snapshotRootV1(
    plan,
    malformed,
    snapshotContextV1('plan', undefined)
  ) as KnowledgeQueryPlanV5;
}

// References to built-ins, taken when the module loads. Under the threat model
// above the built-ins are not polluted, so these references are a coding
// convention, not a defence against prototype pollution, and none is claimed:
// every inspection of a caller value goes through Reflect or a plain
// function, never through a method looked up on the caller value.
const functionCall = Function.prototype.call;
const uncurryThisV1 = <A extends unknown[], R>(
  fn: (this: never, ...args: A) => R
): ((self: unknown, ...args: A) => R) =>
  Function.prototype.bind.call(functionCall, fn) as (
    self: unknown,
    ...args: A
  ) => R;
const reflectGetPrototypeOf = Reflect.getPrototypeOf;
const reflectOwnKeys = Reflect.ownKeys;
const reflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const objectDefineProperty = Object.defineProperty;
const objectCreate = Object.create;
const objectHasOwnV1 = uncurryThisV1(
  Object.prototype.hasOwnProperty as (this: never, key: PropertyKey) => boolean
);
const arrayIsArray = Array.isArray;
const arrayBufferIsView = ArrayBuffer.isView;
const numberIsSafeInteger = Number.isSafeInteger;
const stringCharCodeAt = uncurryThisV1(
  String.prototype.charCodeAt as (this: never, index: number) => number
);
const WeakMapV1 = WeakMap;
const weakMapGet = uncurryThisV1(
  WeakMap.prototype.get as (this: never, key: object) => unknown
);
const weakMapSet = uncurryThisV1(
  WeakMap.prototype.set as (this: never, key: object, value: unknown) => unknown
);
const WeakSetV1 = WeakSet;
const weakSetHas = uncurryThisV1(
  WeakSet.prototype.has as (this: never, value: object) => boolean
);
const weakSetAdd = uncurryThisV1(
  WeakSet.prototype.add as (this: never, value: object) => unknown
);
const ErrorV1 = Error;
const objectPrototype = Object.prototype;
const arrayPrototype = Array.prototype;
// Most object references visited by one snapshot (or by one history entry when
// snapshotting a multi-entry query history). Shared references count once per
// reference, not once per path.
const SNAPSHOT_MAX_VISITS_V1 = 1_000_000;
// Most primitive values copied by one snapshot (or by one history entry), so an
// oversized primitive array in an unknown field is rejected before copying.
const SNAPSHOT_MAX_PRIMITIVES_V1 = 5_000_000;
// Most objects nested on one path (the root counts as one), as a guard
// against exhausting the stack here and in later recursive code. It is far
// above the canonical CBOR depth limit plus any envelope, so nothing that
// main can encode is rejected by it.
const SNAPSHOT_MAX_DEPTH_V1 = 1024;

function hasOwnV1(value: object, key: PropertyKey): boolean {
  return objectHasOwnV1(value, key);
}

// A data descriptor: the fresh descriptor Reflect.getOwnPropertyDescriptor
// returns has an own "value" only for a data property.
function isDataDescriptorV1(
  descriptor: PropertyDescriptor | undefined
): descriptor is PropertyDescriptor & { value: unknown } {
  return descriptor !== undefined && hasOwnV1(descriptor, 'value');
}

// Define an own data property, so a "__proto__" key is an own field rather
// than a prototype change. Internal: not exported from the package index.
export function defineDataV1(
  target: object,
  key: string,
  value: unknown,
  enumerable: boolean
): void {
  const descriptor = objectCreate(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = enumerable;
  descriptor.writable = true;
  descriptor.configurable = true;
  objectDefineProperty(target, key, descriptor);
}

// Errors raised by the snapshot itself are null-prototype objects registered
// here with their message. They are recognised by identity: a thrown Proxy or
// any other caller value is not in the map, and nothing is read from it.
const snapshotErrorsV1 = new WeakMapV1<object, string>();
function snapshotErrorV1(message: string): object {
  const error = objectCreate(null) as object;
  weakMapSet(snapshotErrorsV1, error, message);
  return error;
}
function snapshotErrorMessageV1(error: unknown): string | undefined {
  if ((typeof error !== 'object' && typeof error !== 'function') || !error)
    return undefined;
  return weakMapGet(snapshotErrorsV1, error) as string | undefined;
}

// Where the snapshot is, so that a plan inside a query result or a history
// entry keeps the plan error message. Every value is still snapshotted.
// Contexts are null-prototype objects with both keys always own, so reading
// them never consults Object.prototype.
type SnapshotContextV1 = {
  planMalformed: string | undefined;
  role:
    | 'plain'
    | 'result'
    | 'history'
    | 'entries'
    | 'entry'
    | 'plan'
    | 'bundle'
    | 'bundleReceipt'
    | 'bundleRedacted'
    | 'bundleReturned'
    // Inside the returned spans of a query receipt.
    | 'bundleReturnedItem';
};

function childContextV1(
  parent: SnapshotContextV1,
  role: SnapshotContextV1['role']
): SnapshotContextV1 {
  return parent.role === role
    ? parent
    : snapshotContextV1(role, parent.planMalformed);
}

function snapshotContextV1(
  role: SnapshotContextV1['role'],
  planMalformed: string | undefined
): SnapshotContextV1 {
  const ctx = objectCreate(null) as SnapshotContextV1;
  ctx.role = role;
  ctx.planMalformed = planMalformed;
  return ctx;
}

type SnapshotStateV1 = {
  visits: number;
  primitives: number;
  // Caller object -> its copy, or IN_PROGRESS while it is being copied.
  copies: WeakMap<object, unknown>;
  // Caller arrays copied with holes (entries / bundleReturned) so reusing the
  // same sparse array where a dense array is required always fails regardless
  // of key order.
  sparseArrays: WeakSet<object>;
  // Caller object -> the number of nested objects on its deepest path (1 for
  // an object that holds no object), so a shared object reached again deeper
  // down is checked against the depth limit without being walked again.
  heights: WeakMap<object, number>;
  // Set when an earlier value of the same snapshot already failed with one
  // of the messages that main reports, so the first failure in walk order
  // keeps its message without per-key WeakMap overhead.
  mainMessage: string | undefined;
  // Root bundle version/type descriptors captured on their first read
  // ('unread' | 'read' | 'failed') so bundleEnvelopeMessageV1 never re-reads
  // them on error, even when the first descriptor read itself threw.
  bundleVersionState: 'unread' | 'read' | 'failed';
  bundleVersionDescriptor: PropertyDescriptor | undefined;
  bundleTypeState: 'unread' | 'read' | 'failed';
  bundleTypeDescriptor: PropertyDescriptor | undefined;
};
const IN_PROGRESS_V1: object = objectCreate(null) as object;

function snapshotRootV1(
  value: unknown,
  malformed: string,
  ctx: SnapshotContextV1
): unknown {
  const state = objectCreate(null) as SnapshotStateV1;
  state.visits = 0;
  state.primitives = 0;
  state.copies = new WeakMapV1<object, unknown>();
  state.sparseArrays = new WeakSetV1<object>();
  state.heights = new WeakMapV1<object, number>();
  state.mainMessage = undefined;
  state.bundleVersionState = 'unread';
  state.bundleVersionDescriptor = undefined;
  state.bundleTypeState = 'unread';
  state.bundleTypeDescriptor = undefined;
  try {
    if (value === null || typeof value !== 'object' || arrayIsArray(value))
      throw snapshotErrorV1(malformed);
    return snapshotValueV1(value, malformed, 0, state, ctx);
  } catch (error) {
    const mainMessage = state.mainMessage;
    if (
      mainMessage === 'Receipt bundle redaction must name the caller.' &&
      ctx.role === 'bundle'
    ) {
      // main checks the bundle version and type before the redaction, and
      // reads the bundle itself even when its prototype is not plain.
      const envelope = bundleEnvelopeMessageV1(value, state);
      if (envelope !== undefined) throw new ErrorV1(envelope);
    } else if (mainMessage === undefined && ctx.role === 'bundle') {
      const envelope = bundleEnvelopeMessageV1(value, state);
      if (envelope === 'Unsupported receipt bundle.')
        throw new ErrorV1(envelope);
    }
    throw new ErrorV1(
      mainMessage ?? snapshotErrorMessageV1(error) ?? malformed
    );
  }
}

// The message main gives to a bundle whose own version or type is missing or
// unsupported, read from data descriptors only and reusing any descriptor
// already read during the snapshot; undefined when both are fine or cannot
// be read.
function bundleEnvelopeMessageV1(
  bundle: unknown,
  state: SnapshotStateV1
): string | undefined {
  if (bundle === null || typeof bundle !== 'object') return undefined;
  try {
    let version: PropertyDescriptor | undefined;
    if (state.bundleVersionState === 'failed') {
      return undefined;
    } else if (state.bundleVersionState === 'read') {
      version = state.bundleVersionDescriptor;
    } else {
      state.bundleVersionState = 'failed';
      version = reflectGetOwnPropertyDescriptor(bundle, 'version');
      state.bundleVersionState = 'read';
      state.bundleVersionDescriptor = version;
    }
    if (
      !isDataDescriptorV1(version) ||
      version.value !== 'knolo-receipt-bundle-v1'
    )
      return 'Unsupported receipt bundle.';
    let type: PropertyDescriptor | undefined;
    if (state.bundleTypeState === 'failed') {
      return undefined;
    } else if (state.bundleTypeState === 'read') {
      type = state.bundleTypeDescriptor;
    } else {
      state.bundleTypeState = 'failed';
      type = reflectGetOwnPropertyDescriptor(bundle, 'type');
      state.bundleTypeState = 'read';
      state.bundleTypeDescriptor = type;
    }
    if (
      !isDataDescriptorV1(type) ||
      (type.value !== 'openclaw-knolo-query-v1' &&
        type.value !== 'openclaw-knolo-query-v2' &&
        type.value !== 'knolo-mcp-evidence-receipt-v1')
    )
      return 'Unsupported receipt bundle type.';
  } catch {
    return undefined;
  }
  return undefined;
}

// The height of a value already snapshotted: 0 for a primitive.
function snapshotHeightV1(state: SnapshotStateV1, value: unknown): number {
  if (value === null || typeof value !== 'object') return 0;
  return weakMapGet(state.heights, value) as number;
}

// depth is the number of objects above value on the current path (0 for the
// root). An object is accepted only if every path through it holds at most
// SNAPSHOT_MAX_DEPTH_V1 nested objects: depth + its height. This holds for a
// shared object reached again deeper down too, so for a graph whose
// inspection results stay stable the depth decision does not depend on key
// order. The recursion stays within the limit.
function snapshotValueV1(
  value: unknown,
  malformed: string,
  depth: number,
  state: SnapshotStateV1,
  ctx: SnapshotContextV1
): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol')
      throw snapshotErrorV1(malformed);
    state.primitives += 1;
    if (state.primitives > SNAPSHOT_MAX_PRIMITIVES_V1)
      throw snapshotErrorV1(malformed);
    return value;
  }
  state.visits += 1;
  if (state.visits > SNAPSHOT_MAX_VISITS_V1) throw snapshotErrorV1(malformed);
  const seen = weakMapGet(state.copies, value);
  if (seen === IN_PROGRESS_V1) throw snapshotErrorV1(malformed); // a cycle
  if (seen !== undefined) {
    if (
      ctx.role !== 'entries' &&
      ctx.role !== 'bundleReturned' &&
      weakSetHas(state.sparseArrays, value)
    )
      throw snapshotErrorV1(malformed);
    if (depth + snapshotHeightV1(state, value) > SNAPSHOT_MAX_DEPTH_V1)
      throw snapshotErrorV1(malformed);
    return seen;
  }
  if (depth >= SNAPSHOT_MAX_DEPTH_V1) throw snapshotErrorV1(malformed);
  const isArray = arrayIsArray(value);
  const proto = reflectGetPrototypeOf(value);
  if (isArray) {
    if (proto !== arrayPrototype) throw snapshotErrorV1(malformed);
  } else if (
    (proto !== objectPrototype && proto !== null) ||
    arrayBufferIsView(value)
  ) {
    // main rejects an inherited bundle version with 'Unsupported receipt
    // bundle.' and an inherited redaction caller with 'Receipt bundle
    // redaction must name the caller.'. The snapshot reads the prototype
    // once, here, and reports the same messages.
    if (
      state.mainMessage === undefined &&
      proto !== objectPrototype &&
      proto !== null &&
      !arrayBufferIsView(value) &&
      (ctx.role === 'bundle' || ctx.role === 'bundleRedacted')
    ) {
      const field = ctx.role === 'bundle' ? 'version' : 'caller';
      let own = false;
      try {
        if (ctx.role === 'bundle') {
          state.bundleVersionState = 'failed';
        }
        const descriptor = reflectGetOwnPropertyDescriptor(value, field);
        if (ctx.role === 'bundle') {
          state.bundleVersionState = 'read';
          state.bundleVersionDescriptor = descriptor;
        }
        own = isDataDescriptorV1(descriptor) && descriptor.value !== undefined;
      } catch {
        own = false;
      }
      if (!own) {
        state.mainMessage =
          ctx.role === 'bundle'
            ? 'Unsupported receipt bundle.'
            : 'Receipt bundle redaction must name the caller.';
      }
    }
    throw snapshotErrorV1(malformed);
  }
  weakMapSet(state.copies, value, IN_PROGRESS_V1);
  const copy = isArray
    ? snapshotArrayV1(value as unknown[], malformed, depth, state, ctx)
    : snapshotRecordV1(value, malformed, depth, state, ctx);
  weakMapSet(state.copies, value, copy);
  return copy;
}

function isBundleTopLevelKeyV1(key: string): boolean {
  return (
    key === 'version' ||
    key === 'type' ||
    key === 'pack' ||
    key === 'principal' ||
    key === 'policy' ||
    key === 'redacted' ||
    key === 'receipt'
  );
}

function snapshotRecordV1(
  value: object,
  malformed: string,
  depth: number,
  state: SnapshotStateV1,
  ctx: SnapshotContextV1
): Record<string, unknown> {
  const out: Record<string, unknown> = objectCreate(null) as Record<
    string,
    unknown
  >;
  let height = 0;
  // An indexed loop over the Reflect.ownKeys result.
  const keys = reflectOwnKeys(value);
  const count = keys.length;
  for (let index = 0; index < count; index++) {
    const key = keys[index];
    if (typeof key === 'symbol') throw snapshotErrorV1(malformed);
    if (ctx.role === 'bundle' && !isBundleTopLevelKeyV1(key)) {
      throw snapshotErrorV1(`Receipt bundle has unknown field ${key}.`);
    }
    // A plan inside a result or a history entry is snapshotted like any other
    // value, with the plan error message, chosen before its descriptor is
    // checked so an accessor or a non-enumerable "plan" gets it too.
    let childMalformed = malformed;
    let childRole: SnapshotContextV1['role'] =
      ctx.role === 'history' && key === 'entries'
        ? 'entries'
        : ctx.role === 'bundle' && key === 'receipt'
          ? 'bundleReceipt'
          : ctx.role === 'bundle' && key === 'redacted'
            ? 'bundleRedacted'
            : ctx.role === 'bundleReceipt' && key === 'returned'
              ? 'bundleReturned'
              : ctx.role === 'plan'
                ? 'plan'
                : 'plain';
    if (
      key === 'plan' &&
      ctx.planMalformed !== undefined &&
      (ctx.role === 'result' || ctx.role === 'entry')
    ) {
      childMalformed = ctx.planMalformed;
      childRole = 'plan';
    }
    let child: unknown;
    let source: unknown;
    try {
      if (ctx.role === 'bundle') {
        if (key === 'version') {
          state.bundleVersionState = 'failed';
        } else if (key === 'type') {
          state.bundleTypeState = 'failed';
        }
      }
      const descriptor = reflectGetOwnPropertyDescriptor(value, key);
      if (ctx.role === 'bundle') {
        if (key === 'version') {
          state.bundleVersionState = 'read';
          state.bundleVersionDescriptor = descriptor;
        } else if (key === 'type') {
          state.bundleTypeState = 'read';
          state.bundleTypeDescriptor = descriptor;
        }
      }
      if (!isDataDescriptorV1(descriptor))
        throw snapshotErrorV1(childMalformed);
      // A non-enumerable own property is not encoded by canonical CBOR, but
      // can still be read directly. It is rejected everywhere.
      if (descriptor.enumerable !== true) throw snapshotErrorV1(childMalformed);
      source = descriptor.value;
      child = snapshotValueV1(
        source,
        childMalformed,
        depth + 1,
        state,
        childContextV1(ctx, childRole)
      );
    } catch (error) {
      // Keep the message chosen deeper down (a plan inside an entry); a value
      // thrown by a Proxy trap at or below this key gets this key's message.
      if (snapshotErrorMessageV1(error) !== undefined) throw error;
      throw snapshotErrorV1(childMalformed);
    }
    const childHeight = snapshotHeightV1(state, source);
    if (childHeight > height) height = childHeight;
    defineDataV1(out, key, child, true);
  }
  weakMapSet(state.heights, value, height + 1);
  return out;
}

function snapshotArrayV1(
  value: unknown[],
  malformed: string,
  depth: number,
  state: SnapshotStateV1,
  ctx: SnapshotContextV1
): unknown[] {
  const itemCtx = childContextV1(
    ctx,
    ctx.role === 'entries'
      ? 'entry'
      : ctx.role === 'bundleReturned'
        ? 'bundleReturnedItem'
        : ctx.role === 'plan'
          ? 'plan'
          : 'plain'
  );
  const lengthDescriptor = reflectGetOwnPropertyDescriptor(value, 'length');
  if (!isDataDescriptorV1(lengthDescriptor)) throw snapshotErrorV1(malformed);
  const length: unknown = lengthDescriptor.value;
  if (typeof length !== 'number' || !numberIsSafeInteger(length) || length < 0)
    throw snapshotErrorV1(malformed);
  // Reject oversized dense arrays in O(1) before Reflect.ownKeys allocates an
  // index-string array proportional to length.
  const keepHoles = ctx.role === 'entries' || ctx.role === 'bundleReturned';
  const remainingElements =
    SNAPSHOT_MAX_PRIMITIVES_V1 -
    state.primitives +
    (SNAPSHOT_MAX_VISITS_V1 - state.visits);
  if (!keepHoles && length > remainingElements) {
    throw snapshotErrorV1(malformed);
  }
  let keys: readonly PropertyKey[];
  let keysThrew = false;
  try {
    keys = reflectOwnKeys(value);
  } catch (error) {
    // A Proxy that leaves "length" out of its own keys breaks the Proxy
    // invariant, so Reflect.ownKeys throws. main never lists the keys of a
    // history entries array or of receipt.returned: it reads indices, sees
    // holes and reports them later. Such a non-empty array is taken as all
    // holes (so downstream verification always rejects it), while an empty
    // array (length === 0) has no holes to report later and is rejected here.
    if (
      (ctx.role !== 'entries' && ctx.role !== 'bundleReturned') ||
      length === 0
    )
      throw error;
    keys = [];
    keysThrew = true;
  }
  // The whole key set is checked, not only its size: exactly the indices
  // 0..length-1 in order, then "length", as Reflect.ownKeys reports them for
  // an ordinary array. No hole, no symbol, no other own key (a Proxy that
  // reports another key in place of an index is rejected), and no descriptor
  // beyond "length" and one per index is requested.
  // main reports a hole in a history entries array as an entry error, and a
  // hole in receipt.returned as an invalid returned entry. Those two arrays
  // keep their holes in the copy (an index that is not an own enumerable data
  // property stays absent), and the verifier reports them where main does,
  // after the checks that come first on main. Every other array stays dense.
  // Any non-index own key (string, symbol, accessor or non-enumerable) on an
  // array appears after "length" in Reflect.ownKeys and is rejected here,
  // including for empty entries/returned arrays.
  if (!keysThrew && keys[keys.length - 1] !== 'length')
    throw snapshotErrorV1(malformed);
  const listedCount = keysThrew ? 0 : keys.length - 1;
  if (!keepHoles && keys.length !== length + 1)
    throw snapshotErrorV1(malformed);
  let holes = false;
  if (!keepHoles) {
    for (let index = 0; index < length; index++)
      if (keys[index] !== `${index}`) throw snapshotErrorV1(malformed);
  } else {
    // Walk the own keys, not the length: every key before "length" must be
    // a canonical index below length, in increasing order. A missing index is
    // a hole. This stays bounded by the number of own keys.
    let previous = -1;
    for (let at = 0; at < listedCount; at++) {
      const key = keys[at];
      if (typeof key !== 'string') throw snapshotErrorV1(malformed);
      const index = Number(key);
      if (
        !numberIsSafeInteger(index) ||
        index < 0 ||
        `${index}` !== key ||
        index >= length ||
        index <= previous
      )
        throw snapshotErrorV1(malformed);
      previous = index;
    }
    holes = listedCount !== length;
  }
  const out: unknown[] = [];
  // Keep trailing holes: the copy has the same length as the array.
  if (holes) {
    weakSetAdd(state.sparseArrays, value);
    out.length = length;
  }
  let height = 0;
  const positions = holes ? listedCount : length;
  const perEntryBudget = ctx.role === 'entries';
  const savedVisits = state.visits;
  const savedPrimitives = state.primitives;
  let sparseEntryVisits = 0;
  for (let at = 0; at < positions; at++) {
    if (perEntryBudget) {
      state.visits = 0;
      state.primitives = 0;
    }
    const key = holes ? (keys[at] as string) : `${at}`;
    let descriptor: PropertyDescriptor | undefined;
    if (holes) {
      // Bounded by the visit budget, unlike a walk over a huge length.
      if (perEntryBudget) {
        sparseEntryVisits += 1;
        if (sparseEntryVisits > SNAPSHOT_MAX_VISITS_V1)
          throw snapshotErrorV1(malformed);
      } else {
        state.visits += 1;
        if (state.visits > SNAPSHOT_MAX_VISITS_V1)
          throw snapshotErrorV1(malformed);
      }
      try {
        descriptor = reflectGetOwnPropertyDescriptor(value, key);
      } catch {
        throw snapshotErrorV1(malformed);
      }
      if (descriptor === undefined) continue;
    } else {
      descriptor = reflectGetOwnPropertyDescriptor(value, key);
    }
    if (!isDataDescriptorV1(descriptor) || descriptor.enumerable !== true) {
      // An accessor or a non-enumerable entry is not a hole: it keeps the
      // snapshot message, as it does on a dense array.
      throw snapshotErrorV1(malformed);
    }
    const source: unknown = descriptor.value;
    defineDataV1(
      out,
      key,
      snapshotValueV1(source, malformed, depth + 1, state, itemCtx),
      true
    );
    const childHeight = snapshotHeightV1(state, source);
    if (childHeight > height) height = childHeight;
  }
  if (perEntryBudget) {
    state.visits = savedVisits;
    state.primitives = savedPrimitives;
  }
  weakMapSet(state.heights, value, height + 1);
  return out;
}

// One snapshot of any caller record (a query result, a history, a policy, an
// authorization result, a receipt bundle), with the same rules as
// snapshotPlanV1 at every depth.
export function snapshotRecordOnceV1(
  value: unknown,
  malformed: string,
  envelope?: {
    role: 'result' | 'history' | 'bundle';
    planMalformed: string;
  }
): unknown {
  return snapshotRootV1(
    value,
    malformed,
    envelope === undefined
      ? snapshotContextV1('plain', undefined)
      : snapshotContextV1(envelope.role, envelope.planMalformed)
  );
}

function assertExecutablePlan(plan: KnowledgeQueryPlanV5): void {
  if (
    (plan.version !== 1 && plan.version !== 2) ||
    plan.source !== 'knowledge-image-v5'
  )
    throw new Error('Malformed V5 query plan.');
  // A caller can pass a plan object directly, so check what the EQL parser
  // would have checked (as on main #1654), without skipping the version 2
  // and textQuery rules below.
  if (!numberIsSafeInteger(plan.limit) || plan.limit < 1 || plan.limit > 1000)
    throw new Error('V5 query plan limit must be between 1 and 1000.');
  if (
    (plan.kind !== null && typeof plan.kind !== 'string') ||
    !arrayIsArray(plan.filters) ||
    (plan.search !== null && typeof plan.search !== 'string')
  )
    throw new Error('Malformed V5 query plan.');
  const orderBy: unknown = plan.orderBy;
  if (
    orderBy !== undefined &&
    (!isRecordValueV1(orderBy) ||
      typeof orderBy.field !== 'string' ||
      (orderBy.direction !== 'asc' && orderBy.direction !== 'desc'))
  )
    throw new Error('Malformed V5 query plan ordering.');
  const textQuery = plan.textQuery;
  if (textQuery !== undefined) {
    if (plan.search !== null)
      throw new Error(
        'V5 query plan cannot set search and textQuery together.'
      );
    const violation = textQueryViolationV1(textQuery);
    if (violation !== undefined) throw new Error(violation);
  }
  // A unicode-nfkc-v2 plan uses version 2, and only such a plan does. Older
  // cores without matcher support accept only version 1, so they reject a unicode-nfkc-v2 plan
  // instead of replaying it with legacy-v1 and accepting legacy hits.
  if (plan.version !== planVersionForTextQueryV1(textQuery))
    throw new Error(
      plan.version === 1
        ? "V5 query plan version must be 2 when textQuery.matcher is 'unicode-nfkc-v2'."
        : textQuery === undefined
          ? "V5 query plan version 2 requires a textQuery with matcher 'unicode-nfkc-v2'; a plan without textQuery uses version 1."
          : "V5 query plan version 2 requires textQuery.matcher 'unicode-nfkc-v2'."
    );
  // The shape of every other field that execution reads, checked on the
  // snapshot before it runs: a field is read only from a record (a
  // null-prototype copy), an index only from an array, a string method only
  // on a string, and a value used as a key or a number is never an object. So
  // no plan value can make execution read a field from Array.prototype,
  // String.prototype, Number.prototype or another prototype. As on main, a
  // falsy joins is ignored.
  const filters = plan.filters;
  for (let index = 0; index < filters.length; index++) {
    const filter: unknown = filters[index];
    if (
      !isRecordValueV1(filter) ||
      typeof filter.field !== 'string' ||
      isObjectValueV1(filter.value)
    )
      throw new Error('Malformed V5 query plan.');
  }
  const joins: unknown = plan.joins;
  if (joins) {
    if (!arrayIsArray(joins)) throw new Error('Malformed V5 query plan.');
    for (let index = 0; index < joins.length; index++) {
      const join: unknown = joins[index];
      if (
        !isRecordValueV1(join) ||
        typeof join.leftField !== 'string' ||
        typeof join.rightField !== 'string' ||
        isObjectValueV1(join.kind)
      )
        throw new Error('Malformed V5 query plan.');
    }
  }
  assertCanonicalV2PlanV1(plan);
}

const V2_PLAN_ALLOWED_KEYS = new Set([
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
const V2_FILTER_ALLOWED_KEYS = new Set(['field', 'op', 'value']);
const V2_ORDER_ALLOWED_KEYS = new Set(['field', 'direction']);
const V2_JOIN_ALLOWED_KEYS = new Set(['kind', 'leftField', 'rightField']);

function hasUnknownKeysV2(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>
): boolean {
  const keys = reflectOwnKeys(record);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (typeof key !== 'string' || !allowed.has(key)) return true;
  }
  return false;
}

function isValidV2Scalar(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' &&
      numberIsSafeInteger(value) &&
      !Object.is(value, -0))
  );
}

/**
 * Shared canonical validator for version 2 (unicode-nfkc-v2) query plans.
 * Enforced identically across execution, verification, and query history so an
 * accepted v2 plan always round-trips with identical planRoot and resultRoot:
 * - closed key sets at plan, filter, orderBy, join, and textQuery levels;
 * - strict filter op === '=' and finite scalar values;
 * - strict join.kind (string | null) and array joins when present;
 * - well-formed UTF-16 (no lone surrogates) for every string anywhere in the plan.
 * Internal: not exported from the package index.
 */
export function assertCanonicalV2PlanV1(plan: KnowledgeQueryPlanV5): void {
  if (plan.version !== 2) return;
  const planRecord = plan as unknown as Record<string, unknown>;
  if (hasUnknownKeysV2(planRecord, V2_PLAN_ALLOWED_KEYS)) {
    throw new Error('Malformed V5 version 2 query plan: unknown key.');
  }
  if (typeof plan.kind === 'string' && hasLoneSurrogateV1(plan.kind)) {
    throw new Error(
      'V5 version 2 query plans must contain only well-formed UTF-16 strings.'
    );
  }
  const filters = plan.filters;
  for (let index = 0; index < filters.length; index++) {
    const filter: unknown = filters[index];
    if (
      !isRecordValueV1(filter) ||
      hasUnknownKeysV2(filter, V2_FILTER_ALLOWED_KEYS) ||
      typeof filter.field !== 'string' ||
      filter.op !== '=' ||
      !isValidV2Scalar(filter.value)
    ) {
      throw new Error('Malformed V5 version 2 query filter.');
    }
    if (
      hasLoneSurrogateV1(filter.field) ||
      (typeof filter.value === 'string' && hasLoneSurrogateV1(filter.value))
    ) {
      throw new Error(
        'V5 version 2 query plans must contain only well-formed UTF-16 strings.'
      );
    }
  }
  const orderBy: unknown = plan.orderBy;
  if (orderBy !== undefined) {
    if (
      !isRecordValueV1(orderBy) ||
      hasUnknownKeysV2(orderBy, V2_ORDER_ALLOWED_KEYS) ||
      typeof orderBy.field !== 'string' ||
      (orderBy.direction !== 'asc' && orderBy.direction !== 'desc')
    ) {
      throw new Error('Malformed V5 version 2 query plan ordering.');
    }
    if (hasLoneSurrogateV1(orderBy.field)) {
      throw new Error(
        'V5 version 2 query plans must contain only well-formed UTF-16 strings.'
      );
    }
  }
  const joins: unknown = plan.joins;
  if (joins !== undefined) {
    if (!arrayIsArray(joins)) {
      throw new Error('Malformed V5 version 2 query plan joins.');
    }
    for (let index = 0; index < joins.length; index++) {
      const join: unknown = joins[index];
      if (
        !isRecordValueV1(join) ||
        hasUnknownKeysV2(join, V2_JOIN_ALLOWED_KEYS) ||
        (join.kind !== null && typeof join.kind !== 'string') ||
        typeof join.leftField !== 'string' ||
        typeof join.rightField !== 'string'
      ) {
        throw new Error('Malformed V5 version 2 query plan join.');
      }
      if (
        (typeof join.kind === 'string' && hasLoneSurrogateV1(join.kind)) ||
        hasLoneSurrogateV1(join.leftField) ||
        hasLoneSurrogateV1(join.rightField)
      ) {
        throw new Error(
          'V5 version 2 query plans must contain only well-formed UTF-16 strings.'
        );
      }
    }
  }
}

function isObjectValueV1(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

// A record of a snapshot: a null-prototype copy, never an array.
function isRecordValueV1(value: unknown): value is Record<string, unknown> {
  return isObjectValueV1(value) && !arrayIsArray(value);
}

/**
 * The plan version a textQuery requires: 2 when its matcher is
 * 'unicode-nfkc-v2', otherwise 1.
 */
export function planVersionForTextQueryV1(
  textQuery: KnowledgeTextQueryV5 | undefined
): 1 | 2 {
  return textQueryMatcherOfV1(textQuery) === 'unicode-nfkc-v2' ? 2 : 1;
}

/**
 * The error message for the first rule a textQuery breaks, or undefined when
 * it is valid. One implementation for queryKnowledgeImageV5 and for query
 * history validation, so a plan the query rejects cannot be recorded.
 * Internal: not exported from the package index.
 */
export function textQueryViolationV1(textQuery: unknown): string | undefined {
  if (!textQuery || typeof textQuery !== 'object')
    return 'Malformed V5 text query.';
  // Each own property the rules use is acquired once, through one
  // getOwnPropertyDescriptor call: matcher, mode, rank and terms here, the
  // length and each index of terms, then text and phrase of each term. Every
  // check below reads the descriptor it already holds; a getter never runs.
  const matcherDescriptor = reflectGetOwnPropertyDescriptor(
    textQuery,
    'matcher'
  );
  const hasMatcher = matcherDescriptor !== undefined;
  // A plan with a matcher is held to its canonical representation: textQuery
  // and its terms are plain objects (an array is encoded by canonical CBOR as
  // an array, without its named properties, so planRoot would not bind them),
  // and mode, rank, terms, text and phrase are enumerable data properties
  // (planRoot skips non-enumerable properties and reads accessors).
  if (hasMatcher && !isPlainObject(textQuery))
    return 'V5 text query with a matcher must be a plain object.';
  const modeDescriptor = reflectGetOwnPropertyDescriptor(textQuery, 'mode');
  const rankDescriptor = reflectGetOwnPropertyDescriptor(textQuery, 'rank');
  const termsDescriptor = reflectGetOwnPropertyDescriptor(textQuery, 'terms');
  if (
    hasMatcher &&
    !(
      isEnumerableDataDescriptorV1(modeDescriptor) &&
      isEnumerableDataDescriptorV1(rankDescriptor) &&
      isEnumerableDataDescriptorV1(termsDescriptor)
    )
  )
    return 'V5 text query mode, rank and terms must be enumerable data properties when a matcher is set.';
  // Own properties only: the fields that the plan's canonical bytes hold.
  const mode = dataValueV1(modeDescriptor);
  const rank = dataValueV1(rankDescriptor);
  const terms = dataValueV1(termsDescriptor);
  if (
    (mode !== 'all' && mode !== 'any' && mode !== 'partial') ||
    (rank !== 'id' && rank !== 'relevance') ||
    !arrayIsArray(terms)
  ) {
    return 'Malformed V5 text query.';
  }
  // A plan without matcher is validated as before textQuery.matcher existed,
  // where other keys were ignored. Once matcher is set, the key set is strict,
  // so a misspelt key cannot be silently ignored by a unicode-nfkc-v2 plan.
  const textQueryKeys = hasMatcher ? reflectOwnKeys(textQuery) : [];
  for (let index = 0; index < textQueryKeys.length; index++) {
    const key = textQueryKeys[index];
    if (typeof key !== 'string' || !isTextQueryKey(key))
      return `Unknown V5 text query key ${describeForError(key)}. Allowed keys: mode, terms, rank, matcher.`;
  }
  let isV2 = false;
  if (hasMatcher) {
    // planRoot hashes the enumerable own properties, and reads an accessor
    // when it does, so the matcher a plan runs with must be an enumerable
    // data property: a non-enumerable one is not hashed, and an accessor can
    // return another value later.
    if (!isEnumerableDataDescriptorV1(matcherDescriptor))
      return 'V5 text query matcher must be an enumerable data property.';
    const matcher: unknown = matcherDescriptor.value;
    if (matcher !== 'legacy-v1' && matcher !== 'unicode-nfkc-v2')
      return `Unsupported V5 text query matcher ${describeForError(matcher)}. Use 'legacy-v1' or 'unicode-nfkc-v2', or omit matcher for legacy-v1.`;
    isV2 = matcher === 'unicode-nfkc-v2';
  }
  const termList = terms as unknown[];
  // Canonical CBOR encodes an array through its iterator and its indexed
  // properties, so a terms array with its own iterator, a foreign prototype
  // or holes would be committed differently from the terms that run.
  if (hasMatcher && !isPlainArray(termList))
    return 'V5 text query terms with a matcher must be a plain array without an own iterator.';
  // Read by index, as the matcher does, not through the iterator: an own
  // Symbol.iterator could otherwise show other terms to validation.
  // length and every index are read from own data descriptors, with or
  // without a matcher: a getter is never called, and a hole is not a term.
  const termCount = dataValueV1(
    reflectGetOwnPropertyDescriptor(termList, 'length')
  );
  if (typeof termCount !== 'number' || !numberIsSafeInteger(termCount))
    return 'Malformed V5 text query.';
  for (let index = 0; index < termCount; index++) {
    // One descriptor per index, checked before its value is used: a getter
    // at this index is never called.
    const termDescriptor = reflectGetOwnPropertyDescriptor(
      termList,
      `${index}`
    );
    if (hasMatcher && !isEnumerableDataDescriptorV1(termDescriptor))
      return 'V5 text query terms with a matcher must be a plain array of enumerable data properties.';
    const term = dataValueV1(termDescriptor);
    if (!term || typeof term !== 'object')
      return 'Malformed V5 text query term.';
    if (hasMatcher && !isPlainObject(term))
      return 'V5 text query terms with a matcher must be plain objects whose text and phrase are enumerable data properties.';
    const textDescriptor = reflectGetOwnPropertyDescriptor(term, 'text');
    const phraseDescriptor = reflectGetOwnPropertyDescriptor(term, 'phrase');
    if (
      hasMatcher &&
      !(
        isEnumerableDataDescriptorV1(textDescriptor) &&
        isEnumerableDataDescriptorV1(phraseDescriptor)
      )
    )
      return 'V5 text query terms with a matcher must be plain objects whose text and phrase are enumerable data properties.';
    const text = dataValueV1(textDescriptor);
    if (
      typeof text !== 'string' ||
      text.length === 0 ||
      typeof dataValueV1(phraseDescriptor) !== 'boolean'
    )
      return 'Malformed V5 text query term.';
    if (hasMatcher && hasOtherKeyV1(term, 'text', 'phrase'))
      return 'V5 text query terms with a matcher allow only text and phrase.';
    // A lone surrogate could match half of a supplementary character, and
    // CBOR would hash it as U+FFFD instead of the term that ran.
    if (isV2 && hasLoneSurrogateV1(text))
      return 'unicode-nfkc-v2 text query terms must be well-formed UTF-16.';
  }
  return undefined;
}

// The value of a data descriptor; undefined for a missing key or an accessor
// (which is never called).
function dataValueV1(descriptor: PropertyDescriptor | undefined): unknown {
  return isDataDescriptorV1(descriptor) ? descriptor.value : undefined;
}

function isEnumerableDataDescriptorV1(
  descriptor: PropertyDescriptor | undefined
): descriptor is PropertyDescriptor & { value: unknown } {
  return isDataDescriptorV1(descriptor) && descriptor.enumerable === true;
}

function isPlainObject(value: object): boolean {
  if (arrayIsArray(value)) return false;
  const proto = reflectGetPrototypeOf(value);
  return proto === objectPrototype || proto === null;
}

function isPlainArray(value: unknown[]): boolean {
  return (
    arrayIsArray(value) &&
    reflectGetPrototypeOf(value) === arrayPrototype &&
    !hasOwnV1(value, symbolIterator)
  );
}

function isTextQueryKey(key: string): boolean {
  return (
    key === 'mode' || key === 'terms' || key === 'rank' || key === 'matcher'
  );
}

// Whether value has an own key other than first and second.
function hasOtherKeyV1(value: object, first: string, second: string): boolean {
  const keys = reflectOwnKeys(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (key !== first && key !== second) return true;
  }
  return false;
}

// A UTF-16 code unit in D800-DFFF that is not part of a surrogate pair,
// found with charCodeAt.
function hasLoneSurrogateV1(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const unit = stringCharCodeAt(text, index);
    if (unit < 0xd800 || unit > 0xdfff) continue;
    if (unit <= 0xdbff) {
      const next =
        index + 1 < text.length ? stringCharCodeAt(text, index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++;
        continue;
      }
    }
    return true;
  }
  return false;
}

const symbolIterator = Symbol.iterator;

/**
 * The matcher a validated textQuery runs with. Call it only on a textQuery
 * that passed validation: it does not validate, and it returns 'legacy-v1'
 * for anything that is not 'unicode-nfkc-v2'. Like validation, it counts only
 * an own 'matcher' that is an enumerable data property (the one planRoot
 * hashes); an accessor is never called.
 */
export function textQueryMatcherOfV1(
  textQuery: KnowledgeTextQueryV5 | undefined
): KnowledgeTextQueryMatcherV1 {
  if (!textQuery || typeof textQuery !== 'object') return 'legacy-v1';
  const descriptor = reflectGetOwnPropertyDescriptor(textQuery, 'matcher');
  return descriptor !== undefined &&
    descriptor.enumerable &&
    hasOwnV1(descriptor, 'value') &&
    descriptor.value === 'unicode-nfkc-v2'
    ? 'unicode-nfkc-v2'
    : 'legacy-v1';
}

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

function matchesPlanFiltersAndSearch(
  object: KnowledgeObjectV1,
  plan: KnowledgeQueryPlanV5,
  hasTextQuery: boolean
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
  if (!hasTextQuery && plan.search !== null) {
    const text = normalizeQueryText(getTextDecoder().decode(object.bytes));
    if (!plan.search.split(' ').every((term) => text.includes(term)))
      return false;
  }
  return true;
}

type RelevanceScore = { matched: number; title: number; body: number };
type RankedMatch = { object: KnowledgeObjectV1; score?: RelevanceScore };

// The title is the folded last path segment, a newline, and the first line
// of the folded text. The body is every later line. Lines split on \n or
// \r\n after folding.
function relevanceScoreFromFolded(
  object: KnowledgeObjectV1,
  textQuery: PreparedTextQuery,
  folded: string,
  matched: number
): RelevanceScore {
  const lineBreak = /\r?\n/u.exec(folded);
  const firstLine = lineBreak ? folded.slice(0, lineBreak.index) : folded;
  const rawBodyText = lineBreak
    ? folded.slice(lineBreak.index + lineBreak[0].length)
    : '';
  // Preserve legacy-v1 parity with lines.slice(1).join('\n') on CRLF documents.
  const bodyText =
    !textQuery.v2 && rawBodyText.includes('\r\n')
      ? rawBodyText.replace(/\r\n/gu, '\n')
      : rawBodyText;
  const title = `${textQuery.fold(pathSegment(object))}\n${firstLine}`;
  return {
    matched,
    title: termHits(textQuery, title).occurrences,
    body: bodyText.length > 0 ? termHits(textQuery, bodyText).occurrences : 0,
  };
}

function compareRanked(
  left: RankedMatch,
  right: RankedMatch,
  plan: KnowledgeQueryPlanV5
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

// A textQuery prepared once per query: the matcher is chosen and every
// unicode-nfkc-v2 term is folded once (legacy-v1 preserves per-call folding). Folded object text is not kept from one object to the next,
// so the folded text held at any time is bounded by the largest object, even
// when folded text is much longer than its source.
type PreparedTextQuery = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  v2: boolean;
  fold(text: string): string;
  foldObject(object: KnowledgeObjectV1): string;
  // Prepares folded text once for all terms (White_Space collapse for v2).
  haystack(foldedText: string): string;
  // Counts whole-word occurrences of terms[termIndex] in a prepared haystack.
  count(haystack: string, termIndex: number): number;
};

function prepareTextQuery(textQuery: KnowledgeTextQueryV5): PreparedTextQuery {
  // textQuery belongs to the plan snapshot and passed textQueryViolationV1:
  // terms is a fresh array whose indices are own data properties, and each
  // term is a null-prototype record with own text and phrase.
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
  return {
    mode: textQuery.mode,
    terms,
    v2,
    fold,
    foldObject(object) {
      return fold(decodeText(object));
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
    for (let index = 0; index < matches.length; index++)
      appendV1(joined, matches[index]);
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
