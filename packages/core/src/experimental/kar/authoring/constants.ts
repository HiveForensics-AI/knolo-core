/**
 * Frozen CEG authoring contract `ceg-source-1`.
 * This is not a KAR semantics version. KAR remains `kar-1-research-1`.
 */

export const CEG_SOURCE_VERSION = 'ceg-source-1' as const;
export const CEG_BUILD_FORMAT = 'ceg-build-1' as const;
export const CEG_IMPORT_MAP_FORMAT = 'ceg-import-map-1' as const;
export const KAR_DISTRIBUTION_FORMAT = 'kar-distribution-1' as const;
export const CEG_COMPILER_ID = 'knolo-ceg-compiler' as const;
export const CEG_COMPILER_PRODUCER = 'knolo-ceg-compiler/source-v1' as const;

/** Domain strings inside compiler identity digests. */
export const CEG_NODE_DOMAIN = 'ceg-node-v1' as const;
export const CEG_RELATION_DOMAIN = 'ceg-relation-v1' as const;
export const CEG_BINDING_DOMAIN = 'ceg-binding-v1' as const;

export type CegLimits = {
  maxSourceBytes: number;
  maxConcepts: number;
  maxRelations: number;
  maxBindings: number;
  maxRequirementsPerBinding: number;
  maxIdentifierLength: number;
  maxRelationNameLength: number;
  maxLabelLength: number;
  maxDepth: number;
  maxLines: number;
};

export const CEG_LIMITS: Readonly<CegLimits> = Object.freeze({
  maxSourceBytes: 32 * 1024 * 1024,
  maxConcepts: 200_000,
  maxRelations: 400_000,
  maxBindings: 400_000,
  maxRequirementsPerBinding: 64,
  maxIdentifierLength: 512,
  maxRelationNameLength: 256,
  maxLabelLength: 2_000,
  maxDepth: 32,
  maxLines: 2_000_000,
});

function isBuiltInNonRecord(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean
  );
}

export function resolveLimits(override?: Partial<CegLimits>): CegLimits {
  if (override === undefined) return { ...CEG_LIMITS };
  if (override === null || typeof override !== 'object') {
    throw new Error('CEG limits override must be an object.');
  }
  const record = override as Record<string, unknown>;
  let ownKeys: Array<string | symbol>;
  try {
    if (
      Array.isArray(record) ||
      isBuiltInNonRecord(record) ||
      hasExtraExoticBrand(record) ||
      !hasAllowedOverridePrototype(record)
    ) {
      throw new Error('CEG limits override must be an object.');
    }
    ownKeys = Reflect.ownKeys(record);
  } catch {
    throw new Error('CEG limits override must be an object.');
  }
  const resolved: CegLimits = { ...CEG_LIMITS };
  for (const key of ownKeys) {
    if (typeof key === 'symbol') {
      throw new Error('CEG limits override must not contain symbol keys.');
    }
    if (!Object.prototype.hasOwnProperty.call(CEG_LIMITS, key)) {
      throw new Error(`Unknown CEG limit "${key}".`);
    }
    let value: unknown;
    try {
      value = record[key];
    } catch {
      throw new Error(`CEG limit ${key} could not be read.`);
    }
    if (value === undefined) continue;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      Object.is(value, -0) ||
      value < 1
    ) {
      throw new Error(`CEG limit ${key} must be a positive safe integer.`);
    }
    resolved[key as keyof CegLimits] = value;
  }
  return resolved;
}

const LIMITS_HAS_OWN = Object.prototype.hasOwnProperty;
const LIMITS_OBJ_TO_STRING = Object.prototype.toString;
const LIMITS_REFLECT_APPLY = Reflect.apply;
const LIMITS_NOOP = (): void => {};
const LIMITS_PROBE: object = {};
const LIMITS_DATE_GET_TIME = Date.prototype.getTime;
const LIMITS_MAP_HAS = Map.prototype.has;
const LIMITS_SET_HAS = Set.prototype.has;
const LIMITS_WEAK_MAP_HAS = WeakMap.prototype.has;
const LIMITS_WEAK_SET_HAS = WeakSet.prototype.has;
const LIMITS_PROMISE_THEN = Promise.prototype.then;
const LIMITS_STRING_VALUE_OF = String.prototype.valueOf;
const LIMITS_NUMBER_VALUE_OF = Number.prototype.valueOf;
const LIMITS_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const LIMITS_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const LIMITS_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const LIMITS_REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const LIMITS_ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const LIMITS_SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const LIMITS_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const LIMITS_DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const LIMITS_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const LIMITS_FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const LIMITS_ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

function hasExtraExoticBrand(value: object): boolean {
  if (LIMITS_ERROR_IS_ERROR) {
    try {
      if (LIMITS_ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (LIMITS_REFLECT_APPLY(LIMITS_HAS_OWN, value, [Symbol.toStringTag])) {
      return true;
    }
    if (LIMITS_REFLECT_APPLY(LIMITS_OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { LIMITS_REFLECT_APPLY(LIMITS_DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { LIMITS_REFLECT_APPLY(LIMITS_MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { LIMITS_REFLECT_APPLY(LIMITS_SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { LIMITS_REFLECT_APPLY(LIMITS_WEAK_MAP_HAS, value, [LIMITS_PROBE]); return true; } catch { /* not WeakMap */ }
  try { LIMITS_REFLECT_APPLY(LIMITS_WEAK_SET_HAS, value, [LIMITS_PROBE]); return true; } catch { /* not WeakSet */ }
  try { LIMITS_REFLECT_APPLY(LIMITS_PROMISE_THEN, value, [LIMITS_NOOP, LIMITS_NOOP]); return true; } catch { /* not Promise */ }
  if (LIMITS_REGEXP_SOURCE) {
    try { LIMITS_REFLECT_APPLY(LIMITS_REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (LIMITS_ARRAY_BUFFER_BYTE_LENGTH) {
    try { LIMITS_REFLECT_APPLY(LIMITS_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (LIMITS_SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { LIMITS_REFLECT_APPLY(LIMITS_SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (LIMITS_TYPED_ARRAY_TAG) {
    try {
      if (LIMITS_REFLECT_APPLY(LIMITS_TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (LIMITS_DATA_VIEW_BUFFER) {
    try { LIMITS_REFLECT_APPLY(LIMITS_DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (LIMITS_WEAK_REF_DEREF) {
    try { LIMITS_REFLECT_APPLY(LIMITS_WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (LIMITS_FINALIZATION_UNREGISTER) {
    try { LIMITS_REFLECT_APPLY(LIMITS_FINALIZATION_UNREGISTER, value, [LIMITS_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    LIMITS_STRING_VALUE_OF,
    LIMITS_NUMBER_VALUE_OF,
    LIMITS_BOOLEAN_VALUE_OF,
    LIMITS_SYMBOL_VALUE_OF,
    ...(LIMITS_BIGINT_VALUE_OF ? [LIMITS_BIGINT_VALUE_OF] : []),
  ]) {
    try { LIMITS_REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function hasAllowedOverridePrototype(record: object): boolean {
  let proto = Object.getPrototypeOf(record);
  let depth = 0;
  while (proto !== null && proto !== Object.prototype) {
    depth += 1;
    if (depth > 8) return false;
    if (LIMITS_REFLECT_APPLY(LIMITS_HAS_OWN, proto, [Symbol.toStringTag])) {
      return false;
    }
    if (isBuiltInNonRecord(proto) || hasExtraExoticBrand(proto)) {
      return false;
    }
    const parent = Object.getPrototypeOf(proto);
    if (LIMITS_REFLECT_APPLY(LIMITS_HAS_OWN, proto, ['constructor'])) {
      if (
        parent !== null ||
        !LIMITS_REFLECT_APPLY(LIMITS_HAS_OWN, proto, ['hasOwnProperty']) ||
        !LIMITS_REFLECT_APPLY(LIMITS_HAS_OWN, proto, ['toString'])
      ) {
        return false;
      }
    }
    proto = parent;
  }
  return true;
}
