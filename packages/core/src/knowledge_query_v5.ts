import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  V5_MAX_CBOR_DEPTH,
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
      : snapshotPlanV1(
          expression,
          'V5 query plan must be a plain object whose own keys are data properties and whose accessors are rejected.'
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
  // The result is snapshotted once, so every field is read once and the plan,
  // roots and hits that are checked are the ones the caller passed.
  const snapshot = snapshotRecordOnceV1(
    result,
    'V5 query result must be a plain object whose own keys are data properties and whose accessors are rejected.',
    0
  ) as KnowledgeQueryResultV1 | undefined;
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    snapshot.version !== 1 ||
    snapshot.stateRoot !== image.stateRoot
  )
    throw new Error('V5 query result state root mismatch.');
  const expected = queryKnowledgeImageV5(image, snapshot.plan);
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
  const actualHits = canonicalCbor(normalizeHits(snapshot.hits));
  const hitsMatch =
    expectedHits.length === actualHits.length &&
    expectedHits.every((byte, index) => byte === actualHits[index]);
  if (
    expected.planRoot !== snapshot.planRoot ||
    expected.resultRoot !== snapshot.resultRoot ||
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

// One generic snapshot of a whole plan, taken before any other read.
//
// Rules, at every depth:
// - A record must be plain: its prototype is exactly Object.prototype or null.
//   Date, Map, class instances and any other object are rejected.
// - An array must be a plain array: prototype exactly Array.prototype, own keys
//   only "length" and canonical indices, no holes, no own methods or iterator.
// - Any symbol key is rejected, on records and on arrays.
// - Any accessor is rejected, without being called (descriptor check).
// - Every value is read once, from its descriptor, and copied recursively, so
//   the copy shares no object with the caller.
// - The built-ins used to inspect inputs are captured when the module loads.
//   Inherited properties are never read. A record whose prototype is neither
//   Object.prototype nor null is rejected, so a field inherited from a custom
//   prototype never reaches the copy. A field inherited from Object.prototype
//   (prototype pollution) is not an own key, so it is absent from the
//   null-prototype copy and treated as missing.
// - Any non-enumerable own string key is rejected, on every record: it is not
//   encoded by canonical CBOR, but it can be read directly.
// - Nesting deeper than the canonical CBOR limit is rejected.
// A Proxy can change what its traps report; it is outside these rules and only
// a thrown trap is turned into the malformed error.
export function snapshotPlanV1(
  plan: KnowledgeQueryPlanV1,
  malformed: string
): KnowledgeQueryPlanV1 {
  try {
    if (!plan || typeof plan !== 'object' || !isPlainSnapshotObjectV1(plan))
      throw new Error(malformed);
    return snapshotValueV1(
      plan,
      malformed,
      1,
      new Set(),
      { nodes: 0 },
      { role: 'plan' }
    ) as KnowledgeQueryPlanV1;
  } catch (error) {
    if (isSnapshotErrorV1(error)) throw new Error(error.message);
    throw new Error(malformed);
  }
}

// Intrinsics captured at module load, so later changes to built-ins or to
// Object.prototype / Array.prototype do not change how inputs are inspected.
const objectGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const objectGetPrototypeOf = Object.getPrototypeOf;
const objectDefineProperty = Object.defineProperty;
const objectCreate = Object.create;
const objectHasOwn = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const reflectOwnKeys = Reflect.ownKeys;
const arrayIsArray = Array.isArray;
const arrayBufferIsView = ArrayBuffer.isView;
const numberIsSafeInteger = Number.isSafeInteger;
const dateGetTime = Date.prototype.getTime;
const mapGet = Map.prototype.get;
const setHas = Set.prototype.has;
const setAdd = Set.prototype.add;
const setDelete = Set.prototype.delete;
const objectFreeze = Object.freeze;
const functionHasInstance = objectGetOwnPropertyDescriptor(
  Function.prototype,
  Symbol.hasInstance
)?.value as (this: unknown, value: unknown) => boolean;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const regexpExec = RegExp.prototype.exec;
const promiseThen = Promise.prototype.then;
const errorToString = Error.prototype.toString;
const typedArrayTag = objectGetOwnPropertyDescriptor(
  objectGetPrototypeOf(Uint8Array.prototype) as object,
  Symbol.toStringTag
)?.get;
const dataViewTag = objectGetOwnPropertyDescriptor(
  DataView.prototype,
  Symbol.toStringTag
)?.get;
const objectPrototype = Object.prototype;
const arrayPrototype = Array.prototype;
// Largest number of containers copied into one snapshot.
const SNAPSHOT_MAX_NODES_V1 = 1_000_000;

function isPlainSnapshotObjectV1(value: object): boolean {
  if (arrayIsArray(value)) return false;
  const proto = objectGetPrototypeOf(value);
  return proto === objectPrototype || proto === null;
}

function hasOwnV1(value: object, key: PropertyKey): boolean {
  return objectHasOwn.call(value, key) as boolean;
}

// A data descriptor, checked on the descriptor's own keys: an accessor
// descriptor has no own "value", even if Object.prototype.value is polluted.
function isDataDescriptorV1(
  descriptor: PropertyDescriptor | undefined
): descriptor is PropertyDescriptor & { value: unknown } {
  return descriptor !== undefined && hasOwnV1(descriptor, 'value');
}

// Define an own data property without consulting inherited setters, getters
// or "enumerable" on Object.prototype.
function defineDataV1(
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

function brandCheckFailsV1(check: () => unknown): boolean {
  try {
    check();
    return false;
  } catch {
    return true;
  }
}

// Objects with internal slots (Date, Map, Set, RegExp, Promise, Error, boxed
// primitives, typed arrays, ...) whose prototype was changed to
// Object.prototype or null. They are not plain records.
function isExoticObjectV1(value: object): boolean {
  if (arrayBufferIsView(value) || functionHasInstance.call(ArrayBuffer, value))
    return true;
  if (!brandCheckFailsV1(() => dateGetTime.call(value))) return true;
  if (!brandCheckFailsV1(() => mapGet.call(value as Map<unknown, unknown>, 0)))
    return true;
  if (!brandCheckFailsV1(() => setHas.call(value as Set<unknown>, 0)))
    return true;
  if (
    !brandCheckFailsV1(() =>
      weakMapHas.call(value as WeakMap<object, unknown>, objectPrototype)
    )
  )
    return true;
  if (
    !brandCheckFailsV1(() =>
      weakSetHas.call(value as WeakSet<object>, objectPrototype)
    )
  )
    return true;
  if (!brandCheckFailsV1(() => regexpExec.call(value as RegExp, '')))
    return true;
  if (!brandCheckFailsV1(() => promiseThen.call(value as Promise<unknown>)))
    return true;
  if (
    !brandCheckFailsV1(() => errorToString.call(value)) &&
    hasOwnV1(value, 'message') === false &&
    objectToString.call(value) === '[object Error]'
  )
    return true;
  if (
    typedArrayTag !== undefined &&
    typeof typedArrayTag.call(value) === 'string'
  )
    return true;
  // DataView has no public brand check other than its tag getter.
  if (dataViewTag !== undefined && typeof dataViewTag.call(value) === 'string')
    return true;
  const tag = objectToString.call(value);
  return (
    tag === '[object Arguments]' ||
    tag === '[object Number]' ||
    tag === '[object String]' ||
    tag === '[object Boolean]' ||
    tag === '[object Symbol]' ||
    tag === '[object BigInt]' ||
    tag === '[object Error]'
  );
}

type SnapshotBudgetV1 = { nodes: number };

// Errors raised by the snapshot itself. Anything else (a Proxy trap, a
// thrown value whose message is an accessor) becomes the malformed error.
const SNAPSHOT_ERROR_V1 = Symbol('snapshot');
class SnapshotErrorV1 extends Error {
  readonly [SNAPSHOT_ERROR_V1] = true;
}
function isSnapshotErrorV1(error: unknown): error is SnapshotErrorV1 {
  // Read the brand from the descriptor: a thrown object with a getter or a
  // Proxy trap on the brand is not run, and is not a snapshot error.
  if (typeof error !== 'object' || error === null) return false;
  try {
    const descriptor = objectGetOwnPropertyDescriptor(error, SNAPSHOT_ERROR_V1);
    return (
      descriptor !== undefined &&
      hasOwnV1(descriptor, 'value') &&
      descriptor.value === true
    );
  } catch {
    return false;
  }
}

// Where the snapshot is, so that a plan inside a query result or a history
// entry keeps the plan error message. Every value is still snapshotted.
type SnapshotContextV1 = {
  planMalformed?: string;
  role: 'plain' | 'result' | 'history' | 'entries' | 'entry' | 'plan';
};

function snapshotValueV1(
  value: unknown,
  malformed: string,
  depth: number,
  path: Set<object>,
  budget: SnapshotBudgetV1,
  ctx: SnapshotContextV1
): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol')
      throw new SnapshotErrorV1(malformed);
    return value;
  }
  if (depth > V5_MAX_CBOR_DEPTH) throw new SnapshotErrorV1(malformed);
  if (setHas.call(path, value)) throw new SnapshotErrorV1(malformed);
  budget.nodes += 1;
  if (budget.nodes > SNAPSHOT_MAX_NODES_V1)
    throw new SnapshotErrorV1(malformed);
  setAdd.call(path, value);
  try {
    if (arrayIsArray(value))
      return snapshotArrayV1(
        value as unknown[],
        malformed,
        depth,
        path,
        budget,
        ctx
      );
    if (!isPlainSnapshotObjectV1(value) || isExoticObjectV1(value))
      throw new SnapshotErrorV1(malformed);
    return snapshotRecordV1(value, malformed, depth, path, budget, ctx);
  } finally {
    setDelete.call(path, value);
  }
}

function snapshotRecordV1(
  value: object,
  malformed: string,
  depth: number,
  path: Set<object>,
  budget: SnapshotBudgetV1,
  ctx: SnapshotContextV1
): Record<string, unknown> {
  const out: Record<string, unknown> = objectCreate(null) as Record<
    string,
    unknown
  >;
  for (const key of reflectOwnKeys(value)) {
    if (typeof key === 'symbol') throw new SnapshotErrorV1(malformed);
    const descriptor = objectGetOwnPropertyDescriptor(value, key);
    if (!isDataDescriptorV1(descriptor)) throw new SnapshotErrorV1(malformed);
    // A non-enumerable own property is not encoded by canonical CBOR, but can
    // still be read directly. It is rejected everywhere.
    if (descriptor.enumerable !== true) throw new SnapshotErrorV1(malformed);
    // A plan inside a result or a history entry is snapshotted like any other
    // value, with the plan error message.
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
    try {
      child = snapshotValueV1(
        descriptor.value,
        childMalformed,
        depth + 1,
        path,
        budget,
        { planMalformed: ctx.planMalformed, role: childRole }
      );
    } catch (error) {
      // Keep the message chosen deeper down (a plan inside an entry).
      if (isSnapshotErrorV1(error)) throw error;
      throw new SnapshotErrorV1(childMalformed);
    }
    defineDataV1(out, key, child, true);
  }
  return out;
}

function snapshotArrayV1(
  value: unknown[],
  malformed: string,
  depth: number,
  path: Set<object>,
  budget: SnapshotBudgetV1,
  ctx: SnapshotContextV1
): unknown[] {
  const itemCtx: SnapshotContextV1 = {
    planMalformed: ctx.planMalformed,
    role:
      ctx.role === 'entries' ? 'entry' : ctx.role === 'plan' ? 'plan' : 'plain',
  };
  if (objectGetPrototypeOf(value) !== arrayPrototype)
    throw new SnapshotErrorV1(malformed);
  const lengthDescriptor = objectGetOwnPropertyDescriptor(value, 'length');
  if (!isDataDescriptorV1(lengthDescriptor))
    throw new SnapshotErrorV1(malformed);
  const length: unknown = lengthDescriptor.value;
  if (typeof length !== 'number' || !numberIsSafeInteger(length) || length < 0)
    throw new SnapshotErrorV1(malformed);
  const keys = reflectOwnKeys(value);
  // "length" plus exactly the indices 0..length-1: no holes, no other own key.
  if (keys.length !== length + 1) throw new SnapshotErrorV1(malformed);
  const out: unknown[] = [];
  for (let index = 0; index < length; index++) {
    const descriptor = objectGetOwnPropertyDescriptor(value, String(index));
    if (!isDataDescriptorV1(descriptor) || descriptor.enumerable !== true)
      throw new SnapshotErrorV1(malformed);
    // defineDataV1, not push: an inherited setter on Array.prototype is not run.
    defineDataV1(
      out,
      String(index),
      snapshotValueV1(
        descriptor.value,
        malformed,
        depth + 1,
        path,
        budget,
        itemCtx
      ),
      true
    );
  }
  return out;
}

// One snapshot of any caller record (a query result, a history), with the
// same rules as snapshotPlanV1 at every depth.
export function snapshotRecordOnceV1(
  value: unknown,
  malformed: string,
  depth = 1,
  envelope?: { role: 'result' | 'history'; planMalformed: string }
): unknown {
  try {
    if (!value || typeof value !== 'object' || !isPlainSnapshotObjectV1(value))
      throw new Error(malformed);
    return snapshotValueV1(
      value,
      malformed,
      depth,
      new Set(),
      { nodes: 0 },
      {
        role: envelope?.role ?? 'plain',
        planMalformed: envelope?.planMalformed,
      }
    );
  } catch (error) {
    if (isSnapshotErrorV1(error)) throw new Error(error.message);
    throw new Error(malformed);
  }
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
}

function textQueryHasMatcher(textQuery: unknown): boolean {
  return (
    !!textQuery && typeof textQuery === 'object' && hasOwn(textQuery, 'matcher')
  );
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
  // A plan with a matcher is held to its canonical representation: textQuery
  // and its terms are plain objects (an array is encoded by canonical CBOR as
  // an array, without its named properties, so planRoot would not bind them),
  // and mode, rank, terms, text and phrase are enumerable data properties
  // (planRoot skips non-enumerable properties and reads accessors).
  const hasMatcher = hasOwn(textQuery, 'matcher');
  if (hasMatcher && !isPlainObject(textQuery))
    return 'V5 text query with a matcher must be a plain object.';
  if (
    hasMatcher &&
    !(['mode', 'rank', 'terms'] as const).every((key) =>
      isEnumerableData(textQuery, key)
    )
  )
    return 'V5 text query mode, rank and terms must be enumerable data properties when a matcher is set.';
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
    return 'Malformed V5 text query.';
  }
  // A plan without matcher is validated as before textQuery.matcher existed,
  // where other keys were ignored. Once matcher is set, the key set is strict,
  // so a misspelt key cannot be silently ignored by a unicode-nfkc-v2 plan.
  for (const key of hasMatcher ? Reflect.ownKeys(textQuery) : []) {
    if (typeof key !== 'string' || !TEXT_QUERY_KEYS.has(key))
      return `Unknown V5 text query key ${describeForError(key)}. Allowed keys: mode, terms, rank, matcher.`;
  }
  let isV2 = false;
  if (hasMatcher) {
    // planRoot hashes the enumerable own properties, and reads an accessor
    // when it does, so the matcher a plan runs with must be an enumerable
    // data property: a non-enumerable one is not hashed, and an accessor can
    // return another value later.
    const descriptor = Object.getOwnPropertyDescriptor(textQuery, 'matcher');
    if (!descriptor || !descriptor.enumerable || !hasOwnV1(descriptor, 'value'))
      return 'V5 text query matcher must be an enumerable data property.';
    const matcher: unknown = descriptor.value;
    if (
      typeof matcher !== 'string' ||
      !(KNOWLEDGE_TEXT_QUERY_MATCHERS_V1 as readonly string[]).includes(matcher)
    )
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
  for (let index = 0; index < termList.length; index++) {
    let term: unknown;
    if (hasMatcher) {
      // Check the descriptor before reading: a getter at this index could
      // replace itself with a data property while it runs, so validation
      // would see another term than execution.
      const descriptor = Object.getOwnPropertyDescriptor(
        termList,
        String(index)
      );
      if (
        descriptor === undefined ||
        descriptor.enumerable !== true ||
        !hasOwnV1(descriptor, 'value')
      )
        return 'V5 text query terms with a matcher must be a plain array of enumerable data properties.';
      term = descriptor.value;
    } else {
      term = termList[index];
    }
    if (!term || typeof term !== 'object')
      return 'Malformed V5 text query term.';
    if (
      hasMatcher &&
      (!isPlainObject(term) ||
        !isEnumerableData(term, 'text') ||
        !isEnumerableData(term, 'phrase'))
    )
      return 'V5 text query terms with a matcher must be plain objects whose text and phrase are enumerable data properties.';
    const text = ownValue(term, 'text');
    if (
      typeof text !== 'string' ||
      text.length === 0 ||
      typeof ownValue(term, 'phrase') !== 'boolean'
    )
      return 'Malformed V5 text query term.';
    if (
      hasMatcher &&
      Reflect.ownKeys(term).some((key) => key !== 'text' && key !== 'phrase')
    )
      return 'V5 text query terms with a matcher allow only text and phrase.';
    // A lone surrogate could match half of a supplementary character, and
    // CBOR would hash it as U+FFFD instead of the term that ran.
    if (isV2 && LONE_SURROGATE.test(text))
      return 'unicode-nfkc-v2 text query terms must be well-formed UTF-16.';
  }
  return undefined;
}

function isPlainObject(value: object): boolean {
  if (Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isPlainArray(value: unknown[]): boolean {
  return (
    Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    !Object.prototype.hasOwnProperty.call(value, Symbol.iterator)
  );
}

function isEnumerableData(value: object, key: string): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return (
    descriptor !== undefined &&
    descriptor.enumerable === true &&
    hasOwnV1(descriptor, 'value')
  );
}

const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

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
  const descriptor = Object.getOwnPropertyDescriptor(textQuery, 'matcher');
  return descriptor !== undefined &&
    descriptor.enumerable &&
    hasOwnV1(descriptor, 'value') &&
    descriptor.value === 'unicode-nfkc-v2'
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
  let terms = textQuery.terms;
  if (hasOwn(textQuery, 'matcher')) {
    // With a matcher, copy by index into a plain array, so execution reads
    // the same terms that validation and canonical CBOR read by index.
    terms = [];
    for (let index = 0; index < textQuery.terms.length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(
        textQuery.terms,
        String(index)
      );
      const term = (
        descriptor !== undefined && hasOwnV1(descriptor, 'value')
          ? descriptor.value
          : textQuery.terms[index]
      ) as KnowledgeTextQueryTermV1;
      terms.push({ text: term.text, phrase: term.phrase });
    }
  }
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
