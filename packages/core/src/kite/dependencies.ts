import { KiteError } from './errors.js';
import type { KiteDependencies, KiteDerivation } from './types.js';

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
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
const FINALIZATION_REGISTRY_PROBE: object = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function ownStringList(
  record: Record<string, unknown>,
  key: 'obligationIds' | 'sourcePartitions' | 'negativeCollections'
): string[] {
  let value: unknown;
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation must have own ${key} array.`,
        `derivation.${key}`
      );
    }
    value = record[key];
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} could not be read.`,
      `derivation.${key}`,
      error
    );
  }
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} must be an array.`,
      `derivation.${key}`
    );
  }
  let len: number;
  try {
    len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} length is invalid.`,
        `derivation.${key}`
      );
    }
    if (len > 10_000 && Object.keys(value).length < len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[0] must not be a sparse hole.`,
        `derivation.${key}.0`
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} length could not be read.`,
      `derivation.${key}`,
      error
    );
  }
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let item: unknown;
    try {
      if (value.length !== len) {
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `Derivation ${key} array length changed during validation.`,
          `derivation.${key}`
        );
      }
      if (!Object.prototype.hasOwnProperty.call(value, i)) {
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `Derivation ${key}[${i}] must not be a sparse hole.`,
          `derivation.${key}.${i}`
        );
      }
      item = value[i];
      if (value.length !== len) {
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `Derivation ${key} array length changed during validation.`,
          `derivation.${key}`
        );
      }
    } catch (error) {
      if (error instanceof KiteError) throw error;
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] could not be read.`,
        `derivation.${key}.${i}`,
        error
      );
    }
    if (
      typeof item !== 'string' ||
      item.includes('\u0000') ||
      hasLoneSurrogate(item)
    ) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must be a valid UTF-16 string without NUL bytes.`,
        `derivation.${key}.${i}`
      );
    }
    out.push(item);
  }
  try {
    if (value.length !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        `derivation.${key}`
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} length could not be read.`,
      `derivation.${key}`,
      error
    );
  }
  return out;
}

export function dependenciesFromDerivation(
  derivation: KiteDerivation
): KiteDependencies {
  if (!isPlainObject(derivation)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Derivation must be a plain object.',
      'derivation'
    );
  }
  const record = derivation as Record<string, unknown>;
  return {
    obligationIds: ownStringList(record, 'obligationIds'),
    sourcePartitions: ownStringList(record, 'sourcePartitions'),
    negativeCollections: ownStringList(record, 'negativeCollections'),
  };
}
