import { sha256Hex } from '../../utils/sha256.js';
import { getTextEncoder } from '../../utils/utf8.js';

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

const MAX_CANONICAL_DEPTH = 128;
const MAX_CANONICAL_NODES = 500_000;

type NodeUtilTypesFast = {
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isNativeError?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES_FAST: NodeUtilTypesFast | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesFast | undefined;
          binding?: (id: string) => NodeUtilTypesFast | undefined;
        };
      }
    ).process;
    const builtin = proc?.getBuiltinModule?.('node:util/types');
    if (builtin && typeof builtin.isMap === 'function') return builtin;
  } catch {
    // Non-Node runtime host
  }
  return undefined;
})();

interface CanonicalState {
  visited: number;
  slotSafe: WeakSet<object>;
}

function hasIntrinsicSlotBrand(value: object): boolean {
  if (NODE_UTIL_TYPES_FAST) {
    if (
      NODE_UTIL_TYPES_FAST.isDate?.(value) ||
      NODE_UTIL_TYPES_FAST.isRegExp?.(value) ||
      NODE_UTIL_TYPES_FAST.isMap?.(value) ||
      NODE_UTIL_TYPES_FAST.isSet?.(value) ||
      NODE_UTIL_TYPES_FAST.isWeakMap?.(value) ||
      NODE_UTIL_TYPES_FAST.isWeakSet?.(value) ||
      NODE_UTIL_TYPES_FAST.isPromise?.(value) ||
      NODE_UTIL_TYPES_FAST.isAnyArrayBuffer?.(value) ||
      NODE_UTIL_TYPES_FAST.isArrayBufferView?.(value) ||
      NODE_UTIL_TYPES_FAST.isNativeError?.(value) ||
      NODE_UTIL_TYPES_FAST.isBoxedPrimitive?.(value) ||
      NODE_UTIL_TYPES_FAST.isArgumentsObject?.(value) ||
      NODE_UTIL_TYPES_FAST.isModuleNamespaceObject?.(value)
    ) {
      return true;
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
    return false;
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

function isPlainCanonicalObject(
  value: object,
  slotSafe: WeakSet<object>
): boolean {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (ERROR_IS_ERROR) {
      if (ERROR_IS_ERROR(value)) return false;
    }
    if (value instanceof Error) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (slotSafe.has(value)) return true;
    if (hasIntrinsicSlotBrand(value)) return false;
    slotSafe.add(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Research JSON canonical form.
 * Object keys sort by UTF-16 code units. Arrays keep their order.
 * Solidus is not escaped. U+2028 and U+2029 follow JSON.stringify.
 */
export function canonicalize(value: unknown): string {
  return canonicalizeValue(value, new Set(), 0, {
    visited: 0,
    slotSafe: new WeakSet<object>(),
  });
}

function canonicalizeValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  state: CanonicalState
): string {
  state.visited += 1;
  if (state.visited > MAX_CANONICAL_NODES) {
    throw new TypeError(
      'Input exceeds maximum node budget in KAR canonicalize.'
    );
  }
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new TypeError(
      'Input exceeds maximum nesting depth in KAR canonicalize.'
    );
  }
  if (value && typeof value === 'object') {
    let isArr: boolean;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new TypeError('Unsupported non-JSON object in KAR canonicalize.');
    }
    if (isArr) {
      if (seen.has(value)) {
        throw new TypeError('Circular structure in KAR canonicalize.');
      }
      const arr = value as unknown[];
      const len = arr.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new TypeError('Invalid array length in KAR canonicalize.');
      }
      if (len > MAX_CANONICAL_NODES - state.visited) {
        throw new TypeError(
          'Input exceeds maximum node budget in KAR canonicalize.'
        );
      }
      seen.add(value);
      try {
        const items: string[] = [];
        for (let i = 0; i < len; i += 1) {
          const element = REFLECT_APPLY(HAS_OWN, arr, [i]) ? arr[i] : null;
          if (arr.length !== len) {
            throw new TypeError(
              'Array length mutated during KAR canonicalize.'
            );
          }
          items.push(canonicalizeValue(element, seen, depth + 1, state));
        }
        return `[${items.join(',')}]`;
      } finally {
        seen.delete(value);
      }
    }
    if (!isPlainCanonicalObject(value, state.slotSafe)) {
      throw new TypeError('Unsupported non-JSON object in KAR canonicalize.');
    }
    if (seen.has(value)) {
      throw new TypeError('Circular structure in KAR canonicalize.');
    }
    seen.add(value);
    try {
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      if (keys.length > MAX_CANONICAL_NODES - state.visited) {
        throw new TypeError(
          'Input exceeds maximum node budget in KAR canonicalize.'
        );
      }
      return `{${keys
        .map(
          (key) =>
            `${JSON.stringify(key)}:${canonicalizeValue(record[key], seen, depth + 1, state)}`
        )
        .join(',')}}`;
    } finally {
      seen.delete(value);
    }
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    throw new TypeError(
      `Unsupported non-JSON value (${typeof value}) in KAR canonicalize.`
    );
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('Unsupported non-finite number in KAR canonicalize.');
  }
  return JSON.stringify(value ?? null);
}

/** Frozen research digest. Not a V5 domain encoding. */
export function digest(value: unknown): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(canonicalize(value)))}`;
}
