import { CORTEX_CODES, CortexError, type CortexCode } from './errors.js';

export const MAX_SNAPSHOT_DEPTH = 64;
export const MAX_TRACE_SNAPSHOT_NODES = 100_000;
export const MAX_DOSSIER_SNAPSHOT_NODES = 200_000;

const ALLOWED_CORTEX_CODES = new Set<string>(CORTEX_CODES);
const hasOwnProperty = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const reflectApply = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_GET = WeakMap.prototype.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_MAP_SET = WeakMap.prototype.set;
const WEAK_SET_ADD = WeakSet.prototype.add;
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
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

/**
 * Cache of non-Proxy objects already proven to carry no immutable exotic
 * internal slots (WeakRef, FinalizationRegistry, Web APIs, etc.).
 * Symbol.toStringTag and Object.prototype.toString remain uncached because
 * tags can be mutated dynamically.
 */
const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

interface NodeUtilTypes {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isDataView?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
}

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

const NON_UTIL_ZERO_ARG_PROBES: ReadonlyArray<() => unknown> = [
  WEAK_REF_DEREF,
  URL_HREF,
  URL_SEARCH_PARAMS_TO_STRING,
  ABORT_SIGNAL_ABORTED,
  ABORT_CONTROLLER_SIGNAL,
  BLOB_SIZE,
  TEXT_ENCODER_ENCODING,
  TEXT_DECODER_ENCODING,
  DOM_EXCEPTION_NAME,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const FALLBACK_BOXED_PROBES: ReadonlyArray<() => unknown> = [
  BOOLEAN_VALUE_OF,
  NUMBER_VALUE_OF,
  STRING_VALUE_OF,
  SYMBOL_VALUE_OF,
  ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
];

function markSlotCleared(obj: object): void {
  try {
    if (NODE_UTIL_TYPES?.isProxy?.(obj)) return;
    reflectApply(WEAK_SET_ADD, SLOT_CLEARED_OBJECTS, [obj]);
  } catch {
    // Ignore if caching fails.
  }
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
  if (isArray || hasExoticBuiltinBrand(cache, true)) {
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
  if (hasExoticBuiltinBrand(record, false)) {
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
  markSlotCleared(out);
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

function hasFallbackCoreSlots(value: object): boolean {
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
  for (const fn of FALLBACK_BOXED_PROBES) {
    try {
      reflectApply(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function hasNonUtilExoticSlots(value: object): boolean {
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      reflectApply(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of NON_UTIL_ZERO_ARG_PROBES) {
    try {
      reflectApply(fn, value, []);
      return true;
    } catch {
      /* not this exotic built-in */
    }
  }
  return false;
}

function checkThrowingExoticSlots(
  value: object,
  includeCoreFallback: boolean
): boolean {
  let savedLimit: unknown;
  let canRestoreLimit = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (desc && desc.writable && hasOwnSnapshotField(desc, 'value')) {
      savedLimit = desc.value;
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
      canRestoreLimit = true;
    }
  } catch {
    canRestoreLimit = false;
  }
  try {
    if (includeCoreFallback && hasFallbackCoreSlots(value)) {
      return true;
    }
    return hasNonUtilExoticSlots(value);
  } finally {
    if (canRestoreLimit) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = savedLimit;
      } catch {
        // Ignore if Error.stackTraceLimit is no longer writable.
      }
    }
  }
}

function hasExoticBuiltinBrand(value: object, checkOwnTag: boolean): boolean {
  try {
    if (checkOwnTag && hasOwnSnapshotField(value, Symbol.toStringTag)) {
      return true;
    }
    if (reflectApply(objectToString, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    if (reflectApply(WEAK_SET_HAS, SLOT_CLEARED_OBJECTS, [value])) {
      return false;
    }
  } catch {
    return true;
  }
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isDataView?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    if (checkThrowingExoticSlots(value, false)) {
      return true;
    }
  } else if (checkThrowingExoticSlots(value, true)) {
    return true;
  }
  markSlotCleared(value);
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (Object.getPrototypeOf(proto) !== null) return false;
    if (hasOwnSnapshotField(proto, Symbol.toStringTag)) return false;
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

interface CloneState {
  visited: number;
  maxNodes: number;
}

/**
 * Portable deep copy for already-snapshotted, acyclic, bounded-depth JSON data.
 * Avoids requiring the host global structuredClone in browser/RN/minimal runtimes
 * while returning fresh plain objects/arrays detached from the input.
 */
export function cloneSnapshotJson<T>(value: T): T {
  return cloneSnapshotJsonInternal(value, new Set<object>(), 0, {
    visited: 0,
    maxNodes: MAX_DOSSIER_SNAPSHOT_NODES,
  }) as T;
}

function cloneSnapshotJsonInternal(
  value: unknown,
  seen: Set<object>,
  depth: number,
  state: CloneState
): unknown {
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw invalid('Input nesting exceeds maximum depth.', 'snapshot');
  }
  state.visited += 1;
  if (state.visited > state.maxNodes) {
    throw invalid('Input exceeds maximum snapshot node budget.', 'snapshot');
  }
  if (value === null || typeof value !== 'object') {
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) || Object.is(value, -0))
    ) {
      throw invalid('Non-canonical numbers are not JSON values.', 'snapshot');
    }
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
    let len: unknown;
    try {
      len = arr.length;
    } catch {
      throw invalid('Array length is invalid.', 'snapshot');
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > 0xffffffff
    ) {
      throw invalid('Array length is invalid.', 'snapshot');
    }
    const remaining = state.maxNodes - state.visited;
    if (len > remaining) {
      throw invalid('Input exceeds maximum snapshot node budget.', 'snapshot');
    }
    let ownKeys: (string | symbol)[];
    try {
      ownKeys = Reflect.ownKeys(arr);
    } catch {
      throw invalid('Array could not be inspected.', 'snapshot');
    }
    if (ownKeys.length - 1 > remaining) {
      throw invalid('Input exceeds maximum snapshot node budget.', 'snapshot');
    }
    let indexCount = 0;
    for (const key of ownKeys) {
      if (typeof key === 'symbol') {
        throw invalid('Symbol keys are not JSON keys.', 'snapshot');
      }
      if (key === 'length') continue;
      const index = Number(key);
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= len ||
        String(index) !== key
      ) {
        throw invalid(
          'Arrays must not carry extra own properties.',
          'snapshot'
        );
      }
      indexCount += 1;
    }
    if (indexCount !== len) {
      throw invalid('Sparse arrays are not accepted.', 'snapshot');
    }
    seen.add(arr);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let hasEl = false;
        let el: unknown;
        try {
          hasEl = hasOwnSnapshotField(arr, i);
          el = hasEl ? arr[i] : undefined;
        } catch {
          throw invalid('Array element could not be read.', 'snapshot');
        }
        if (!hasEl) {
          throw invalid('Sparse arrays are not accepted.', 'snapshot');
        }
        defineSnapshotProperty(
          out,
          i,
          cloneSnapshotJsonInternal(el, seen, depth + 1, state)
        );
      }
      try {
        if (!Object.is(arr.length, len)) {
          throw invalid('Array length changed during clone.', 'snapshot');
        }
      } catch (error) {
        if (error instanceof CortexError) throw error;
        throw invalid('Array length is invalid.', 'snapshot');
      }
      return out;
    } finally {
      seen.delete(arr);
    }
  }
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    throw invalid('Snapshot value could not be inspected.', 'snapshot');
  }
  if (
    proto !== Object.prototype &&
    proto !== null &&
    !(typeof proto === 'object' && isCrossRealmObjectPrototype(proto))
  ) {
    throw invalid('Only plain objects are accepted.', 'snapshot');
  }
  if (hasExoticBuiltinBrand(value, true)) {
    throw invalid('Only plain objects are accepted.', 'snapshot');
  }
  let ownKeys: (string | symbol)[];
  let enumKeys: string[];
  try {
    ownKeys = Reflect.ownKeys(value);
    for (const key of ownKeys) {
      if (typeof key === 'symbol') {
        throw invalid('Symbol keys are not JSON keys.', 'snapshot');
      }
    }
    enumKeys = Object.keys(value);
  } catch (error) {
    if (error instanceof CortexError) throw error;
    throw invalid('Snapshot value could not be inspected.', 'snapshot');
  }
  if (enumKeys.length > state.maxNodes - state.visited) {
    throw invalid('Input exceeds maximum snapshot node budget.', 'snapshot');
  }
  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    markSlotCleared(out);
    const record = value as Record<string, unknown>;
    for (const key of enumKeys) {
      let field: unknown;
      try {
        field = record[key];
      } catch {
        throw invalid(
          'Property getter threw while cloning snapshot.',
          'snapshot'
        );
      }
      defineSnapshotProperty(
        out,
        key,
        cloneSnapshotJsonInternal(field, seen, depth + 1, state)
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}
