import { CORTEX_CODES, CortexError, type CortexCode } from './errors.js';

export const MAX_SNAPSHOT_DEPTH = 64;
export const MAX_TRACE_SNAPSHOT_NODES = 100_000;
export const MAX_DOSSIER_SNAPSHOT_NODES = 200_000;

const ALLOWED_CORTEX_CODES = new Set<string>(CORTEX_CODES);
const hasOwnProperty = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const reflectApply = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_GET = WeakMap.prototype.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_MAP_SET = WeakMap.prototype.set;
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
    if (reflectApply(hasOwnProperty, value, [Symbol.toStringTag])) return true;
    if (reflectApply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    reflectApply(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    reflectApply(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    reflectApply(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    reflectApply(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    reflectApply(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    reflectApply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      reflectApply(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      reflectApply(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      reflectApply(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      reflectApply(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      reflectApply(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      reflectApply(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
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
      reflectApply(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function validateSnapshotCache(
  cache: unknown,
  path: string
): WeakMap<object, CachedSnapshotEntry> {
  if (!cache || typeof cache !== 'object') {
    throw invalid('Snapshot cache must be a valid CortexSnapshotCache.', path);
  }
  let isArray = false;
  try {
    isArray = Array.isArray(cache);
  } catch {
    throw invalid('Snapshot cache could not be read.', path);
  }
  if (isArray) {
    throw invalid('Snapshot cache must be a valid CortexSnapshotCache.', path);
  }
  let memo: unknown;
  try {
    memo = hasOwnSnapshotField(cache, 'memo')
      ? (cache as { memo?: unknown }).memo
      : undefined;
  } catch {
    throw invalid('Snapshot cache could not be read.', path);
  }
  if (!memo || typeof memo !== 'object') {
    throw invalid('Snapshot cache memo must be a WeakMap.', path);
  }
  try {
    reflectApply(WEAK_MAP_HAS, memo, [WEAK_PROBE]);
  } catch {
    throw invalid('Snapshot cache memo must be a WeakMap.', path);
  }
  return memo as WeakMap<object, CachedSnapshotEntry>;
}

export function hasOwnSnapshotField(target: object, key: PropertyKey): boolean {
  return reflectApply(hasOwnProperty, target, [key]);
}

export function defineSnapshotProperty(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

interface CachedSnapshotEntry {
  value: unknown;
  nodes: number;
  height: number;
}

export interface CortexSnapshotCache {
  memo: WeakMap<object, CachedSnapshotEntry>;
}

export function createCortexSnapshotCache(): CortexSnapshotCache {
  return {
    memo: new WeakMap(),
  };
}

interface SnapshotState {
  visited: number;
  /**
   * Child slots already admitted by enclosing containers but not yet
   * visited. Charged against maxNodes so nested wide containers cannot each
   * pass the budget check independently.
   */
  reserved: number;
  maxNodes: number;
  cache: CortexSnapshotCache;
}

function invalid(message: string, path: string): CortexError {
  return new CortexError('CORTEX_TRACE_INVALID', message, path);
}

/**
 * Safely normalize any thrown error into a fresh { code, message, path }
 * triple. Reads code, message, and path at most once inside a try/catch and
 * verifies code against CORTEX_CODES so forged or getter-mutating Error /
 * CortexError objects cannot leak non-string fields or bypass error contracts.
 */
export function normalizeCortexError(
  error: unknown,
  fallbackMessage: string,
  fallbackPath: string
): { code: CortexCode; message: string; path: string } {
  try {
    if (error && typeof error === 'object') {
      const record = error as {
        code?: unknown;
        message?: unknown;
        path?: unknown;
      };
      const isCortex = error instanceof CortexError;
      const isErr = isCortex || error instanceof Error;
      const code = isCortex ? record.code : undefined;
      const message = isErr ? record.message : undefined;
      const path = isCortex ? record.path : undefined;
      if (
        isCortex &&
        typeof code === 'string' &&
        ALLOWED_CORTEX_CODES.has(code) &&
        typeof message === 'string'
      ) {
        return {
          code: code as CortexCode,
          message,
          path: typeof path === 'string' ? path : fallbackPath,
        };
      }
      if (isErr && typeof message === 'string') {
        return {
          code: 'CORTEX_TRACE_INVALID',
          message,
          path: fallbackPath,
        };
      }
    }
  } catch {
    // Fall through to safe default.
  }
  return {
    code: 'CORTEX_TRACE_INVALID',
    message: fallbackMessage,
    path: fallbackPath,
  };
}

/**
 * Copy untrusted JSON-like input once into fresh null-prototype plain data.
 *
 * - Every own enumerable property and every array element is read at most once
 *   per unique object identity (shared DAG references are memoized per cache,
 *   while still charging expanded node weight and checking remaining depth).
 * - Accessor getters are invoked via Reflect.apply(getter, target, []) so a
 *   custom .call property on a getter function cannot substitute another value.
 * - Only plain objects (prototype Object.prototype, cross-realm Object.prototype,
 *   or null) and dense arrays are accepted; copies use null prototypes and
 *   null-prototype property descriptors so ambient Object.prototype pollution
 *   cannot leak inherited properties or trigger setters.
 * - Non-enumerable own keys/indexes, undefined values, -0 (including array
 *   length -0), sparse arrays, cycles, excessive nesting/DAG expansion, symbol
 *   keys, and non-JSON values are rejected with CORTEX_TRACE_INVALID.
 * - Array length and object key count are checked against remaining node budget
 *   before reading element or property descriptors.
 */
export function snapshotCortexJson(
  value: unknown,
  path: string,
  cache: CortexSnapshotCache = createCortexSnapshotCache(),
  maxNodes: number = MAX_TRACE_SNAPSHOT_NODES
): unknown {
  const safePath = typeof path === 'string' ? path : 'input';
  if (
    typeof maxNodes !== 'number' ||
    !Number.isSafeInteger(maxNodes) ||
    Object.is(maxNodes, -0) ||
    maxNodes <= 0
  ) {
    throw invalid(
      'Snapshot maxNodes must be a positive safe integer.',
      safePath
    );
  }
  const memo = validateSnapshotCache(cache, safePath);
  return snapshotValue(value, safePath, new Set<object>(), 0, {
    visited: 0,
    reserved: 0,
    maxNodes,
    cache: { memo },
  }).value;
}

function snapshotValue(
  value: unknown,
  path: string,
  seen: Set<object>,
  depth: number,
  state: SnapshotState
): { value: unknown; height: number } {
  state.visited += 1;
  if (state.visited + state.reserved > state.maxNodes) {
    throw invalid('Input exceeds maximum snapshot node budget.', path);
  }
  if (value === null) return { value: null, height: 0 };
  if (value === undefined) {
    throw invalid(
      'undefined is not a JSON value; use null or omit the field.',
      path
    );
  }
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return { value, height: 0 };
  if (type === 'number') {
    if (!Number.isFinite(value as number) || Object.is(value, -0)) {
      throw invalid('Non-canonical numbers are not JSON values.', path);
    }
    return { value, height: 0 };
  }
  if (type !== 'object') {
    throw invalid('Unsupported non-JSON value (' + type + ').', path);
  }
  const object = value as object;
  if (seen.has(object)) {
    throw invalid('Circular structures are not JSON values.', path);
  }
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw invalid('Input nesting exceeds maximum depth.', path);
  }
  const cached = reflectApply(WEAK_MAP_GET, state.cache.memo, [object]) as
    CachedSnapshotEntry | undefined;
  if (cached !== undefined) {
    if (depth + cached.height > MAX_SNAPSHOT_DEPTH) {
      throw invalid('Input nesting exceeds maximum depth.', path);
    }
    // Current node was already counted once at entry; add the remaining
    // expanded weight of the cached subtree.
    state.visited += cached.nodes - 1;
    if (state.visited + state.reserved > state.maxNodes) {
      throw invalid('Input exceeds maximum snapshot node budget.', path);
    }
    return { value: cached.value, height: cached.height };
  }
  const startVisited = state.visited;
  seen.add(object);
  try {
    let isArray: boolean;
    try {
      isArray = Array.isArray(object);
    } catch {
      throw invalid('Input object could not be inspected.', path);
    }
    const result = isArray
      ? snapshotArray(object as unknown[], path, seen, depth, state)
      : snapshotRecord(object, path, seen, depth, state);
    const nodes = state.visited - startVisited + 1;
    reflectApply(WEAK_MAP_SET, state.cache.memo, [
      object,
      {
        value: result.value,
        nodes,
        height: result.height,
      },
    ]);
    return result;
  } finally {
    seen.delete(object);
  }
}

function readDescriptorValue(
  target: object,
  descriptor: PropertyDescriptor,
  path: string
): unknown {
  if (hasOwnSnapshotField(descriptor, 'value')) {
    return descriptor.value;
  }
  const getter = hasOwnSnapshotField(descriptor, 'get')
    ? descriptor.get
    : undefined;
  if (typeof getter === 'function') {
    try {
      return reflectApply(getter, target, []);
    } catch {
      throw invalid('Property getter threw while reading input.', path);
    }
  }
  return undefined;
}

function isOwnEnumerable(descriptor: PropertyDescriptor | undefined): boolean {
  return (
    Boolean(descriptor) &&
    hasOwnSnapshotField(descriptor!, 'enumerable') &&
    descriptor!.enumerable === true
  );
}

function snapshotArray(
  array: unknown[],
  path: string,
  seen: Set<object>,
  depth: number,
  state: SnapshotState
): { value: unknown[]; height: number } {
  let lengthDesc: PropertyDescriptor | undefined;
  try {
    lengthDesc = Object.getOwnPropertyDescriptor(array, 'length');
  } catch {
    throw invalid('Array could not be inspected.', path);
  }
  const length = lengthDesc
    ? readDescriptorValue(array, lengthDesc, path + '.length')
    : undefined;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0) ||
    length > 0xffffffff
  ) {
    throw invalid('Array length is invalid.', path);
  }
  // Check node budget BEFORE enumerating own keys or reading element
  // descriptors, so an oversized dense array performs zero array element
  // descriptor reads (only reading length).
  const remaining = state.maxNodes - state.visited - state.reserved;
  if (length > remaining) {
    throw invalid('Input exceeds maximum snapshot node budget.', path);
  }
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(array);
  } catch {
    throw invalid('Array could not be inspected.', path);
  }
  if (keys.length - 1 > remaining) {
    throw invalid('Input exceeds maximum snapshot node budget.', path);
  }
  // Reserve one slot per element cumulatively, before reading any element
  // descriptor, so nested wide arrays share one budget.
  state.reserved += length;
  const descriptors = new Map<number, PropertyDescriptor>();
  for (const key of keys) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
    if (key === 'length') continue;
    const index = Number(key);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      throw invalid('Arrays must not carry extra own properties.', path);
    }
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(array, key);
    } catch {
      throw invalid(
        'Array element descriptor could not be read.',
        path + '[' + key + ']'
      );
    }
    if (!isOwnEnumerable(descriptor)) {
      throw invalid(
        'Non-enumerable array elements are not accepted.',
        path + '[' + key + ']'
      );
    }
    descriptors.set(index, descriptor!);
  }
  if (descriptors.size !== length) {
    throw invalid('Sparse arrays are not accepted.', path);
  }
  const out: unknown[] = [];
  let maxChildHeight = 0;
  for (let index = 0; index < length; index += 1) {
    const elementPath = path + '[' + index + ']';
    const descriptor = descriptors.get(index);
    if (!descriptor) {
      throw invalid('Sparse arrays are not accepted.', elementPath);
    }
    const val = readDescriptorValue(array, descriptor, elementPath);
    state.reserved -= 1;
    const child = snapshotValue(val, elementPath, seen, depth + 1, state);
    if (val !== null && typeof val === 'object') {
      const branchHeight = child.height + 1;
      if (branchHeight > maxChildHeight) maxChildHeight = branchHeight;
    }
    defineSnapshotProperty(out, out.length, child.value);
  }
  return { value: out, height: maxChildHeight };
}

function snapshotRecord(
  record: object,
  path: string,
  seen: Set<object>,
  depth: number,
  state: SnapshotState
): { value: Record<string, unknown>; height: number } {
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(record);
  } catch {
    throw invalid('Object could not be inspected.', path);
  }
  if (
    proto !== Object.prototype &&
    proto !== null &&
    !(typeof proto === 'object' && isCrossRealmObjectPrototype(proto))
  ) {
    throw invalid('Only plain objects are accepted.', path);
  }
  if (hasBuiltinBrand(record)) {
    throw invalid('Only plain objects are accepted.', path);
  }
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(record);
  } catch {
    throw invalid('Object could not be inspected.', path);
  }
  // Check node budget BEFORE reading property descriptors or allocating a
  // descriptor list.
  const remaining = state.maxNodes - state.visited - state.reserved;
  if (keys.length > remaining) {
    throw invalid('Input exceeds maximum snapshot node budget.', path);
  }
  // Reserve one slot per key cumulatively, before reading any property
  // descriptor, so nested wide objects share one budget.
  state.reserved += keys.length;
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
    const valuePath = path + '.' + key;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch {
      throw invalid('Property descriptor could not be read.', valuePath);
    }
    if (!isOwnEnumerable(descriptor)) {
      throw invalid(
        'Non-enumerable object properties are not accepted.',
        valuePath
      );
    }
    defineSnapshotProperty(descriptors, descriptors.length, [key, descriptor!]);
  }
  const out: Record<string, unknown> = Object.create(null);
  let maxChildHeight = 0;
  for (const [key, descriptor] of descriptors) {
    const valuePath = path + '.' + key;
    const val = readDescriptorValue(record, descriptor, valuePath);
    state.reserved -= 1;
    const child = snapshotValue(val, valuePath, seen, depth + 1, state);
    if (val !== null && typeof val === 'object') {
      const branchHeight = child.height + 1;
      if (branchHeight > maxChildHeight) maxChildHeight = branchHeight;
    }
    defineSnapshotProperty(out, key, child.value);
  }
  return { value: out, height: maxChildHeight };
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (Object.getPrototypeOf(proto) !== null) return false;
    if (reflectApply(hasOwnProperty, proto, [Symbol.toStringTag])) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (
      !ctorDesc ||
      !hasOwnSnapshotField(ctorDesc, 'value') ||
      typeof ctorDesc.value !== 'function'
    ) {
      return false;
    }
    const ctor = ctorDesc.value;
    const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (
      !ctorProtoDesc ||
      !hasOwnSnapshotField(ctorProtoDesc, 'value') ||
      ctorProtoDesc.value !== proto
    ) {
      return false;
    }
    const fnProto = Object.getPrototypeOf(ctor);
    if (!fnProto || Object.getPrototypeOf(fnProto) !== proto) {
      return false;
    }
    const toStringDesc = Object.getOwnPropertyDescriptor(proto, 'toString');
    const hasOwnDesc = Object.getOwnPropertyDescriptor(proto, 'hasOwnProperty');
    return (
      Boolean(
        toStringDesc &&
        hasOwnSnapshotField(toStringDesc, 'value') &&
        typeof toStringDesc.value === 'function'
      ) &&
      Boolean(
        hasOwnDesc &&
        hasOwnSnapshotField(hasOwnDesc, 'value') &&
        typeof hasOwnDesc.value === 'function'
      )
    );
  } catch {
    return false;
  }
}

/**
 * Portable deep copy for already-snapshotted, acyclic, bounded-depth JSON data.
 * Avoids requiring the host global structuredClone in browser/RN/minimal runtimes
 * while returning fresh plain objects/arrays detached from the input.
 */
export function cloneSnapshotJson<T>(value: T): T {
  return cloneSnapshotJsonInternal(value, new Set<object>(), 0) as T;
}

function cloneSnapshotJsonInternal(
  value: unknown,
  seen: Set<object>,
  depth: number
): unknown {
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw invalid('Input nesting exceeds maximum depth.', 'snapshot');
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    throw invalid('Circular structures are not JSON values.', 'snapshot');
  }
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    throw invalid('Snapshot value could not be inspected.', 'snapshot');
  }
  if (isArray) {
    const arr = value as unknown[];
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw invalid('Array length is invalid.', 'snapshot');
    }
    if (Object.keys(arr).length < len) {
      throw invalid('Sparse arrays are not accepted.', 'snapshot');
    }
    seen.add(arr);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (!hasOwnSnapshotField(arr, i)) {
          throw invalid('Sparse arrays are not accepted.', 'snapshot');
        }
        defineSnapshotProperty(
          out,
          i,
          cloneSnapshotJsonInternal(arr[i], seen, depth + 1)
        );
      }
      return out;
    } finally {
      seen.delete(arr);
    }
  }
  if (hasBuiltinBrand(value)) {
    throw invalid('Only plain objects are accepted.', 'snapshot');
  }
  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      defineSnapshotProperty(
        out,
        key,
        cloneSnapshotJsonInternal(record[key], seen, depth + 1)
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}
