import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { KiteError } from './errors.js';
import type { KiteCompleteness, KiteCompletenessRule } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_WEB_SLOTS = new WeakSet<object>();

type NodeUtilTypesSubset = {
  isNativeError?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    return proc?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const MAP_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(new Map().entries()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(new Set().values()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF((function* () {})()) as {
      return?: () => unknown;
    } | null;
    return typeof proto?.return === 'function' ? proto.return : undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF([].values()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();

function hasWebBuiltinSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        // not a URL
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        // not a URLSearchParams
      }
    }
    if (DOM_EXCEPTION_NAME) {
      try {
        REFLECT_APPLY(DOM_EXCEPTION_NAME, value, []);
        return true;
      } catch {
        // not a DOMException
      }
    }
    if (!NODE_UTIL_TYPES?.isMapIterator && MAP_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(MAP_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a MapIterator
      }
    }
    if (!NODE_UTIL_TYPES?.isSetIterator && SET_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(SET_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a SetIterator
      }
    }
    if (!NODE_UTIL_TYPES?.isGeneratorObject && GENERATOR_RETURN) {
      try {
        REFLECT_APPLY(GENERATOR_RETURN, value, []);
        return true;
      } catch {
        // not a Generator
      }
    }
    if (ARRAY_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(ARRAY_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not an ArrayIterator
      }
    }
    if (STRING_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(STRING_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a StringIterator
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  if (!NODE_UTIL_TYPES?.isProxy?.(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (NODE_UTIL_TYPES?.isNativeError?.(value)) return true;
    if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isGeneratorObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isExternal?.(value)) return true;
    if (NODE_UTIL_TYPES?.isMapIterator?.(value)) return true;
    if (NODE_UTIL_TYPES?.isSetIterator?.(value)) return true;
    if (NODE_UTIL_TYPES?.isKeyObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isCryptoKey?.(value)) return true;
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltinSlot(value)) return true;
    return false;
  } catch {
    return true;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeHasOwn(value: object, key: PropertyKey): boolean | null {
  try {
    return REFLECT_APPLY(HAS_OWN, value, [key]);
  } catch {
    return null;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  message: string,
  path: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
}

function assertHasLookup(
  value: unknown,
  path: string,
  message: string
): (key: string) => boolean {
  if (!value || typeof value !== 'object') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
  if (isArr) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let hasFn: unknown;
  try {
    hasFn = (value as { has?: unknown }).has;
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
  if (typeof hasFn !== 'function') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  return (key: string) => {
    try {
      return hasFn.call(value, key) === true;
    } catch (error) {
      throw new KiteError('KITE_RULES_INVALID', message, path, error);
    }
  };
}

function readLengthSafe(
  arr: unknown[],
  path: string,
  message: string
): unknown {
  try {
    return arr.length;
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
}

function assertDenseArray<T>(
  value: unknown,
  path: string,
  message: string
): T[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
  if (!isArr) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  const arr = value as unknown[];
  const length = readLengthSafe(arr, path, message);
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (length > 0) {
    const first = safeHasOwn(arr, 0);
    if (first === null) {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
    if (!first) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${path}[0] is not allowed.`,
        `${path}[0]`
      );
    }
    const last = safeHasOwn(arr, length - 1);
    if (last === null) {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
    if (!last) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${path}[${length - 1}] is not allowed.`,
        `${path}[${length - 1}]`
      );
    }
  }
  const snapshot: T[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!Object.is(readLengthSafe(arr, path, message), length)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Array length at ${path} changed during validation.`,
        path
      );
    }
    const present = safeHasOwn(arr, i);
    if (present === null) {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
    if (!present) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${path}[${i}] is not allowed.`,
        `${path}[${i}]`
      );
    }
    let item: T;
    try {
      item = arr[i] as T;
    } catch (error) {
      throw new KiteError('KITE_RULES_INVALID', message, path, error);
    }
    if (!Object.is(readLengthSafe(arr, path, message), length)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Array length at ${path} changed during validation.`,
        path
      );
    }
    snapshot.push(item);
  }
  if (!Object.is(readLengthSafe(arr, path, message), length)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `Array length at ${path} changed during validation.`,
      path
    );
  }
  return snapshot;
}

function assertRule(raw: unknown, index: number): KiteCompletenessRule {
  const path = `completeness.${index}`;
  if (!isPlainRecord(raw)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must be a plain object.',
      path
    );
  }
  const fieldErr =
    'Completeness rule must have own non-empty string id, collection, and obligationId.';
  const id = readOwnField(raw, 'id', fieldErr, path);
  const collection = readOwnField(raw, 'collection', fieldErr, path);
  const obligationId = readOwnField(raw, 'obligationId', fieldErr, path);
  if (
    typeof id !== 'string' ||
    id.trim().length === 0 ||
    typeof collection !== 'string' ||
    collection.trim().length === 0 ||
    typeof obligationId !== 'string' ||
    obligationId.trim().length === 0
  ) {
    throw new KiteError('KITE_RULES_INVALID', fieldErr, path);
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
  const rawDeclarations = readOwnField(
    completeness,
    'declarations',
    'Completeness declarations must be an array.',
    'completeness.declarations'
  );
  const declarations = assertDenseArray<unknown>(
    rawDeclarations,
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
    const fieldErr =
      'Completeness declaration must have own non-empty string id, non-empty string collection, and boolean signed.';
    const id = readOwnField(item, 'id', fieldErr, path);
    const collection = readOwnField(item, 'collection', fieldErr, path);
    const signed = readOwnField(item, 'signed', fieldErr, path);
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof collection !== 'string' ||
      collection.trim().length === 0 ||
      typeof signed !== 'boolean'
    ) {
      throw new KiteError('KITE_RULES_INVALID', fieldErr, path);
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

function assertConsistentRuleCollections(
  rules: readonly KiteCompletenessRule[]
): void {
  const collectionById = new Map<string, string>();
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const existing = collectionById.get(rule.id);
    if (existing !== undefined && existing !== rule.collection) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Completeness rule id "${rule.id}" maps to conflicting collections.`,
        `rules.completeness.${i}.collection`
      );
    }
    collectionById.set(rule.id, rule.collection);
  }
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
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  assertConsistentRuleCollections(checkedRules);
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
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Require id must be a non-empty string.',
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
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  assertConsistentRuleCollections(checkedRules);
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
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  assertConsistentRuleCollections(checkedRules);
  return [...new Set(checkedRules.map((rule) => rule.collection))].sort();
}
