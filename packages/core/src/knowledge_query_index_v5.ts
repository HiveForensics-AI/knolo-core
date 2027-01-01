import {
  canonicalCbor,
  mountKnowledgeImageV5,
  type CborValue,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeQueryIndexV5 as createKnowledgeQueryIndexFromImage,
  deserializeKnowledgeQueryIndexV1,
  queryIndexFromKnowledgeImageV5 as queryIndexFromMountedImage,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5 as verifyMountedKnowledgeQueryIndexV5,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_logic.js';

export type { KnowledgeQueryIndexV1 };
export {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  deserializeKnowledgeQueryIndexV1,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
};

const IMAGE_ERROR = 'Malformed or tampered V5 knowledge image.';

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (v: unknown) => boolean }
).isError;
const BRAND_STRUCTURED_CLONE =
  typeof structuredClone === 'function' ? structuredClone : undefined;
const BRAND_WEAK_PROBE = {};
const BRAND_NOOP = (): void => {};

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
          binding?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    const builtin = proc?.getBuiltinModule?.('node:util/types');
    if (builtin) return builtin;
    const binding = proc?.binding?.('util');
    if (binding) return binding;
  } catch {
    // Browser / React Native / non-Node host
  }
  return undefined;
})();

const BRAND_REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const BRAND_AB_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const BRAND_SAB_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BRAND_URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;

const BRAND_SLOT_METHODS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [Promise.prototype.then, [BRAND_NOOP, BRAND_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([[FinalizationRegistry.prototype.unregister, [BRAND_WEAK_PROBE]]] as Array<[Function, unknown[]]>)
    : []),
];

const BRAND_IS_NATIVE_ERROR: ((v: unknown) => boolean) | undefined =
  BRAND_ERROR_IS_ERROR ??
  (NODE_UTIL_TYPES?.isNativeError
    ? (v: unknown) => Boolean(NODE_UTIL_TYPES.isNativeError?.(v))
    : undefined);

function hasErrorIntrinsicBrand(value: object): boolean {
  if (value instanceof Error) return true;
  if (BRAND_IS_NATIVE_ERROR) return BRAND_IS_NATIVE_ERROR(value);
  if (
    BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) === '[object Error]'
  ) {
    return true;
  }
  if (BRAND_STRUCTURED_CLONE) {
    const descs = Object.getOwnPropertyDescriptors(value);
    let hasAccessor = false;
    for (const k of Reflect.ownKeys(descs)) {
      const d = (descs as Record<PropertyKey, PropertyDescriptor>)[k];
      if (d && (typeof d.get === 'function' || typeof d.set === 'function')) {
        hasAccessor = true;
        break;
      }
    }
    if (!hasAccessor) {
      try {
        if (BRAND_STRUCTURED_CLONE(value) instanceof Error) return true;
      } catch {
        // Uncloneable own property; fall through
      }
    }
  }
  return false;
}

function hasExoticOrBuiltinBrand(value: object): boolean {
  if (
    value === RegExp.prototype ||
    value === Date.prototype ||
    value === Map.prototype ||
    value === Set.prototype ||
    value === WeakMap.prototype ||
    value === WeakSet.prototype ||
    value === Promise.prototype ||
    value === Error.prototype ||
    value === ArrayBuffer.prototype
  ) {
    return true;
  }
  if (hasErrorIntrinsicBrand(value)) return true;
  if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
  if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
  for (const [fn, args] of BRAND_SLOT_METHODS) {
    try {
      BRAND_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  for (const getter of [
    BRAND_REGEXP_SOURCE,
    BRAND_AB_LEN,
    BRAND_SAB_LEN,
    BRAND_URL_HREF,
  ]) {
    if (!getter) continue;
    try {
      BRAND_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  const rawTag = BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []);
  if (rawTag !== '[object Object]') return true;
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = BRAND_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    Reflect.ownKeys(value);
    return !hasExoticOrBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readRequiredOwn(record: object, key: PropertyKey): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new Error(IMAGE_ERROR);
  }
  if (!desc) {
    throw new Error(IMAGE_ERROR);
  }
  if (hasOwn(desc, 'value')) {
    return desc.value;
  }
  if (typeof desc.get === 'function') {
    try {
      return Reflect.apply(desc.get, record, []);
    } catch {
      throw new Error(IMAGE_ERROR);
    }
  }
  return undefined;
}

function readOptionalOwn(
  record: object,
  key: PropertyKey
): { present: false; value: undefined } | { present: true; value: unknown } {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new Error(IMAGE_ERROR);
  }
  if (!desc) {
    return { present: false, value: undefined };
  }
  if (hasOwn(desc, 'value')) {
    return { present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return { present: true, value: Reflect.apply(desc.get, record, []) };
    } catch {
      throw new Error(IMAGE_ERROR);
    }
  }
  return { present: true, value: undefined };
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') {
    return false;
  }
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      return ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true;
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (!ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBufferLike(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    typeof SharedArrayBuffer === 'undefined'
  ) {
    return false;
  }
  if (!SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(value: unknown, allowEmpty: boolean): Uint8Array {
  if (!isUint8ArrayLike(value)) throw new Error(IMAGE_ERROR);
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(IMAGE_ERROR);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (!allowEmpty && byteLength === 0) throw new Error(IMAGE_ERROR);
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error(IMAGE_ERROR);
  }
}

function trySnapshotBinaryInput(input: unknown): Uint8Array | null {
  if (isUint8ArrayLike(input)) {
    return snapshotUint8Array(input, false);
  }
  if (isArrayBufferLike(input)) {
    try {
      if (isDetachedArrayBuffer(input)) throw new Error(IMAGE_ERROR);
      const view = new Uint8Array(input);
      if (view.byteLength === 0) throw new Error(IMAGE_ERROR);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      throw new Error(IMAGE_ERROR);
    }
  }
  if (isSharedArrayBufferLike(input)) {
    try {
      const view = new Uint8Array(input);
      if (view.byteLength === 0) throw new Error(IMAGE_ERROR);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      throw new Error(IMAGE_ERROR);
    }
  }
  return null;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function canonicalCborEqual(candidate: unknown, expected: unknown): boolean {
  try {
    const candBytes = canonicalCbor(candidate as CborValue);
    const expBytes = canonicalCbor(expected as CborValue);
    return bytesEqual(candBytes, expBytes);
  } catch {
    return false;
  }
}

export function createKnowledgeQueryIndexV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeQueryIndexV1 {
  return createKnowledgeQueryIndexFromImage(asImage(input));
}

export function verifyKnowledgeQueryIndexV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  index: KnowledgeQueryIndexV1
): void {
  verifyMountedKnowledgeQueryIndexV5(asImage(input), index);
}

export function queryIndexFromKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeQueryIndexV1 | undefined {
  return queryIndexFromMountedImage(asImage(input));
}

function asImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  try {
    return asImageInner(input);
  } catch (err) {
    if (err instanceof Error && err.message === IMAGE_ERROR) {
      throw err;
    }
    throw new Error(IMAGE_ERROR);
  }
}

function asImageInner(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const binary = trySnapshotBinaryInput(input);
  if (binary !== null) {
    return mountKnowledgeImageV5(binary);
  }
  if (!isPlainObject(input)) {
    throw new Error(IMAGE_ERROR);
  }
  const record = input as unknown as Record<string, unknown>;
  const rawBytes = readRequiredOwn(record, 'bytes');
  const stateRoot = readRequiredOwn(record, 'stateRoot');
  const rawObjects = readRequiredOwn(record, 'objects');
  const commitDigestOpt = readOptionalOwn(record, 'commitDigest');
  const hasCommitDigest = commitDigestOpt.present;
  const commitDigest = commitDigestOpt.value;
  const segmentsOpt = readOptionalOwn(record, 'segments');
  const hasSegments = segmentsOpt.present;
  const rawSegments = segmentsOpt.value;
  const activeSuperblockOpt = readOptionalOwn(record, 'activeSuperblock');
  const hasActiveSuperblock = activeSuperblockOpt.present;
  const activeSuperblock = activeSuperblockOpt.value;
  const commitOpt = readOptionalOwn(record, 'commit');
  const hasCommit = commitOpt.present;
  const rawCommit = commitOpt.value;
  const eventsOpt = readOptionalOwn(record, 'events');
  const hasEvents = eventsOpt.present;
  const rawEvents = eventsOpt.value;

  const bytesCopy = snapshotUint8Array(rawBytes, false);
  const mounted = mountKnowledgeImageV5(bytesCopy);
  if (
    stateRoot !== mounted.stateRoot ||
    (hasCommitDigest && commitDigest !== mounted.commitDigest) ||
    (hasActiveSuperblock && activeSuperblock !== mounted.activeSuperblock) ||
    !Array.isArray(rawObjects) ||
    rawObjects.length !== mounted.objects.length
  ) {
    throw new Error(IMAGE_ERROR);
  }
  for (let i = 0; i < mounted.objects.length; i += 1) {
    if (
      rawObjects.length !== mounted.objects.length ||
      !hasOwn(rawObjects, i)
    ) {
      throw new Error(IMAGE_ERROR);
    }
    const candidate: unknown = rawObjects[i];
    if (rawObjects.length !== mounted.objects.length) {
      throw new Error(IMAGE_ERROR);
    }
    const expected = mounted.objects[i];
    if (!isPlainObject(candidate)) {
      throw new Error(IMAGE_ERROR);
    }
    const obj = candidate as Record<string, unknown>;
    const candId = readRequiredOwn(obj, 'id');
    const candKind = readRequiredOwn(obj, 'kind');
    if (candId !== expected.id || candKind !== expected.kind) {
      throw new Error(IMAGE_ERROR);
    }
    const rawObjBytes = readRequiredOwn(obj, 'bytes');
    const candMeta = readRequiredOwn(obj, 'meta');
    const candBytes = snapshotUint8Array(rawObjBytes, true);
    if (!bytesEqual(candBytes, expected.bytes)) {
      throw new Error(IMAGE_ERROR);
    }
    if (!isPlainObject(candMeta)) {
      throw new Error(IMAGE_ERROR);
    }
    if (!canonicalCborEqual(candMeta, expected.meta)) {
      throw new Error(IMAGE_ERROR);
    }
  }
  if (rawObjects.length !== mounted.objects.length) {
    throw new Error(IMAGE_ERROR);
  }
  if (hasSegments) {
    if (
      !Array.isArray(rawSegments) ||
      rawSegments.length !== mounted.segments.length
    ) {
      throw new Error(IMAGE_ERROR);
    }
    for (let i = 0; i < mounted.segments.length; i += 1) {
      if (
        rawSegments.length !== mounted.segments.length ||
        !hasOwn(rawSegments, i)
      ) {
        throw new Error(IMAGE_ERROR);
      }
      const candidate: unknown = rawSegments[i];
      if (rawSegments.length !== mounted.segments.length) {
        throw new Error(IMAGE_ERROR);
      }
      const expected = mounted.segments[i];
      if (!isPlainObject(candidate)) {
        throw new Error(IMAGE_ERROR);
      }
      const seg = candidate as Record<string, unknown>;
      const segKind = hasOwn(seg, 'kind') ? seg.kind : undefined;
      const segOffset = hasOwn(seg, 'offset') ? seg.offset : undefined;
      const segLength = hasOwn(seg, 'length') ? seg.length : undefined;
      const segDigest = hasOwn(seg, 'digest') ? seg.digest : undefined;
      const segSchema = hasOwn(seg, 'schema') ? seg.schema : undefined;
      const segFlags = hasOwn(seg, 'flags') ? seg.flags : undefined;
      const segPayloadLength = hasOwn(seg, 'payloadLength')
        ? seg.payloadLength
        : undefined;
      if (
        segKind !== expected.kind ||
        segOffset !== expected.offset ||
        segLength !== expected.length ||
        segDigest !== expected.digest ||
        segSchema !== expected.schema ||
        segFlags !== expected.flags ||
        segPayloadLength !== expected.payloadLength
      ) {
        throw new Error(IMAGE_ERROR);
      }
    }
    if (rawSegments.length !== mounted.segments.length) {
      throw new Error(IMAGE_ERROR);
    }
  }
  if (hasCommit) {
    if (
      !isPlainObject(rawCommit) ||
      !canonicalCborEqual(rawCommit, mounted.commit)
    ) {
      throw new Error(IMAGE_ERROR);
    }
  }
  if (hasEvents) {
    if (
      !Array.isArray(rawEvents) ||
      rawEvents.length !== mounted.events.length
    ) {
      throw new Error(IMAGE_ERROR);
    }
    for (let i = 0; i < mounted.events.length; i += 1) {
      if (rawEvents.length !== mounted.events.length || !hasOwn(rawEvents, i)) {
        throw new Error(IMAGE_ERROR);
      }
      const candidate: unknown = rawEvents[i];
      if (rawEvents.length !== mounted.events.length) {
        throw new Error(IMAGE_ERROR);
      }
      if (
        !isPlainObject(candidate) ||
        !canonicalCborEqual(candidate, mounted.events[i])
      ) {
        throw new Error(IMAGE_ERROR);
      }
    }
    if (rawEvents.length !== mounted.events.length) {
      throw new Error(IMAGE_ERROR);
    }
  }
  return mounted;
}
