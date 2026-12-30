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

const NOOP = (): void => {};
const PROBE_TARGET: object = {};
const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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

const NODE_UTIL_TYPES = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => {
            types?: {
              isNativeError?: (v: unknown) => boolean;
              isGeneratorObject?: (v: unknown) => boolean;
              isMapIterator?: (v: unknown) => boolean;
              isSetIterator?: (v: unknown) => boolean;
              isModuleNamespaceObject?: (v: unknown) => boolean;
              isExternal?: (v: unknown) => boolean;
              isArgumentsObject?: (v: unknown) => boolean;
            };
          };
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function isBuiltInNonRecord(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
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
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    REFLECT_APPLY(DATE_VALUE_OF, value, []);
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
    REFLECT_APPLY(WEAK_MAP_HAS, value, [PROBE_TARGET]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [PROBE_TARGET]);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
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
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(DATA_VIEW_BYTE_LENGTH, value, []);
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
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [PROBE_TARGET]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    URL_HREF,
    URL_SEARCH_PARAMS_TO_STRING,
    ABORT_SIGNAL_ABORTED,
    ABORT_CONTROLLER_SIGNAL,
    BLOB_SIZE,
    TEXT_ENCODER_ENCODING,
    TEXT_DECODER_ENCODING,
    DOM_EXCEPTION_NAME,
    BOOLEAN_VALUE_OF,
    NUMBER_VALUE_OF,
    STRING_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not exotic built-in */
    }
  }
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (Object.getPrototypeOf(proto) !== null) return false;
    if (hasOwn(proto, Symbol.toStringTag)) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (
      !ctorDesc ||
      !hasOwn(ctorDesc, 'value') ||
      typeof ctorDesc.value !== 'function'
    ) {
      return false;
    }
    const ctor = ctorDesc.value;
    const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (
      !ctorProtoDesc ||
      !hasOwn(ctorProtoDesc, 'value') ||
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
        hasOwn(toStringDesc, 'value') &&
        typeof toStringDesc.value === 'function'
      ) &&
      Boolean(
        hasOwnDesc &&
        hasOwn(hasOwnDesc, 'value') &&
        typeof hasOwnDesc.value === 'function'
      )
    );
  } catch {
    return false;
  }
}

function hasAllowedOverridePrototype(record: object): boolean {
  let proto = Object.getPrototypeOf(record);
  let depth = 0;
  while (proto !== null && proto !== Object.prototype) {
    depth += 1;
    if (depth > 8) return false;
    if (
      Array.isArray(proto) ||
      hasOwn(proto, Symbol.toStringTag) ||
      isBuiltInNonRecord(proto)
    ) {
      return false;
    }
    if (hasOwn(proto, 'constructor')) {
      if (!isCrossRealmObjectPrototype(proto)) {
        return false;
      }
      return true;
    }
    proto = Object.getPrototypeOf(proto);
  }
  return true;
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
    if (!hasOwn(CEG_LIMITS, key)) {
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
