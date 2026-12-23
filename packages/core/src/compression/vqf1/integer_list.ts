import type { VqfByteReader } from './byte_reader.js';
import type { VqfByteWriter } from './byte_writer.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isUnsignedSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

/**
 * Strictly increasing unsigned integers: first value plus one, then positive
 * deltas, with an explicit count. Bounds are checked before arithmetic.
 */
export function writeIncreasingUIntList(
  values: number[],
  writer: VqfByteWriter
): void {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(values);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error('Expected VQF integer list.');
  const len = values.length;
  if (!isUnsignedSafeInteger(len)) {
    throw new RangeError('Invalid VQF integer list length.');
  }
  const deltas: number[] = [];
  let previous = -1;
  for (let i = 0; i < len; i++) {
    if (!REFLECT_APPLY(HAS_OWN, values, [i])) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    const value = values[i];
    if (values.length !== len) {
      throw new Error('VQF integer list mutated during write.');
    }
    if (!isUnsignedSafeInteger(value)) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    if (i === 0) {
      if (value === Number.MAX_SAFE_INTEGER) {
        throw new RangeError('VQF integer list first value overflows.');
      }
      deltas.push(value + 1);
    } else {
      if (value <= previous) {
        throw new Error('VQF integer list is not strictly increasing.');
      }
      deltas.push(value - previous);
    }
    previous = value;
  }
  writer.writeUVarint(deltas.length);
  for (let i = 0; i < deltas.length; i++) {
    writer.writeUVarint(deltas[i]);
  }
}

export function readIncreasingUIntList(
  reader: VqfByteReader,
  options: { maxCount: number; maxValue: number }
): number[] {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF integer list options must be a plain object.');
  }
  const maxCount = REFLECT_APPLY(HAS_OWN, options, ['maxCount'])
    ? options.maxCount
    : undefined;
  const maxValue = REFLECT_APPLY(HAS_OWN, options, ['maxValue'])
    ? options.maxValue
    : undefined;
  if (!isUnsignedSafeInteger(maxCount)) {
    throw new RangeError('Invalid VQF integer list count limit.');
  }
  if (!isUnsignedSafeInteger(maxValue)) {
    throw new RangeError('Invalid VQF integer list value limit.');
  }
  const count = reader.readUVarintNumber(maxCount);
  if (count > reader.remaining) throw new Error('Truncated VQF integer list.');
  const values: number[] = [];
  let previous = -1;
  for (let i = 0; i < count; i++) {
    const delta = reader.readUVarintNumber();
    if (delta < 1) throw new Error('Invalid VQF integer list delta.');
    let value: number;
    if (i === 0) value = delta - 1;
    else {
      if (previous > Number.MAX_SAFE_INTEGER - delta) {
        throw new RangeError('VQF integer list value overflows.');
      }
      value = previous + delta;
    }
    if (value > maxValue) {
      throw new RangeError('VQF integer list value exceeds its limit.');
    }
    values.push(value);
    previous = value;
  }
  return values;
}
