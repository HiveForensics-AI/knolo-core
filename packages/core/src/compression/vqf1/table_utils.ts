import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { getTextDecoder, getTextEncoder } from '../../utils/utf8.js';
import { checkBufferLimit } from './byte_reader.js';

export type VqfTableLimits = { maxEntries?: number; maxBytes?: number };

const REFLECT_APPLY = Reflect.apply;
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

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
const MAP_ITERATOR_NEXT = Object.getPrototypeOf(new Map().entries())?.next;
const SET_ITERATOR_NEXT = Object.getPrototypeOf(new Set().values())?.next;
const GENERATOR_RETURN = Object.getPrototypeOf((function* () {})())?.return;
const ARRAY_ITERATOR_NEXT = Object.getPrototypeOf([][Symbol.iterator]())?.next;
const STRING_ITERATOR_NEXT = Object.getPrototypeOf(''[Symbol.iterator]())?.next;
const REGEXP_STRING_ITERATOR_NEXT = Object.getPrototypeOf(
  'a'.matchAll(/a/g)
)?.next;

const WEB_PROBES: ReadonlyArray<() => unknown> = [
  URL_HREF,
  URL_SEARCH_PARAMS_TO_STRING,
  ABORT_SIGNAL_ABORTED,
  ABORT_CONTROLLER_SIGNAL,
  BLOB_SIZE,
  TEXT_ENCODER_ENCODING,
  TEXT_DECODER_ENCODING,
  DOM_EXCEPTION_NAME,
  ARRAY_ITERATOR_NEXT,
  STRING_ITERATOR_NEXT,
  REGEXP_STRING_ITERATOR_NEXT,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const FALLBACK_JS_PROBES: ReadonlyArray<() => unknown> = [
  MAP_ITERATOR_NEXT,
  SET_ITERATOR_NEXT,
  GENERATOR_RETURN,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const WEB_SLOT_CLEARED = new WeakSet<object>();

interface NodeUtilExtraTypes {
  isNativeError?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
}

const NODE_UTIL_TYPES: NodeUtilExtraTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilExtraTypes | undefined;
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util/types')
      : undefined;
  } catch {
    return undefined;
  }
})();

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function hasExtraWebOrHostBrand(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  if (REFLECT_APPLY(WEAK_SET_HAS, WEB_SLOT_CLEARED, [value])) return false;
  let savedLimit: unknown;
  let canRestore = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (desc && desc.writable && hasOwn(desc, 'value')) {
      savedLimit = desc.value;
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
      canRestore = true;
    }
  } catch {
    canRestore = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      for (const fn of FALLBACK_JS_PROBES) {
        try {
          REFLECT_APPLY(fn, value, []);
          return true;
        } catch {
          // Not this iterator/generator built-in.
        }
      }
    }
    for (const fn of WEB_PROBES) {
      try {
        REFLECT_APPLY(fn, value, []);
        return true;
      } catch {
        // Not this Web API or iterator built-in.
      }
    }
  } finally {
    if (canRestore) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = savedLimit;
      } catch {
        // Ignore if non-writable.
      }
    }
  }
  try {
    if (!NODE_UTIL_TYPES?.isProxy?.(value)) {
      REFLECT_APPLY(WEAK_SET_ADD, WEB_SLOT_CLEARED, [value]);
    }
  } catch {
    // Ignore cache failure.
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
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (proto !== null && hasOwn(proto, Symbol.toStringTag)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltInSlot(value)) return false;
    return !hasExtraWebOrHostBrand(value);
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
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, bytes, []);
  } catch {
    throw new TypeError('Expected a Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('Expected a Uint8Array.');
  }
  try {
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      bytes,
      []
    ) as ArrayBufferLike;
    let isDetached = false;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        isDetached = REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true;
      } catch {
        // SharedArrayBuffer does not implement ArrayBuffer.prototype.detached.
      }
    }
    if (isDetached) {
      throw new TypeError('Expected a non-detached Uint8Array.');
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, bytes, [0, 0, 0]);
    }
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      bytes,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      bytes,
      []
    ) as number;
    return new Uint8Array(buffer, byteOffset, byteLength);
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
  let rawMaxEntries: unknown;
  let rawMaxBytes: unknown;
  try {
    rawMaxEntries = hasOwn(options, 'maxEntries')
      ? options.maxEntries
      : undefined;
    rawMaxBytes = hasOwn(options, 'maxBytes') ? options.maxBytes : undefined;
  } catch {
    throw new TypeError('Expected VQF table limit options.');
  }
  const maxEntries = rawMaxEntries !== undefined ? rawMaxEntries : 1_000_000;
  const maxBytes = rawMaxBytes !== undefined ? rawMaxBytes : 64 * 1024 * 1024;
  if (typeof maxBytes === 'number' && Object.is(maxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer limit.');
  }
  checkBufferLimit(maxBytes as number);
  if (
    typeof maxEntries !== 'number' ||
    !Number.isSafeInteger(maxEntries) ||
    Object.is(maxEntries, -0) ||
    maxEntries < 0 ||
    maxEntries > 1_000_000
  ) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  return { maxEntries, maxBytes: maxBytes as number };
}

export function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const left = readUint8ArrayView(a);
  const right = readUint8ArrayView(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

export function varintSize(value: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new RangeError('Invalid VQF varint value.');
  }
  let size = 1;
  while (value >= 128) {
    value = Math.floor(value / 128);
    size++;
  }
  return size;
}

export function checkOrdinal(ordinal: number, count: number): void {
  if (
    typeof ordinal !== 'number' ||
    !Number.isSafeInteger(ordinal) ||
    Object.is(ordinal, -0) ||
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    Object.is(count, -0) ||
    ordinal < 0 ||
    ordinal >= count
  ) {
    throw new RangeError('Invalid VQF table ordinal.');
  }
}

/** Validate scalars and count bytes before allocating; never replace surrogates. */
export function encodeString(value: string, maxBytes: number): Uint8Array {
  if (typeof value !== 'string') throw new Error('Expected VQF string.');
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
    maxBytes < 0
  ) {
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
