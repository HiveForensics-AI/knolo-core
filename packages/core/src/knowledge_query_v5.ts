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
  /** 1, except for a plan whose textQuery matcher is 'unicode-nfkc-v2', which uses 2. */
  version: 1 | 2;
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
): KnowledgeQueryResultV1 {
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
    parsed ?? (expression as KnowledgeQueryPlanV1),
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
  // Terms are folded once per query.
  const textQuery = plan.textQuery
    ? prepareTextQuery(plan.textQuery)
    : undefined;
  const matched = image.objects
    .filter((object) => candidates === undefined || candidates.has(object.id))
    .filter((object) => matchesPlan(object, plan, textQuery))
    .map((object) => ({
      object,
      joinedObjectIds: resolveJoins(image.objects, object, joins),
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
  // Built as one literal (no assignment), so no inherited setter runs.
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
  };
}

export function verifyKnowledgeQueryResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  result: KnowledgeQueryResultV1
): void {
  const image = isKnowledgeImage(input)
    ? mountKnowledgeImageV5(input.bytes)
    : mountKnowledgeImageV5(input);
  // The result is snapshotted once, so every field is read once and the plan,
  // roots and hits that are checked are the ones the caller passed.
  const snapshot = snapshotRecordOnceV1(result, QUERY_RESULT_MALFORMED_V1, {
    role: 'result',
    planMalformed: QUERY_PLAN_MALFORMED_V1,
  }) as KnowledgeQueryResultV1 | undefined;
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
  const expected = queryKnowledgeImageV5(image, plan as KnowledgeQueryPlanV1);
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
// null-prototype records written with defineProperty and arrays written by
// index the same way, so no inherited setter can drop a field.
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
// length, and appends with defineProperty: a polluted index on
// Array.prototype or String.prototype is never read, and an inherited setter
// never runs.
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
// What the snapshot guarantees, for the caller value it is given:
// - The snapshot code inspects each object only through captured intrinsics:
//   one [[GetPrototypeOf]], one [[OwnPropertyKeys]], and one
//   [[GetOwnProperty]] per own key (for an array: "length" and each index).
//   It never performs [[Get]], [[HasProperty]] ("in") or [[Set]] on a caller
//   object, so it calls no getter, reads no inherited field and no
//   Symbol.toStringTag, calls no method of the object and writes nothing to
//   it. Its own bookkeeping objects (contexts, state, descriptors it passes
//   to defineProperty, the copies) have a null prototype.
// - A record is accepted only if its prototype is exactly Object.prototype or
//   null; an array only if Array.isArray holds and its prototype is exactly
//   Array.prototype. Every other object with its own prototype (class
//   instances, Date, Map, RegExp, Promise, Error, boxed primitives, typed
//   arrays...) is rejected. A typed array or DataView that is not a Proxy is
//   rejected even with a replaced prototype (ArrayBuffer.isView reads only an
//   internal slot).
// - Any symbol key, accessor (never called), non-enumerable own property,
//   function, cycle, array hole or extra array key is rejected.
// - Each caller object is copied once: an object reached twice (a shared
//   reference) is inspected once and both places get the same copy.
// - At most SNAPSHOT_MAX_DEPTH_V1 objects are nested on any path, shared
//   objects included, whatever the key order.
// - The copy is built from null-prototype records and fresh arrays and
//   shares no object with the caller.
// - Errors raised by the snapshot are recognised by identity (a
//   module-private WeakMap); anything else thrown while inspecting (a Proxy
//   trap, for example) becomes the malformed error without being read.
// - An object is inspected once, on the first path that reaches it (own keys
//   in order). When it is reached under a "plan" key of a result or entry and
//   also elsewhere, the error message for a fault inside it is the message of
//   that first path, so it can depend on key order; whether the input is
//   accepted does not.
// What it does not claim:
// - Portable JavaScript has no side-effect-free way to tell every object with
//   internal slots from a plain record once its prototype has been replaced
//   by Object.prototype or null (an ArrayBuffer, a Map, a Promise...). Such an
//   object is read like a record: only its own data properties are copied,
//   its internal slots are never read and none of its methods runs.
// - Proxies are not detected. What is bounded is the snapshot's own calls:
//   Reflect.getPrototypeOf and Reflect.ownKeys at most once per inspected
//   object, Reflect.getOwnPropertyDescriptor at most once per inspected key
//   (an object reached twice is inspected once), and no [[Get]], [[Set]],
//   [[HasProperty]], [[DefineOwnProperty]] or [[Delete]] on a caller object.
//   The number of traps the engine runs for those calls is not bounded: the
//   engine looks each trap up on the handler with an ordinary read (which
//   can hit a getter on the handler or on Object.prototype), forwards to the
//   target when a trap is missing (a Proxy target runs its own traps),
//   inspects the target again to check trap invariants, and reads what a trap
//   returns (the fields of a descriptor object, the length and indices of a
//   key list) with ordinary reads. So for a Proxy, more caller code can run
//   and inherited fields can be read by the engine; the snapshot cannot
//   prevent that. A Proxy whose target is a typed array or DataView is not
//   recognised as a view (ArrayBuffer.isView does not look through a Proxy):
//   it is checked by the prototype its trap reports and, if that is accepted,
//   copied as a record of its own data properties.
// - Resource limits: at most SNAPSHOT_MAX_VISITS_V1 object references and
//   SNAPSHOT_MAX_DEPTH_V1 nested objects on any path. The traversal is
//   recursive (two to three frames per level), so an input within the limit
//   can still fail with the malformed error where the JavaScript call stack
//   is smaller. The canonical CBOR depth limit is not applied here: it stays
//   where main applies it, when a value is encoded. The snapshot walks every
//   field of an envelope, including fields that are never encoded, so such a
//   field deeper than SNAPSHOT_MAX_DEPTH_V1 is rejected here.
export function snapshotPlanV1(
  plan: KnowledgeQueryPlanV1,
  malformed: string
): KnowledgeQueryPlanV1 {
  return snapshotRootV1(
    plan,
    malformed,
    snapshotContextV1('plan', undefined)
  ) as unknown as KnowledgeQueryPlanV1;
}

// Intrinsics captured when the module loads. The snapshot and the textQuery
// validators below call only these, through functions bound at load time, so
// replacing a built-in, Function.prototype.call, Array.prototype methods or
// the array iterator later does not change how inputs are inspected.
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
const ErrorV1 = Error;
const objectPrototype = Object.prototype;
const arrayPrototype = Array.prototype;
// Most object references visited by one snapshot (shared references count
// once per reference, not once per path).
const SNAPSHOT_MAX_VISITS_V1 = 1_000_000;
// Most objects nested on one path (the root counts as one), as a guard
// against exhausting the stack here and in later recursive code. It is far
// above the canonical CBOR depth limit plus any envelope, so nothing that
// main can encode is rejected by it.
const SNAPSHOT_MAX_DEPTH_V1 = 1024;

function hasOwnV1(value: object, key: PropertyKey): boolean {
  return objectHasOwnV1(value, key);
}

// A data descriptor, checked on the descriptor's own keys: an accessor
// descriptor has no own "value", even if Object.prototype.value is polluted.
function isDataDescriptorV1(
  descriptor: PropertyDescriptor | undefined
): descriptor is PropertyDescriptor & { value: unknown } {
  return descriptor !== undefined && hasOwnV1(descriptor, 'value');
}

// Define an own data property without consulting inherited setters, getters
// or "enumerable" on Object.prototype. Internal: not exported from the package
// index.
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

const jsonStringifyV1 = JSON.stringify;

/**
 * The JSON text JSON.stringify gives for data made of records, arrays and
 * JSON primitives, read only through own data descriptors with intrinsics
 * captured at load. Unlike JSON.stringify, it never looks up toJSON (on
 * Object.prototype, Array.prototype or BigInt.prototype), so a polluted
 * prototype cannot make two different values serialize alike. With sortKeys,
 * record keys are sorted by UTF-16 code units, as Array.prototype.sort does
 * for strings. An accessor is rejected without being called. Internal: not
 * exported from the package index.
 */
export function jsonTextV1(
  value: unknown,
  sortKeys = false
): string | undefined {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'string' || type === 'number')
    return jsonStringifyV1(value) as string;
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'bigint')
    throw new TypeError('Do not know how to serialize a BigInt');
  if (type !== 'object') return undefined;
  const source = value as object;
  if (arrayIsArray(source)) {
    const length = dataValueV1(
      reflectGetOwnPropertyDescriptor(source, 'length')
    ) as number;
    let text = '[';
    for (let index = 0; index < length; index++) {
      const item = jsonTextV1(ownDataV1(source, `${index}`), sortKeys);
      text += (index > 0 ? ',' : '') + (item === undefined ? 'null' : item);
    }
    return text + ']';
  }
  // Each enumerable own string key with its value, from one descriptor read
  // per key; with sortKeys, kept in UTF-16 code unit order (the default sort
  // of strings) by insertion.
  const keys: string[] = [];
  const values: unknown[] = [];
  const ownKeys = reflectOwnKeys(source);
  for (let index = 0; index < ownKeys.length; index++) {
    const key = ownKeys[index];
    if (typeof key !== 'string') continue;
    const descriptor = reflectGetOwnPropertyDescriptor(source, key);
    if (descriptor === undefined || descriptor.enumerable !== true) continue;
    if (!isDataDescriptorV1(descriptor))
      throw new TypeError('JSON input must not hold an accessor.');
    let at = keys.length;
    if (sortKeys) while (at > 0 && keys[at - 1] > key) at--;
    for (let move = keys.length; move > at; move--) {
      defineDataV1(keys, `${move}`, keys[move - 1], true);
      defineDataV1(values, `${move}`, values[move - 1], true);
    }
    defineDataV1(keys, `${at}`, key, true);
    defineDataV1(values, `${at}`, descriptor.value, true);
  }
  let order = keys;
  if (sortKeys) {
    // JSON.stringify of the sorted copy lists the keys in the copy's own-key
    // order, which puts integer-like keys first, in numeric order. A
    // null-prototype object built in sorted order gives that same order.
    const sorted = objectCreate(null) as Record<string, unknown>;
    for (let index = 0; index < keys.length; index++)
      defineDataV1(sorted, keys[index], values[index], true);
    order = reflectOwnKeys(sorted) as string[];
    for (let index = 0; index < order.length; index++)
      defineDataV1(values, `${index}`, sorted[order[index]], true);
  }
  let text = '{';
  let first = true;
  for (let index = 0; index < order.length; index++) {
    const item = jsonTextV1(values[index], sortKeys);
    if (item === undefined) continue;
    text +=
      (first ? '' : ',') +
      (jsonStringifyV1(order[index]) as string) +
      ':' +
      item;
    first = false;
  }
  return text + '}';
}

// An own property for jsonTextV1: its value when it is a data property,
// undefined when it is missing; an accessor is rejected, not called.
function ownDataV1(source: object, key: string): unknown {
  const descriptor = reflectGetOwnPropertyDescriptor(source, key);
  if (descriptor === undefined) return undefined;
  if (!isDataDescriptorV1(descriptor))
    throw new TypeError('JSON input must not hold an accessor.');
  return descriptor.value;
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
  role: 'plain' | 'result' | 'history' | 'entries' | 'entry' | 'plan';
};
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
  // Caller object -> its copy, or IN_PROGRESS while it is being copied.
  copies: WeakMap<object, unknown>;
  // Caller object -> the number of nested objects on its deepest path (1 for
  // an object that holds no object), so a shared object reached again deeper
  // down is checked against the depth limit without being walked again.
  heights: WeakMap<object, number>;
};
const IN_PROGRESS_V1: object = objectCreate(null) as object;

function snapshotRootV1(
  value: unknown,
  malformed: string,
  ctx: SnapshotContextV1
): unknown {
  try {
    if (value === null || typeof value !== 'object' || arrayIsArray(value))
      throw snapshotErrorV1(malformed);
    const state = objectCreate(null) as SnapshotStateV1;
    state.visits = 0;
    state.copies = new WeakMapV1<object, unknown>();
    state.heights = new WeakMapV1<object, number>();
    return snapshotValueV1(value, malformed, 0, state, ctx);
  } catch (error) {
    throw new ErrorV1(snapshotErrorMessageV1(error) ?? malformed);
  }
}

// The height of a value already snapshotted: 0 for a primitive.
function snapshotHeightV1(state: SnapshotStateV1, value: unknown): number {
  if (value === null || typeof value !== 'object') return 0;
  return weakMapGet(state.heights, value) as number;
}

// depth is the number of objects above value on the current path (0 for the
// root). An object is accepted only if every path through it holds at most
// SNAPSHOT_MAX_DEPTH_V1 nested objects: depth + its height. This holds for a
// shared object reached again deeper down too, so the result does not depend
// on key order, and the recursion never goes deeper than the limit.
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
    return value;
  }
  state.visits += 1;
  if (state.visits > SNAPSHOT_MAX_VISITS_V1) throw snapshotErrorV1(malformed);
  const seen = weakMapGet(state.copies, value);
  if (seen === IN_PROGRESS_V1) throw snapshotErrorV1(malformed); // a cycle
  if (seen !== undefined) {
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
    throw snapshotErrorV1(malformed);
  }
  weakMapSet(state.copies, value, IN_PROGRESS_V1);
  const copy = isArray
    ? snapshotArrayV1(value as unknown[], malformed, depth, state, ctx)
    : snapshotRecordV1(value, malformed, depth, state, ctx);
  weakMapSet(state.copies, value, copy);
  return copy;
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
  // An indexed loop over the captured Reflect.ownKeys result: no array
  // iterator is consulted.
  const keys = reflectOwnKeys(value);
  const count = keys.length;
  for (let index = 0; index < count; index++) {
    const key = keys[index];
    if (typeof key === 'symbol') throw snapshotErrorV1(malformed);
    // A plan inside a result or a history entry is snapshotted like any other
    // value, with the plan error message, chosen before its descriptor is
    // checked so an accessor or a non-enumerable "plan" gets it too.
    let childMalformed = malformed;
    let childRole: SnapshotContextV1['role'] =
      ctx.role === 'history' && key === 'entries'
        ? 'entries'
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
      const descriptor = reflectGetOwnPropertyDescriptor(value, key);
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
        snapshotContextV1(childRole, ctx.planMalformed)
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
  const itemCtx = snapshotContextV1(
    ctx.role === 'entries' ? 'entry' : ctx.role === 'plan' ? 'plan' : 'plain',
    ctx.planMalformed
  );
  const lengthDescriptor = reflectGetOwnPropertyDescriptor(value, 'length');
  if (!isDataDescriptorV1(lengthDescriptor)) throw snapshotErrorV1(malformed);
  const length: unknown = lengthDescriptor.value;
  if (typeof length !== 'number' || !numberIsSafeInteger(length) || length < 0)
    throw snapshotErrorV1(malformed);
  const keys = reflectOwnKeys(value);
  // "length" plus exactly the indices 0..length-1: no holes, no other own key.
  if (keys.length !== length + 1) throw snapshotErrorV1(malformed);
  const out: unknown[] = [];
  let height = 0;
  for (let index = 0; index < length; index++) {
    const key = `${index}`;
    const descriptor = reflectGetOwnPropertyDescriptor(value, key);
    if (!isDataDescriptorV1(descriptor) || descriptor.enumerable !== true)
      throw snapshotErrorV1(malformed);
    const source: unknown = descriptor.value;
    // defineDataV1, not push: an inherited setter on Array.prototype is not run.
    defineDataV1(
      out,
      key,
      snapshotValueV1(source, malformed, depth + 1, state, itemCtx),
      true
    );
    const childHeight = snapshotHeightV1(state, source);
    if (childHeight > height) height = childHeight;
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
  envelope?: { role: 'result' | 'history'; planMalformed: string }
): unknown {
  return snapshotRootV1(
    value,
    malformed,
    envelope === undefined
      ? snapshotContextV1('plain', undefined)
      : snapshotContextV1(envelope.role, envelope.planMalformed)
  );
}

function assertExecutablePlan(plan: KnowledgeQueryPlanV1): void {
  if (
    (plan.version !== 1 && plan.version !== 2) ||
    plan.source !== 'knowledge-image-v5'
  )
    throw new Error('Malformed V5 query plan.');
  const textQuery = plan.textQuery;
  if (textQuery !== undefined) {
    if (plan.search !== null)
      throw new Error(
        'V5 query plan cannot set search and textQuery together.'
      );
    const violation = textQueryViolationV1(textQuery);
    if (violation !== undefined) throw new Error(violation);
  }
  // A unicode-nfkc-v2 plan uses version 2, and only such a plan does. Cores
  // up to 6.2.5 accept only version 1, so they reject a unicode-nfkc-v2 plan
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
  // falsy orderBy or joins is ignored.
  const search = plan.search;
  if (search !== null && typeof search !== 'string')
    throw new Error('Malformed V5 query plan.');
  if (isObjectValueV1(plan.kind) || isObjectValueV1(plan.limit))
    throw new Error('Malformed V5 query plan.');
  const filters = plan.filters;
  if (!arrayIsArray(filters)) throw new Error('Malformed V5 query plan.');
  for (let index = 0; index < filters.length; index++) {
    const filter: unknown = filters[index];
    if (
      !isRecordValueV1(filter) ||
      typeof filter.field !== 'string' ||
      isObjectValueV1(filter.value)
    )
      throw new Error('Malformed V5 query plan.');
  }
  const orderBy: unknown = plan.orderBy;
  if (
    orderBy &&
    (!isRecordValueV1(orderBy) || typeof orderBy.field !== 'string')
  )
    throw new Error('Malformed V5 query plan.');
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
  textQuery: KnowledgeTextQueryV1 | undefined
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
  // Own properties only: a key inherited from Object.prototype is not part of
  // the plan's canonical bytes and must not change how the plan executes.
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
  // without a matcher: a getter is never called, and a hole or an inherited
  // index (Array.prototype[0]) is not a term.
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

// Whether value has an own key other than first and second (indexed loop over
// the captured Reflect.ownKeys result).
function hasOtherKeyV1(value: object, first: string, second: string): boolean {
  const keys = reflectOwnKeys(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (key !== first && key !== second) return true;
  }
  return false;
}

// A UTF-16 code unit in D800-DFFF that is not part of a surrogate pair,
// found with the captured charCodeAt (no RegExp method is looked up).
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
 * an own 'matcher' that is an enumerable data property, so a polluted
 * Object.prototype cannot turn a legacy plan into a unicode-nfkc-v2 plan.
 */
export function textQueryMatcherOfV1(
  textQuery: KnowledgeTextQueryV1 | undefined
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

// A textQuery prepared once per query: the matcher is chosen and every term
// is folded once. Folded object text is not kept from one object to the next,
// so the folded text held at any time is bounded by the largest object, even
// when folded text is much longer than its source.
type PreparedTextQuery = {
  mode: KnowledgeTextQueryModeV1;
  terms: KnowledgeTextQueryTermV1[];
  fold(text: string): string;
  foldObject(object: KnowledgeObjectV1): string;
  // Prepares folded text once for all terms (White_Space collapse for v2).
  haystack(foldedText: string): string;
  // Counts whole-word occurrences of terms[termIndex] in a prepared haystack.
  count(haystack: string, termIndex: number): number;
};

function prepareTextQuery(textQuery: KnowledgeTextQueryV1): PreparedTextQuery {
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
