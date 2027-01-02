import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { sha256Hex } from '../../utils/sha256.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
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

function asIntrinsicUint8View(value: unknown, label: string): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError(`VQF ${label} must be a Uint8Array.`);
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new TypeError(`VQF ${label} must be a Uint8Array.`);
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError(`VQF ${label} must be a Uint8Array.`);
  }
  try {
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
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
      throw new Error('detached');
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new TypeError(
      `VQF ${label} Uint8Array buffer is detached or out of bounds.`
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
    throw new TypeError('VQF byte factoring options must be a plain object.');
  }
}

export type VqfByteFactoringOptions = VqfTableLimits & {
  /** Candidate lookup only. Injectable for collision tests; never an identity. */
  candidateHash?: (bytes: Uint8Array) => string;
};

/** Returns the lowest exact byte offset, including zero for an empty target. */
export function findLowestByteOffset(
  source: Uint8Array,
  target: Uint8Array
): number | undefined {
  const sourceView = asIntrinsicUint8View(source, 'source');
  const targetView = asIntrinsicUint8View(target, 'target');
  if (targetView.length > sourceView.length) return undefined;
  outer: for (
    let offset = 0;
    offset <= sourceView.length - targetView.length;
    offset++
  ) {
    for (let i = 0; i < targetView.length; i++) {
      if (sourceView[offset + i] !== targetView[i]) continue outer;
    }
    return offset;
  }
  return undefined;
}

export class VqfByteStore {
  private constructor(
    private readonly blobs: Uint8Array[],
    private readonly references: number[],
    readonly logicalBytes: number
  ) {}
  get count(): number {
    return this.blobs.length;
  }
  get ordinals(): number[] {
    return [...this.references];
  }
  get physicalBlobBytes(): number {
    return this.blobs.reduce((sum, blob) => sum + blob.length, 0);
  }
  /** Payload-only savings; record/table/envelope overhead is not included. */
  get duplicateBlobBytesSaved(): number {
    return this.logicalBytes - this.physicalBlobBytes;
  }

  static build(
    input: Iterable<Uint8Array>,
    options: VqfByteFactoringOptions = {}
  ): VqfByteStore {
    if (!isPlainRecord(options)) {
      throw new TypeError('VQF byte factoring options must be a plain object.');
    }
    const maxEntries = readOwnOption(options, 'maxEntries');
    const maxBytes = readOwnOption(options, 'maxBytes');
    if (Object.is(maxEntries, -0)) {
      throw new RangeError('Invalid VQF table entry limit.');
    }
    if (Object.is(maxBytes, -0)) {
      throw new RangeError('Invalid VQF buffer byte limit.');
    }
    const limits = tableLimits({
      maxEntries: maxEntries as number | undefined,
      maxBytes: maxBytes as number | undefined,
    });
    const customHash = readOwnOption(options, 'candidateHash');
    if (customHash !== undefined && typeof customHash !== 'function') {
      throw new TypeError('VQF candidateHash option must be a function.');
    }
    const hash =
      (customHash as ((bytes: Uint8Array) => string) | undefined) ?? sha256Hex;
    if (
      !input ||
      typeof input === 'string' ||
      (typeof input !== 'object' && typeof input !== 'function')
    ) {
      throw new TypeError(
        'VQF byte store input must be an iterable of Uint8Array.'
      );
    }
    let isArrayInput = false;
    try {
      isArrayInput = ARRAY_IS_ARRAY(input);
    } catch {
      throw new TypeError(
        'VQF byte store input must be an iterable of Uint8Array.'
      );
    }
    const candidates = new Map<string, Uint8Array[]>();
    const references: Uint8Array[] = [];
    const unique: Uint8Array[] = [];
    let logicalBytes = 0;

    const processBlob = (inputBytes: unknown): void => {
      if (references.length >= limits.maxEntries) {
        throw new RangeError('VQF blobs exceed the entry limit.');
      }
      let view: Uint8Array;
      try {
        view = asIntrinsicUint8View(inputBytes, 'blob');
      } catch {
        throw new RangeError('VQF blobs exceed the byte limit.');
      }
      if (view.length > limits.maxBytes - logicalBytes) {
        throw new RangeError('VQF blobs exceed the byte limit.');
      }
      logicalBytes += view.length;
      const bytes = new Uint8Array(view.length);
      REFLECT_APPLY(UINT8_SET, bytes, [view]);
      const key = hash(customHash ? bytes.slice() : bytes);
      if (typeof key !== 'string') {
        throw new TypeError('VQF candidateHash must return a string.');
      }
      const bucket = candidates.get(key) ?? [];
      let blob = bucket.find(
        (candidate) => compareBytes(candidate, bytes) === 0
      );
      if (!blob) {
        blob = bytes;
        bucket.push(blob);
        candidates.set(key, bucket);
        unique.push(blob);
      }
      references.push(blob);
    };

    if (isArrayInput) {
      const arr = input as unknown[];
      let rawLen: unknown;
      try {
        rawLen = arr.length;
      } catch {
        throw new TypeError(
          'VQF byte store input array has an invalid length.'
        );
      }
      if (
        typeof rawLen !== 'number' ||
        !Number.isSafeInteger(rawLen) ||
        rawLen < 0 ||
        Object.is(rawLen, -0)
      ) {
        throw new TypeError(
          'VQF byte store input array has an invalid length.'
        );
      }
      const len: number = rawLen;
      if (len > 0) {
        let firstOwn = false;
        let lastOwn = false;
        try {
          firstOwn = hasOwn(arr, 0);
          lastOwn = hasOwn(arr, len - 1);
        } catch {
          throw new TypeError('VQF byte store input array must be dense.');
        }
        if (!firstOwn || !lastOwn) {
          throw new TypeError('VQF byte store input array must be dense.');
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
          throw new TypeError('VQF byte store input array could not be read.');
        }
        if (!present) {
          throw new TypeError('VQF byte store input array must be dense.');
        }
        if (!Object.is(curLen, len)) {
          throw new TypeError(
            'VQF byte store input array mutated during build.'
          );
        }
        processBlob(item);
      }
      try {
        if (!Object.is(arr.length, len)) {
          throw new TypeError(
            'VQF byte store input array mutated during build.'
          );
        }
      } catch (error) {
        if (error instanceof TypeError) throw error;
        throw new TypeError('VQF byte store input array could not be read.');
      }
    } else {
      let iteratorMethod: unknown;
      try {
        iteratorMethod = (input as unknown as Record<symbol, unknown>)[
          Symbol.iterator
        ];
      } catch {
        throw new TypeError(
          'VQF byte store input must be an iterable of Uint8Array.'
        );
      }
      if (typeof iteratorMethod !== 'function') {
        throw new TypeError(
          'VQF byte store input must be an iterable of Uint8Array.'
        );
      }
      const iterator = REFLECT_APPLY(
        iteratorMethod as () => Iterator<unknown>,
        input,
        []
      );
      if (
        !iterator ||
        (typeof iterator !== 'object' && typeof iterator !== 'function')
      ) {
        throw new TypeError(
          'VQF byte store input must be an iterable of Uint8Array.'
        );
      }
      const singlePassIterable: Iterable<unknown> = {
        [Symbol.iterator]: () => iterator,
      };
      for (const inputBytes of singlePassIterable) {
        processBlob(inputBytes);
      }
    }

    unique.sort(compareBytes);
    const ordinals = new Map(unique.map((blob, i) => [blob, i]));
    return new VqfByteStore(
      unique,
      references.map((blob) => ordinals.get(blob)!),
      logicalBytes
    );
  }

  blobAt(ordinal: number): Uint8Array {
    if (Object.is(ordinal, -0)) {
      throw new RangeError('Invalid VQF table ordinal.');
    }
    checkOrdinal(ordinal, this.count);
    return this.blobs[ordinal].slice();
  }
}
