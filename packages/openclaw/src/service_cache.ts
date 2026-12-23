import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(Map.prototype, 'size')!
  .get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(Set.prototype, 'size')!
  .get!;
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const ERROR_STACK_GET = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;
const MAX_KEY_DEPTH = 32;

function hasBuiltinBrand(value: object): boolean {
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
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
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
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
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  if (ERROR_STACK_GET) {
    try {
      if (typeof ERROR_STACK_GET.call(value) === 'string') return true;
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
  depth: number
): string | null {
  if (depth > MAX_KEY_DEPTH) return null;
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
  if (seen.has(obj)) return null;
  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      const len = obj.length;
      const parts: string[] = [];
      for (let i = 0; i < len; i += 1) {
        if (!HAS_OWN(obj, i)) {
          parts.push('hole');
        } else {
          const encoded = canonicalizeKeyValue(obj[i], seen, depth + 1);
          if (encoded === null) return null;
          parts.push(encoded);
        }
      }
      return `[${parts.join(',')}]`;
    }
    if (!isPlainRecord(obj)) return null;
    const keys = Object.keys(obj).sort(cmpCodeUnit);
    const entries: string[] = [];
    for (const key of keys) {
      const prop = obj[key];
      if (prop === undefined) continue;
      const encoded = canonicalizeKeyValue(prop, seen, depth + 1);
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
    const key = canonicalizeKeyValue(config, new Set(), 0);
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
