import { types } from 'node:util';
import {
  KnoloOpenClawService,
  KnoloPluginError,
  type KnoloPluginConfig,
} from './index.js';

const MAX_CONFIG_DEPTH = 32;

const hasOwnProp = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const errorConstructor = Error as unknown as {
  isError?: (value: unknown) => boolean;
};
const errorIsError =
  typeof errorConstructor.isError === 'function'
    ? errorConstructor.isError
    : undefined;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  if (
    types.isProxy(value) ||
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value) ||
    errorIsError?.(value) === true
  ) {
    return true;
  }
  const tag = objectToString.call(value);
  return tag !== '[object Object]' && tag !== '[object Array]';
}

function invalidConfig(message: string): KnoloPluginError {
  return new KnoloPluginError('IMAGE_INVALID', message);
}

function failClosedConfig<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof KnoloPluginError) {
      throw error;
    }
    throw invalidConfig('Knolo configuration must be a plain object.');
  }
}

function isPlainConfigObject(value: unknown): value is Record<string, unknown> {
  return failClosedConfig(() => {
    if (typeof value !== 'object' || value === null || types.isProxy(value)) {
      return false;
    }
    if (Array.isArray(value) || isExoticBuiltinObject(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  });
}

function snapshotConfigValue(
  value: unknown,
  seen: Set<object>,
  depth: number
): { snapshot: unknown; canonical: string } {
  if (depth > MAX_CONFIG_DEPTH) {
    throw invalidConfig(
      `Knolo configuration exceeds maximum nesting depth of ${MAX_CONFIG_DEPTH}.`
    );
  }
  if (value === null) {
    return { snapshot: null, canonical: 'null' };
  }
  if (typeof value === 'boolean') {
    return { snapshot: value, canonical: value ? 'true' : 'false' };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw invalidConfig('Knolo configuration numbers must be finite.');
    }
    return {
      snapshot: value,
      canonical: Object.is(value, -0) ? '0' : String(value),
    };
  }
  if (typeof value === 'string') {
    return { snapshot: value, canonical: JSON.stringify(value) };
  }
  if (typeof value !== 'object') {
    throw invalidConfig(
      `Knolo configuration contains unsupported ${typeof value} value.`
    );
  }
  if (isExoticBuiltinObject(value)) {
    throw invalidConfig(
      'Knolo configuration must contain only plain JSON objects and arrays.'
    );
  }
  if (seen.has(value)) {
    throw invalidConfig(
      'Knolo configuration must not contain circular references.'
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        throw invalidConfig(
          'Knolo configuration arrays must inherit from Array.prototype.'
        );
      }
      const ownKeys = Reflect.ownKeys(value);
      for (const key of ownKeys) {
        if (typeof key === 'symbol') {
          throw invalidConfig(
            'Knolo configuration arrays must not define symbol properties.'
          );
        }
        if (key === 'length') continue;
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || String(index) !== key) {
          throw invalidConfig(
            'Knolo configuration arrays must not define non-index own properties.'
          );
        }
      }
      const len = value.length;
      const out: unknown[] = new Array(len);
      const parts: string[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (!hasOwnProp.call(value, i)) {
          throw invalidConfig('Knolo configuration arrays must not be sparse.');
        }
        const entry = snapshotConfigValue(value[i], seen, depth + 1);
        out[i] = entry.snapshot;
        parts[i] = entry.canonical;
      }
      return { snapshot: out, canonical: `[${parts.join(',')}]` };
    }

    if (!isPlainConfigObject(value)) {
      throw invalidConfig('Knolo configuration objects must be plain objects.');
    }

    const ownKeys = Reflect.ownKeys(value);
    const enumerableKeys: string[] = [];
    for (const key of ownKeys) {
      if (typeof key === 'symbol') {
        throw invalidConfig(
          'Knolo configuration objects must not define symbol properties.'
        );
      }
      if (key === '__proto__' || key === 'toJSON') {
        throw invalidConfig(
          `Knolo configuration must not define own property "${key}".`
        );
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor?.enumerable) {
        enumerableKeys.push(key);
      }
    }
    const keys = enumerableKeys.sort();
    const out: Record<string, unknown> = {};
    const parts: string[] = [];
    for (const key of keys) {
      const raw = value[key];
      if (raw === undefined) {
        continue;
      }
      const entry = snapshotConfigValue(raw, seen, depth + 1);
      out[key] = entry.snapshot;
      parts.push(`${JSON.stringify(key)}:${entry.canonical}`);
    }
    return { snapshot: out, canonical: `{${parts.join(',')}}` };
  } finally {
    seen.delete(value);
  }
}

function snapshotPluginConfig(config: unknown): {
  snapshot: KnoloPluginConfig;
  key: string;
} {
  return failClosedConfig(() => {
    if (!isPlainConfigObject(config)) {
      throw invalidConfig('Knolo configuration must be a plain object.');
    }
    const { snapshot, canonical } = snapshotConfigValue(config, new Set(), 0);
    return {
      snapshot: snapshot as KnoloPluginConfig,
      key: canonical,
    };
  });
}

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    let snapshot: KnoloPluginConfig;
    let key: string;
    try {
      const snapped = snapshotPluginConfig(config);
      snapshot = snapped.snapshot;
      key = snapped.key;
    } catch (error) {
      return Promise.reject(error);
    }

    const existing = services.get(key);
    if (existing) {
      return existing;
    }

    let rawPromise: Promise<T>;
    try {
      rawPromise = Promise.resolve(create(snapshot));
    } catch (error) {
      return Promise.reject(error);
    }

    const created = rawPromise.catch((error) => {
      if (services.get(key) === created) {
        services.delete(key);
      }
      throw error;
    });
    services.set(key, created);
    return created;
  };
}
