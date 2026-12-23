import { createHash } from 'node:crypto';

const MAX_CANONICAL_DEPTH = 128;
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
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  try {
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function canonicalizeInner(value: unknown, seen: Set<object>, depth: number): string {
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new Error(`KAR canonicalize nesting depth exceeded ${MAX_CANONICAL_DEPTH}.`);
  }
  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') {
    return JSON.stringify(value);
  }
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('KAR canonicalize rejects non-finite numbers.');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind !== 'object') {
    throw new Error(`KAR canonicalize rejects unsupported type: ${kind}.`);
  }
  const obj = value as object;
  if (seen.has(obj)) {
    throw new Error('KAR canonicalize rejects circular references.');
  }
  seen.add(obj);
  try {
    if (ARRAY_IS_ARRAY(obj)) {
      const len = obj.length;
      const parts = new Array<string>(len);
      for (let i = 0; i < len; i += 1) {
        if (!REFLECT_APPLY(HAS_OWN, obj, [i])) {
          throw new Error('KAR canonicalize rejects sparse arrays.');
        }
        parts[i] = canonicalizeInner(obj[i], seen, depth + 1);
      }
      if (obj.length !== len) {
        throw new Error('KAR canonicalize detected array length mutation.');
      }
      return `[${parts.join(',')}]`;
    }
    if (!isPlainObject(obj)) {
      throw new Error('KAR canonicalize rejects non-plain or exotic built-in objects.');
    }
    const keys = Object.keys(obj).sort();
    const entries = new Array<string>(keys.length);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      entries[i] = `${JSON.stringify(key)}:${canonicalizeInner(obj[key], seen, depth + 1)}`;
    }
    return `{${entries.join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

/** Research JSON digest. Not a V5 domain encoding. */
export function canonicalize(value: unknown): string {
  return canonicalizeInner(value, new Set<object>(), 0);
}

export function digest(value: unknown): string {
  return `sha256-${createHash('sha256').update(canonicalize(value)).digest('hex')}`;
}
