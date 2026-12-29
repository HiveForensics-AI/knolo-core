import { CORTEX_CODES, CortexError, type CortexCode } from './errors.js';

export const MAX_SNAPSHOT_DEPTH = 64;
export const MAX_TRACE_SNAPSHOT_NODES = 100_000;
export const MAX_DOSSIER_SNAPSHOT_NODES = 200_000;

const ALLOWED_CORTEX_CODES = new Set<string>(CORTEX_CODES);
const hasOwnProperty = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const reflectApply = Reflect.apply;
const weakMapGet = WeakMap.prototype.get;
const weakMapSet = WeakMap.prototype.set;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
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
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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
  memo: WeakMap<object, CachedSnapshotEntry>;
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
  const safeFallbackMessage =
    typeof fallbackMessage === 'string'
      ? fallbackMessage
      : 'Invalid Cortex input.';
  const safeFallbackPath =
    typeof fallbackPath === 'string' ? fallbackPath : 'trace';
  try {
    if (error && typeof error === 'object') {
      const record = error as {
        code?: unknown;
        message?: unknown;
        path?: unknown;
      };
      const isCortex = error instanceof CortexError;
      const isErr = isCortex || error instanceof Error;
      const codeDesc = isCortex
        ? Object.getOwnPropertyDescriptor(record, 'code')
        : undefined;
      const code = codeDesc
        ? readDescriptorValue(record, codeDesc, safeFallbackPath)
        : undefined;
      const message = isErr ? record.message : undefined;
      const pathDesc = isCortex
        ? Object.getOwnPropertyDescriptor(record, 'path')
        : undefined;
      const path = pathDesc
        ? readDescriptorValue(record, pathDesc, safeFallbackPath)
        : undefined;
      if (
        isCortex &&
        typeof code === 'string' &&
        ALLOWED_CORTEX_CODES.has(code) &&
        typeof message === 'string'
      ) {
        return {
          code: code as CortexCode,
          message,
          path: typeof path === 'string' ? path : safeFallbackPath,
        };
      }
      if (isErr && typeof message === 'string') {
        return {
          code: 'CORTEX_TRACE_INVALID',
          message,
          path: safeFallbackPath,
        };
      }
    }
  } catch {
    // Fall through to safe default.
  }
  return {
    code: 'CORTEX_TRACE_INVALID',
    message: safeFallbackMessage,
    path: safeFallbackPath,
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
  if (typeof path !== 'string') {
    throw invalid('Snapshot path must be a string.', 'trace');
  }
  if (
    typeof maxNodes !== 'number' ||
    !Number.isSafeInteger(maxNodes) ||
    maxNodes < 1
  ) {
    throw invalid(
      'Snapshot node budget must be a positive safe integer.',
      path
    );
  }
  if (cache === null || typeof cache !== 'object') {
    throw invalid('Snapshot cache is invalid.', path);
  }
  let memoDesc: PropertyDescriptor | undefined;
  try {
    memoDesc = Object.getOwnPropertyDescriptor(cache, 'memo');
  } catch {
    throw invalid('Snapshot cache could not be inspected.', path);
  }
  const memo = memoDesc
    ? readDescriptorValue(cache, memoDesc, path + '.memo')
    : undefined;
  if (!(memo instanceof WeakMap)) {
    throw invalid('Snapshot cache memo must be a WeakMap.', path);
  }
  return snapshotValue(value, path, new Set<object>(), 0, {
    visited: 0,
    reserved: 0,
    maxNodes,
    memo,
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
  const cached = reflectApply(weakMapGet, state.memo, [object]);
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
    reflectApply(weakMapSet, state.memo, [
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
  if (hasExoticBuiltinBrand(record)) {
    throw invalid('Only plain objects are accepted.', path);
  }
  for (const key of keys) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
  }
  // Reserve one slot per key cumulatively, before reading any property
  // descriptor, so nested wide objects share one budget.
  state.reserved += keys.length;
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    const stringKey = key as string;
    const valuePath = path + '.' + stringKey;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, stringKey);
    } catch {
      throw invalid('Property descriptor could not be read.', valuePath);
    }
    if (!isOwnEnumerable(descriptor)) {
      throw invalid(
        'Non-enumerable object properties are not accepted.',
        valuePath
      );
    }
    defineSnapshotProperty(descriptors, descriptors.length, [
      stringKey,
      descriptor!,
    ]);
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

function hasExoticBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (reflectApply(objectToString, value, []) !== '[object Object]') {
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
  if (MAP_SIZE) {
    try {
      reflectApply(MAP_SIZE, value, []);
      return true;
    } catch {
      /* not Map */
    }
  }
  if (SET_SIZE) {
    try {
      reflectApply(SET_SIZE, value, []);
      return true;
    } catch {
      /* not Set */
    }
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
  if (DATA_VIEW_BUFFER) {
    try {
      reflectApply(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not TypedArray */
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
    BOOLEAN_VALUE_OF,
    NUMBER_VALUE_OF,
    STRING_VALUE_OF,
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

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (Object.getPrototypeOf(proto) !== null) return false;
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
interface CloneState {
  visited: number;
  maxNodes: number;
}

function cloneSnapshotValue(
  value: unknown,
  path: string,
  seen: Set<object>,
  depth: number,
  state: CloneState
): unknown {
  state.visited += 1;
  if (state.visited > state.maxNodes) {
    throw invalid('Snapshot clone exceeds maximum node budget.', path);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const object = value as object;
  if (seen.has(object)) {
    throw invalid('Circular structures cannot be cloned.', path);
  }
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw invalid('Snapshot clone nesting exceeds maximum depth.', path);
  }
  seen.add(object);
  try {
    let isArray: boolean;
    try {
      isArray = Array.isArray(object);
    } catch {
      throw invalid('Snapshot object could not be inspected.', path);
    }
    if (isArray) {
      let lengthDesc: PropertyDescriptor | undefined;
      try {
        lengthDesc = Object.getOwnPropertyDescriptor(object, 'length');
      } catch {
        throw invalid('Snapshot array could not be inspected.', path);
      }
      const length = lengthDesc
        ? readDescriptorValue(object, lengthDesc, path + '.length')
        : undefined;
      if (
        typeof length !== 'number' ||
        !Number.isSafeInteger(length) ||
        length < 0 ||
        length > 0xffffffff
      ) {
        throw invalid('Snapshot array length is invalid.', path);
      }
      if (length > state.maxNodes - state.visited) {
        throw invalid('Snapshot clone exceeds maximum node budget.', path);
      }
      let keys: (string | symbol)[];
      try {
        keys = Reflect.ownKeys(object);
      } catch {
        throw invalid('Snapshot array could not be inspected.', path);
      }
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
          descriptor = Object.getOwnPropertyDescriptor(object, key);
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
      for (let i = 0; i < length; i += 1) {
        const elementPath = path + '[' + i + ']';
        const val = readDescriptorValue(
          object,
          descriptors.get(i)!,
          elementPath
        );
        defineSnapshotProperty(
          out,
          i,
          cloneSnapshotValue(val, elementPath, seen, depth + 1, state)
        );
      }
      return out;
    }
    let proto: unknown;
    try {
      proto = Object.getPrototypeOf(object);
    } catch {
      throw invalid('Snapshot object could not be inspected.', path);
    }
    if (
      proto !== Object.prototype &&
      proto !== null &&
      !(typeof proto === 'object' && isCrossRealmObjectPrototype(proto))
    ) {
      throw invalid('Only plain objects can be cloned.', path);
    }
    let keys: (string | symbol)[];
    try {
      keys = Reflect.ownKeys(object);
    } catch {
      throw invalid('Snapshot object could not be inspected.', path);
    }
    if (keys.length > state.maxNodes - state.visited) {
      throw invalid('Snapshot clone exceeds maximum node budget.', path);
    }
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key === 'symbol') {
        throw invalid('Symbol keys are not JSON keys.', path);
      }
      const valuePath = path + '.' + key;
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(object, key);
      } catch {
        throw invalid('Property descriptor could not be read.', valuePath);
      }
      if (!isOwnEnumerable(descriptor)) {
        throw invalid(
          'Non-enumerable object properties are not accepted.',
          valuePath
        );
      }
      const val = readDescriptorValue(object, descriptor!, valuePath);
      defineSnapshotProperty(
        out,
        key,
        cloneSnapshotValue(val, valuePath, seen, depth + 1, state)
      );
    }
    return out;
  } finally {
    seen.delete(object);
  }
}

export function cloneSnapshotJson<T>(value: T): T {
  return cloneSnapshotValue(value, 'snapshot', new Set<object>(), 0, {
    visited: 0,
    maxNodes: MAX_DOSSIER_SNAPSHOT_NODES,
  }) as T;
}
