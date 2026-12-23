import { checkBufferLimit } from './byte_reader.js';
import { getTextDecoder, getTextEncoder } from '../../utils/utf8.js';

export type VqfTableLimits = { maxEntries?: number; maxBytes?: number };

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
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
const PROMISE_THEN = Promise.prototype.then;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError(v: unknown): boolean }).isError
    : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const NOOP = (): void => {};
const BRAND_PROBE_KEY = {};

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (value instanceof Error) return true;
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    // not a RegExp
  }
  if (MAP_SIZE_GETTER) {
    try {
      MAP_SIZE_GETTER.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE_GETTER) {
    try {
      SET_SIZE_GETTER.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value, BRAND_PROBE_KEY);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value, BRAND_PROBE_KEY);
    return true;
  } catch {
    // not a WeakSet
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
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a DataView
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, BRAND_PROBE_KEY);
      return true;
    } catch {
      // not a FinalizationRegistry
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
    BIGINT_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed BigInt
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (proto !== null && HAS_OWN.call(proto, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readUint8ArrayView(bytes: unknown): Uint8Array {
  if (
    !bytes ||
    typeof bytes !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('Expected a Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TO_STRING_TAG.call(bytes);
  } catch {
    throw new TypeError('Expected a Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('Expected a Uint8Array.');
  }
  try {
    return new Uint8Array(
      TYPED_ARRAY_BUFFER.call(bytes),
      TYPED_ARRAY_BYTE_OFFSET.call(bytes),
      TYPED_ARRAY_BYTE_LENGTH.call(bytes)
    );
  } catch {
    throw new TypeError('Expected a non-detached Uint8Array.');
  }
}

export function tableLimits(
  options: VqfTableLimits = {}
): Required<VqfTableLimits> {
  if (!isPlainObject(options)) {
    throw new TypeError('Expected VQF table limit options.');
  }
  const maxEntries =
    hasOwn(options, 'maxEntries') && options.maxEntries !== undefined
      ? options.maxEntries
      : 1_000_000;
  const maxBytes =
    hasOwn(options, 'maxBytes') && options.maxBytes !== undefined
      ? options.maxBytes
      : 64 * 1024 * 1024;
  checkBufferLimit(maxBytes as number);
  if (
    typeof maxEntries !== 'number' ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 0 ||
    maxEntries > 1_000_000
  ) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  return { maxEntries, maxBytes: maxBytes as number };
}

export function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export function varintSize(value: number): number {
  let size = 1;
  while (value >= 128) {
    value = Math.floor(value / 128);
    size++;
  }
  return size;
}

export function checkOrdinal(ordinal: number, count: number): void {
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= count) {
    throw new RangeError('Invalid VQF table ordinal.');
  }
}

/** Validate scalars and count bytes before allocating; never replace surrogates. */
export function encodeString(value: string, maxBytes: number): Uint8Array {
  if (typeof value !== 'string') throw new Error('Expected VQF string.');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('Invalid VQF string byte limit.');
  }
  let length = 0;
  for (let i = 0; i < value.length; i++) {
    const cp = value.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = value.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff))
        throw new Error('Invalid VQF Unicode scalar.');
      length += 4;
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      throw new Error('Invalid VQF Unicode scalar.');
    } else length += cp < 0x80 ? 1 : cp < 0x800 ? 2 : 3;
    if (length > maxBytes)
      throw new RangeError('VQF strings exceed the byte limit.');
  }
  return getTextEncoder().encode(value);
}

export function decodeString(bytes: Uint8Array): string {
  const view = readUint8ArrayView(bytes);
  // A prefix prevents native decoders from stripping an initial UTF-8 BOM.
  const prefixed = new Uint8Array(view.byteLength + 1);
  prefixed[0] = 0x61;
  prefixed.set(view, 1);
  const value = getTextDecoder().decode(prefixed).slice(1);
  if (compareBytes(encodeString(value, view.byteLength), view) !== 0) {
    throw new Error('Invalid VQF UTF-8 encoding.');
  }
  return value;
}
