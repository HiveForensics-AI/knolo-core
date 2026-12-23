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
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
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
const UINT8_SET = Uint8Array.prototype.set;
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

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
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
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    value,
    []
  ) as ArrayBufferLike;
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError(`VQF ${label} Uint8Array buffer is detached.`);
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
}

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
    const maxEntries = REFLECT_APPLY(HAS_OWN, options, ['maxEntries'])
      ? options.maxEntries
      : undefined;
    const maxBytes = REFLECT_APPLY(HAS_OWN, options, ['maxBytes'])
      ? options.maxBytes
      : undefined;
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
    const customHash = REFLECT_APPLY(HAS_OWN, options, ['candidateHash'])
      ? options.candidateHash
      : undefined;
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
      const len = arr.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new TypeError(
          'VQF byte store input array has an invalid length.'
        );
      }
      for (let i = 0; i < len; i++) {
        if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
          throw new TypeError('VQF byte store input array must be dense.');
        }
        const item = arr[i];
        if (arr.length !== len) {
          throw new TypeError(
            'VQF byte store input array mutated during build.'
          );
        }
        processBlob(item);
      }
    } else {
      const iteratorMethod = (input as unknown as Record<symbol, unknown>)[
        Symbol.iterator
      ];
      if (typeof iteratorMethod !== 'function') {
        throw new TypeError(
          'VQF byte store input must be an iterable of Uint8Array.'
        );
      }
      for (const inputBytes of input) {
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
