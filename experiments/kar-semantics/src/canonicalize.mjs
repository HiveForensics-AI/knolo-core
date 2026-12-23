import { createHash } from 'node:crypto';

const MAX_DEPTH = 128;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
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
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
}

function canonicalizeInner(value, seen, depth) {
  if (depth > MAX_DEPTH) {
    throw new RangeError(`canonicalize nesting depth exceeded ${MAX_DEPTH}.`);
  }
  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return JSON.stringify(value);
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('canonicalize rejects non-finite numbers.');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind !== 'object') {
    throw new TypeError(`canonicalize rejects unsupported type: ${kind}.`);
  }
  if (seen.has(value)) {
    throw new TypeError('canonicalize rejects circular references.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
          throw new TypeError('canonicalize rejects sparse arrays.');
        }
        out[i] = canonicalizeInner(value[i], seen, depth + 1);
      }
      if (value.length !== len) {
        throw new TypeError('canonicalize detected array mutation.');
      }
      return `[${out.join(',')}]`;
    }
    if (!isPlainObject(value)) {
      throw new TypeError(
        'canonicalize rejects non-plain or exotic built-in objects.'
      );
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalizeInner(value[key], seen, depth + 1)}`).join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

function canonicalize(value) {
  return canonicalizeInner(value, new Set(), 0);
}

/** Research-only digest. This does not modify V5 state roots. */
export function semanticArtifactRoot(artifact) {
  const canonical = canonicalize(artifact);
  const root = `sha256-${createHash('sha256').update(canonical).digest('hex')}`;
  return { root, canonical };
}

export function sha256Text(text) {
  if (typeof text !== 'string') {
    throw new TypeError('sha256Text requires a string.');
  }
  return `sha256-${createHash('sha256').update(text).digest('hex')}`;
}
