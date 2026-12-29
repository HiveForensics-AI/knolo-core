import { types as nodeUtilTypes } from 'node:util';
import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)!.get!;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const MAX_KEY_DEPTH = 32;
const MAX_KEY_NODES = 4096;

function hasBuiltinBrand(value: object): boolean {
  try {
    if (value instanceof Error || nodeUtilTypes.isNativeError(value)) {
      return true;
    }
    if (nodeUtilTypes.isPromise(value)) return true;
    if (nodeUtilTypes.isProxy(value)) return true;
    if (nodeUtilTypes.isArgumentsObject(value)) return true;
    if (nodeUtilTypes.isModuleNamespaceObject(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_SOURCE_GET.call(value);
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, FINALIZATION_SENTINEL);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, FINALIZATION_SENTINEL);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  if (URL_HREF_GET) {
    try {
      URL_HREF_GET.call(value);
      return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  for (const boxValueOf of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    if (!boxValueOf) continue;
    try {
      boxValueOf.call(value);
      return true;
    } catch {}
  }
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (nodeUtilTypes.isProxy(value)) return false;
    if (ARRAY_IS_ARRAY(value)) return false;
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) return false;
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function cmpCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonicalizeKeyValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: { remaining: number }
): string | null {
  if (depth > MAX_KEY_DEPTH || budget.remaining <= 0) return null;
  budget.remaining -= 1;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'num:NaN';
    if (!Number.isFinite(value)) return value > 0 ? 'num:+Inf' : 'num:-Inf';
    return Object.is(value, -0) ? 'num:-0' : `num:${String(value)}`;
  }
  if (typeof value === 'string') return `str:${JSON.stringify(value)}`;
  if (typeof value === 'bigint') return `bigint:${value.toString()}`;
  if (typeof value !== 'object') return null;
  const obj = value as object;
  if (nodeUtilTypes.isProxy(obj)) return null;
  if (seen.has(obj)) return null;
  seen.add(obj);
  try {
    if (ARRAY_IS_ARRAY(obj)) {
      const proto: unknown = Object.getPrototypeOf(obj);
      if (proto !== Array.prototype && proto !== null) return null;
      if (HAS_OWN(obj, Symbol.toStringTag)) return null;
      const len = obj.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > budget.remaining
      ) {
        return null;
      }
      const ownKeys = Object.keys(obj);
      for (const key of ownKeys) {
        const idx = Number(key);
        if (
          !Number.isInteger(idx) ||
          idx < 0 ||
          idx >= len ||
          String(idx) !== key
        ) {
          return null;
        }
      }
      const parts: string[] = [];
      for (let i = 0; i < len; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(obj, i);
        if (!desc) {
          if (budget.remaining <= 0) return null;
          budget.remaining -= 1;
          parts.push('hole');
        } else {
          if ('get' in desc || 'set' in desc) return null;
          const encoded = canonicalizeKeyValue(
            desc.value,
            seen,
            depth + 1,
            budget
          );
          if (encoded === null) return null;
          parts.push(encoded);
        }
      }
      return `[${parts.join(',')}]`;
    }
    if (!isPlainRecord(obj)) return null;
    const keys = Object.keys(obj).sort(cmpCodeUnit);
    if (keys.length > budget.remaining) return null;
    const entries: string[] = [];
    for (const key of keys) {
      const desc = Object.getOwnPropertyDescriptor(obj, key);
      if (!desc || !desc.enumerable) continue;
      if ('get' in desc || 'set' in desc) return null;
      const prop = desc.value;
      if (prop === undefined) continue;
      const encoded = canonicalizeKeyValue(prop, seen, depth + 1, budget);
      if (encoded === null) return null;
      entries.push(`${JSON.stringify(key)}:${encoded}`);
    }
    return `{${entries.join(',')}}`;
  } catch {
    return null;
  } finally {
    seen.delete(obj);
  }
}

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  if (typeof create !== 'function') {
    throw new TypeError('Service cache factory must be a function.');
  }
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    const key = canonicalizeKeyValue(config, new Set(), 0, {
      remaining: MAX_KEY_NODES,
    });
    if (key === null) {
      return Promise.resolve().then(() => create(typed));
    }
    let service = services.get(key);
    if (!service) {
      const created = Promise.resolve()
        .then(() => create(typed))
        .catch((error) => {
          if (services.get(key) === created) {
            services.delete(key);
          }
          throw error;
        });
      services.set(key, created);
      service = created;
    }
    return service;
  };
}
