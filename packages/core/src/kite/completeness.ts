import { KiteError } from './errors.js';
import type { KiteCompleteness, KiteCompletenessRule } from './types.js';

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function assertHasLookup(
  value: unknown,
  path: string,
  message: string
): (key: string) => boolean {
  if (!value || typeof value !== 'object') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let hasFn: unknown;
  try {
    hasFn = (value as { has?: unknown }).has;
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (typeof hasFn !== 'function') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  return (key: string) => hasFn.call(value, key) === true;
}

function assertDenseArray<T>(
  value: unknown,
  path: string,
  message: string
): T[] {
  let isArr = false;
  let length = 0;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) {
      length = (value as unknown[]).length;
    }
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (
    !isArr ||
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  const arr = value as unknown[];
  const snapshot = new Array<T>(length);
  for (let i = 0; i < length; i += 1) {
    let present = false;
    try {
      present = hasOwn(arr, i);
    } catch {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
    if (!present) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${path}[${i}] is not allowed.`,
        `${path}[${i}]`
      );
    }
    try {
      snapshot[i] = arr[i] as T;
    } catch {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
  }
  return snapshot;
}

function assertRule(raw: unknown, index: number): KiteCompletenessRule {
  if (!isPlainRecord(raw)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must be a plain object.',
      `completeness.${index}`
    );
  }
  const record = raw as Record<string, unknown>;
  const id = hasOwn(record, 'id') ? record.id : undefined;
  const collection = hasOwn(record, 'collection')
    ? record.collection
    : undefined;
  const obligationId = hasOwn(record, 'obligationId')
    ? record.obligationId
    : undefined;
  if (
    typeof id !== 'string' ||
    typeof collection !== 'string' ||
    typeof obligationId !== 'string'
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own string id, collection, and obligationId.',
      `completeness.${index}`
    );
  }
  return { id, collection, obligationId };
}

function signedCollectionsById(
  completeness: KiteCompleteness
): Map<string, Set<string>> {
  if (!isPlainRecord(completeness)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness must be a plain object.',
      'completeness'
    );
  }
  const declarations = assertDenseArray<unknown>(
    hasOwn(completeness, 'declarations')
      ? completeness.declarations
      : undefined,
    'completeness.declarations',
    'Completeness declarations must be an array.'
  );
  const seenIds = new Set<string>();
  const byId = new Map<string, Set<string>>();
  for (let i = 0; i < declarations.length; i += 1) {
    const item = declarations[i];
    const path = `completeness.declarations.${i}`;
    if (!isPlainRecord(item)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must be a plain object.',
        path
      );
    }
    const record = item as Record<string, unknown>;
    const id = hasOwn(record, 'id') ? record.id : undefined;
    const collection = hasOwn(record, 'collection')
      ? record.collection
      : undefined;
    const signed = hasOwn(record, 'signed') ? record.signed : undefined;
    if (
      typeof id !== 'string' ||
      typeof collection !== 'string' ||
      typeof signed !== 'boolean'
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must have own string id, string collection, and boolean signed.',
        path
      );
    }
    if (seenIds.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Duplicate completeness declaration id "${id}".`,
        `${path}.id`
      );
    }
    seenIds.add(id);
    if (!signed) continue;
    let collections = byId.get(id);
    if (!collections) {
      collections = new Set<string>();
      byId.set(id, collections);
    }
    collections.add(collection);
  }
  return byId;
}

function isRuleSigned(
  rule: KiteCompletenessRule,
  signedById: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  const collections = signedById.get(rule.id);
  return collections !== undefined && collections.has(rule.collection);
}

export function coveredObligationIds(
  rules: readonly KiteCompletenessRule[],
  completeness: KiteCompleteness,
  unmet: ReadonlySet<string>
): string[] {
  assertNotHugeSparse(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  );
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  const isUnmet = assertHasLookup(
    unmet,
    'unmet',
    'Unmet obligation set must expose has().'
  );
  const signedById = signedCollectionsById(completeness);
  const coverageByObligation = new Map<string, boolean>();
  for (const rule of checkedRules) {
    const signed = isRuleSigned(rule, signedById);
    const prev = coverageByObligation.get(rule.obligationId);
    coverageByObligation.set(
      rule.obligationId,
      prev === undefined ? signed : prev && signed
    );
  }
  const covered: string[] = [];
  for (const [obligationId, allSigned] of coverageByObligation.entries()) {
    if (allSigned && isUnmet(obligationId)) {
      covered.push(obligationId);
    }
  }
  return covered.sort();
}

export function openRequirementIds(
  requireIds: readonly string[],
  met: ReadonlySet<string>,
  covered: ReadonlySet<string>
): string[] {
  assertNotHugeSparse(
    requireIds,
    'rules.require',
    'Require ids must be an array.'
  );
  const checked = assertDenseArray<unknown>(
    requireIds,
    'rules.require',
    'Require ids must be an array.'
  );
  const isMet = assertHasLookup(met, 'met', 'Met set must expose has().');
  const isCovered = assertHasLookup(
    covered,
    'covered',
    'Covered set must expose has().'
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < checked.length; i += 1) {
    const id = checked[i];
    if (typeof id !== 'string') {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Require id must be a string.',
        `rules.require.${i}`
      );
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (!isMet(id) && !isCovered(id)) out.push(id);
  }
  return out;
}

export function completenessGapIds(
  rules: readonly KiteCompletenessRule[],
  completeness: KiteCompleteness
): string[] {
  assertNotHugeSparse(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  );
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  const signedById = signedCollectionsById(completeness);
  return [
    ...new Set(
      checkedRules
        .filter((rule) => !isRuleSigned(rule, signedById))
        .map((rule) => rule.id)
    ),
  ].sort();
}

export function negativeCollections(
  rules: readonly KiteCompletenessRule[]
): string[] {
  assertNotHugeSparse(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  );
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  return [...new Set(checkedRules.map((rule) => rule.collection))].sort();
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

function assertNotHugeSparse(
  value: unknown,
  path: string,
  message: string
): void {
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
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    keyCount < len
  ) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
}
