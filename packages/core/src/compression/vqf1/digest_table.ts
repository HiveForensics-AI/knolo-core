import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { VqfByteReader } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const UINT8_SET = Uint8Array.prototype.set;

const URL_HREF =
  typeof URL === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(DOMException.prototype, 'name')?.get
    : undefined;
const MAP_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next;
const SET_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(new Set().values())?.next;
const GENERATOR_RETURN = OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
const ARRAY_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
const STRING_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
const REGEXP_STRING_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(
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
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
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

function copyIntrinsicUint8Array(value: unknown, maxBytes: number): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
    let isDetached = false;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        isDetached = REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true;
      } catch {
        // SharedArrayBuffer does not implement ArrayBuffer.prototype.detached.
      }
    }
    if (isDetached) {
      throw new Error('detached');
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number;
  } catch {
    throw new TypeError(
      'VQF digest table Uint8Array buffer is detached or out of bounds.'
    );
  }
  if (byteLength > maxBytes) {
    throw new RangeError('VQF buffer exceeds its byte limit.');
  }
  try {
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_SET, out, [view]);
    return out;
  } catch {
    throw new TypeError(
      'VQF digest table Uint8Array buffer is detached or out of bounds.'
    );
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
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

function readOwnOption(options: Record<string, unknown>, key: string): unknown {
  try {
    return hasOwn(options, key) ? options[key] : undefined;
  } catch {
    throw new TypeError('VQF digest table options must be a plain object.');
  }
}

function parseDigestTableLimits(
  options: VqfTableLimits
): Required<VqfTableLimits> {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF digest table options must be a plain object.');
  }
  const maxEntries = readOwnOption(options, 'maxEntries');
  const maxBytes = readOwnOption(options, 'maxBytes');
  if (Object.is(maxEntries, -0)) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  if (Object.is(maxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer byte limit.');
  }
  return tableLimits({
    maxEntries: maxEntries as number | undefined,
    maxBytes: maxBytes as number | undefined,
  });
}

function digestBytes(digest: string): Uint8Array {
  if (
    typeof digest !== 'string' ||
    digest.length !== 71 ||
    !/^sha256-[0-9a-f]{64}$/.test(digest)
  ) {
    throw new Error('Invalid canonical VQF SHA-256 digest.');
  }
  return Uint8Array.from({ length: 32 }, (_, i) =>
    Number.parseInt(digest.slice(7 + i * 2, 9 + i * 2), 16)
  );
}

export class VqfDigestTable {
  private constructor(private readonly raw: Uint8Array) {}

  get count(): number {
    return this.raw.length / 32;
  }
  get digests(): Uint8Array {
    return this.raw.slice();
  }

  static build(
    digests: Iterable<string>,
    options: VqfTableLimits = {}
  ): VqfDigestTable {
    const limits = parseDigestTableLimits(options);
    if (
      !digests ||
      typeof digests === 'string' ||
      (typeof digests !== 'object' && typeof digests !== 'function')
    ) {
      throw new TypeError('VQF digest input must be an iterable of digests.');
    }
    let isArrayInput = false;
    try {
      isArrayInput = ARRAY_IS_ARRAY(digests);
    } catch {
      throw new TypeError('VQF digest input must be an iterable of digests.');
    }
    const unique = new Map<string, Uint8Array>();
    let count = 0;

    const addDigest = (digest: unknown): void => {
      if (++count > limits.maxEntries) {
        throw new RangeError('VQF digest input exceeds the entry limit.');
      }
      const bytes = digestBytes(digest as string);
      if (!unique.has(digest as string)) {
        const next = unique.size + 1;
        if (varintSize(next) + next * 32 > limits.maxBytes) {
          throw new RangeError('VQF digest table exceeds the byte limit.');
        }
        unique.set(digest as string, bytes);
      }
    };

    if (isArrayInput) {
      const arr = digests as unknown[];
      let rawLen: unknown;
      try {
        rawLen = arr.length;
      } catch {
        throw new TypeError('VQF digest input array has an invalid length.');
      }
      if (
        typeof rawLen !== 'number' ||
        !Number.isSafeInteger(rawLen) ||
        rawLen < 0 ||
        Object.is(rawLen, -0)
      ) {
        throw new TypeError('VQF digest input array has an invalid length.');
      }
      const len: number = rawLen;
      if (len > 0) {
        let firstOwn = false;
        let lastOwn = false;
        try {
          firstOwn = hasOwn(arr, 0);
          lastOwn = hasOwn(arr, len - 1);
        } catch {
          throw new TypeError('VQF digest input array must be dense.');
        }
        if (!firstOwn || !lastOwn) {
          throw new TypeError('VQF digest input array must be dense.');
        }
      }
      for (let i = 0; i < len; i++) {
        let present = false;
        let item: unknown;
        let curLen: unknown;
        try {
          present = hasOwn(arr, i);
          item = present ? arr[i] : undefined;
          curLen = arr.length;
        } catch {
          throw new TypeError('VQF digest input array could not be read.');
        }
        if (!present) {
          throw new TypeError('VQF digest input array must be dense.');
        }
        if (!Object.is(curLen, len)) {
          throw new TypeError('VQF digest input array mutated during build.');
        }
        addDigest(item);
      }
      try {
        if (!Object.is(arr.length, len)) {
          throw new TypeError('VQF digest input array mutated during build.');
        }
      } catch (error) {
        if (error instanceof TypeError) throw error;
        throw new TypeError('VQF digest input array could not be read.');
      }
    } else {
      let iteratorMethod: unknown;
      try {
        iteratorMethod = (digests as unknown as Record<symbol, unknown>)[
          Symbol.iterator
        ];
      } catch {
        throw new TypeError('VQF digest input must be an iterable of digests.');
      }
      if (typeof iteratorMethod !== 'function') {
        throw new TypeError('VQF digest input must be an iterable of digests.');
      }
      const iterator = REFLECT_APPLY(
        iteratorMethod as () => Iterator<unknown>,
        digests,
        []
      );
      if (
        !iterator ||
        (typeof iterator !== 'object' && typeof iterator !== 'function')
      ) {
        throw new TypeError('VQF digest input must be an iterable of digests.');
      }
      const singlePassIterable: Iterable<unknown> = {
        [Symbol.iterator]: () => iterator,
      };
      for (const digest of singlePassIterable) {
        addDigest(digest);
      }
    }

    const values = [...unique.values()].sort(compareBytes);
    if (varintSize(values.length) + values.length * 32 > limits.maxBytes)
      throw new RangeError('VQF digest table exceeds the byte limit.');
    const raw = new Uint8Array(values.length * 32);
    values.forEach((value, i) => raw.set(value, i * 32));
    return new VqfDigestTable(raw);
  }

  static decode(
    bytes: Uint8Array,
    options: VqfTableLimits = {}
  ): VqfDigestTable {
    const limits = parseDigestTableLimits(options);
    const snapshot = copyIntrinsicUint8Array(bytes, limits.maxBytes);
    const reader = new VqfByteReader(snapshot, limits.maxBytes);
    const count = reader.readUVarintNumber(limits.maxEntries);
    if (count * 32 !== reader.remaining)
      throw new Error('Invalid VQF digest table length.');
    const raw = reader.readBytes(count * 32);
    for (let i = 1; i < count; i++) {
      if (
        compareBytes(
          raw.subarray((i - 1) * 32, i * 32),
          raw.subarray(i * 32, (i + 1) * 32)
        ) >= 0
      ) {
        throw new Error('VQF digest table is not strictly sorted.');
      }
    }
    reader.assertFinished();
    return new VqfDigestTable(raw);
  }

  encode(): Uint8Array {
    const writer = new VqfByteWriter(varintSize(this.count) + this.raw.length);
    writer.writeUVarint(this.count);
    writer.writeBytes(this.raw);
    return writer.finish();
  }

  digestAt(ordinal: number): string {
    if (Object.is(ordinal, -0)) {
      throw new RangeError('Invalid VQF table ordinal.');
    }
    checkOrdinal(ordinal, this.count);
    return `sha256-${Array.from(this.raw.subarray(ordinal * 32, (ordinal + 1) * 32), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  }

  ordinalOf(digest: string): number {
    const bytes = digestBytes(digest);
    let low = 0,
      high = this.count;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const order = compareBytes(
        this.raw.subarray(mid * 32, (mid + 1) * 32),
        bytes
      );
      if (order === 0) return mid;
      if (order < 0) low = mid + 1;
      else high = mid;
    }
    throw new Error('Digest is absent from VQF table.');
  }
}
