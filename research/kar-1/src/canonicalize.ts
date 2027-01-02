import { createHash } from 'node:crypto';
import { types } from 'node:util';

const MAX_CANONICAL_DEPTH = 128;
const MAX_CANONICAL_ARRAY_LEN = 1_000_000;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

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
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const WEAK_PROBE: object = {};

function compareCodeUnit(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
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
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      /* not URL */
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {
      /* not URLSearchParams */
    }
  }
  return false;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function canonicalizeInner(
  value: unknown,
  seen: Set<object>,
  depth: number
): string {
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new Error(
      `KAR canonicalize nesting depth exceeded ${MAX_CANONICAL_DEPTH}.`
    );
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
    let isArr: boolean;
    try {
      isArr = ARRAY_IS_ARRAY(obj);
    } catch {
      throw new Error(
        'KAR canonicalize rejects revoked or hostile proxy objects.'
      );
    }
    if (isArr) {
      const arr = obj as unknown[];
      let len: unknown;
      try {
        len = arr.length;
      } catch {
        throw new Error(
          'KAR canonicalize rejects arrays with unreadable length.'
        );
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new Error('KAR canonicalize rejects invalid array length.');
      }
      if (len > 0) {
        let hasZero: boolean;
        try {
          hasZero = REFLECT_APPLY(HAS_OWN, arr, [0]);
        } catch {
          throw new Error(
            'KAR canonicalize rejects arrays with throwing traps.'
          );
        }
        if (!hasZero) {
          throw new Error('KAR canonicalize rejects sparse arrays.');
        }
      }
      if (len > MAX_CANONICAL_ARRAY_LEN) {
        throw new Error(
          `KAR canonicalize array length exceeded ${MAX_CANONICAL_ARRAY_LEN}.`
        );
      }
      const parts: string[] = [];
      for (let i = 0; i < len; i += 1) {
        let hasIndex: boolean;
        try {
          hasIndex = REFLECT_APPLY(HAS_OWN, arr, [i]);
        } catch {
          throw new Error(
            'KAR canonicalize rejects arrays with throwing traps.'
          );
        }
        if (!hasIndex) {
          throw new Error('KAR canonicalize rejects sparse arrays.');
        }
        let elem: unknown;
        try {
          elem = arr[i];
        } catch {
          throw new Error(
            'KAR canonicalize rejects arrays with throwing getters.'
          );
        }
        parts.push(canonicalizeInner(elem, seen, depth + 1));
      }
      let endLen: unknown;
      try {
        endLen = arr.length;
      } catch {
        throw new Error(
          'KAR canonicalize rejects arrays with unreadable length.'
        );
      }
      if (!Object.is(endLen, len)) {
        throw new Error('KAR canonicalize detected array length mutation.');
      }
      return `[${parts.join(',')}]`;
    }
    if (!isPlainObject(obj)) {
      throw new Error(
        'KAR canonicalize rejects non-plain or exotic built-in objects.'
      );
    }
    let keys: string[];
    try {
      keys = OBJ_KEYS(obj).sort(compareCodeUnit);
    } catch {
      throw new Error(
        'KAR canonicalize rejects objects with throwing key enumeration.'
      );
    }
    const entries: string[] = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let hasKey: boolean;
      try {
        hasKey = REFLECT_APPLY(HAS_OWN, obj, [key]);
      } catch {
        throw new Error(
          'KAR canonicalize rejects objects with throwing traps.'
        );
      }
      if (!hasKey) {
        throw new Error('KAR canonicalize detected key mutation during read.');
      }
      let propVal: unknown;
      try {
        propVal = obj[key];
      } catch {
        throw new Error(
          'KAR canonicalize rejects objects with throwing property getters.'
        );
      }
      entries.push(
        `${JSON.stringify(key)}:${canonicalizeInner(propVal, seen, depth + 1)}`
      );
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
