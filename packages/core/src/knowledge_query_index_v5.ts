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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as
  Function | undefined;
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

type HostTypeCheck = (v: unknown) => boolean;
type BrandProbe = [Function | undefined, unknown[]];

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_WEAK_PROBE: object = {};
const BRAND_NOOP = (): void => {};
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS_CACHE = WeakSet.prototype.has;
const WEAK_SET_ADD_CACHE = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

const NODE_UTIL_TYPES: Record<string, HostTypeCheck> | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (
            id: string
          ) =>
            | Record<string, HostTypeCheck>
            | { types?: Record<string, HostTypeCheck> }
            | undefined;
        };
      }
    ).process;
    const direct = proc?.getBuiltinModule?.('node:util/types') as
      Record<string, HostTypeCheck> | undefined;
    if (direct && typeof direct.isDate === 'function') return direct;
    const utilMod = proc?.getBuiltinModule?.('node:util') as
      { types?: Record<string, HostTypeCheck> } | undefined;
    if (utilMod?.types && typeof utilMod.types.isDate === 'function') {
      return utilMod.types;
    }
  } catch {
    // Browser / React Native / non-Node host
  }
  return undefined;
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = NODE_UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => NODE_UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof NODE_UTIL_TYPES?.isPromise === 'function'
    ? NODE_UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof NODE_UTIL_TYPES?.isProxy === 'function'
    ? NODE_UTIL_TYPES.isProxy
    : undefined;

function getterOf(
  proto: object | undefined,
  key: string
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const ARR_ITER_NEXT = [][Symbol.iterator]().next as Function | undefined;
const STR_ITER_NEXT = ''[Symbol.iterator]().next as Function | undefined;
const RE_STR_ITER_NEXT = ''.matchAll(/a/g).next as Function | undefined;
const MAP_ITER_NEXT = new Map()[Symbol.iterator]().next as Function | undefined;
const SET_ITER_NEXT = new Set()[Symbol.iterator]().next as Function | undefined;
const GEN_RETURN = (function* () {})().return as Function | undefined;

const EVENT_TARGET_BRAND_SYMBOL: symbol | undefined = (() => {
  try {
    if (typeof EventTarget === 'function') {
      return Object.getOwnPropertySymbols(new EventTarget())[0];
    }
  } catch {
    // Host without EventTarget
  }
  return undefined;
})();

const ALWAYS_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [BRAND_WEAK_PROBE],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['', null],
  ],
  [
    typeof Event === 'function' ? getterOf(Event.prototype, 'type') : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? getterOf(ReadableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? getterOf(TextEncoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? getterOf(TextDecoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof DOMException === 'function'
      ? getterOf(DOMException.prototype, 'name')
      : undefined,
    [],
  ],
  [ARR_ITER_NEXT, []],
  [STR_ITER_NEXT, []],
  [RE_STR_ITER_NEXT, []],
];

const FALLBACK_ITER_PROBES: BrandProbe[] = [
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

const FALLBACK_PROBES: BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [PROMISE_THEN, [BRAND_NOOP, BRAND_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [getterOf(DataView.prototype, 'byteLength'), []],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      BRAND_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  return false;
}

function withSuppressedStackTrace(fn: () => boolean): boolean {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!desc?.writable) return fn();
  const target = Error as { stackTraceLimit?: unknown };
  const prev = desc.value;
  target.stackTraceLimit = 0;
  try {
    return fn();
  } finally {
    target.stackTraceLimit = prev;
  }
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
  const canCache = Boolean(HOST_IS_PROXY && !HOST_IS_PROXY(value));
  if (canCache && WEAK_SET_HAS_CACHE.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            BRAND_REFLECT_APPLY(PROMISE_THEN, value, [BRAND_NOOP, BRAND_NOOP]);
          } catch {
            // Ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  }
  if (
    EVENT_TARGET_BRAND_SYMBOL !== undefined &&
    hasOwn(value, EVENT_TARGET_BRAND_SYMBOL)
  ) {
    return true;
  }
  const matchedProbe = withSuppressedStackTrace(() => {
    if (HOST_BRAND_CHECKS.length === 0) {
      if (value instanceof Error) return true;
      if (matchesProbeList(value, FALLBACK_PROBES)) return true;
      if (matchesProbeList(value, FALLBACK_ITER_PROBES)) return true;
    }
    return matchesProbeList(value, ALWAYS_PROBES);
  });
  if (matchedProbe) return true;
  if (canCache) {
    WEAK_SET_ADD_CACHE.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = BRAND_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (
      BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) !== '[object Object]'
    ) {
      return false;
    }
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
      return Reflect.apply(ARRAY_BUFFER_DETACHED_GETTER, buffer, []) === true;
    } catch {
      // Non-ArrayBuffer (e.g. SharedArrayBuffer); fall through to view probe.
    }
  }
  try {
    new Uint8Array(buffer as ArrayBufferLike, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!TYPED_ARRAY_TAG_GETTER) return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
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
    if (TYPED_ARRAY_COPY_WITHIN) {
      Reflect.apply(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(IMAGE_ERROR);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value)
      : value.byteLength;
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      !Number.isSafeInteger(byteOffset) ||
      !Number.isSafeInteger(byteLength) ||
      byteOffset < 0 ||
      byteLength < 0 ||
      Object.is(byteOffset, -0) ||
      Object.is(byteLength, -0)
    ) {
      throw new Error(IMAGE_ERROR);
    }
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
    let isImageError = false;
    try {
      isImageError = err instanceof Error && err.message === IMAGE_ERROR;
    } catch {
      isImageError = false;
    }
    if (isImageError) {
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
    !Object.is(stateRoot, mounted.stateRoot) ||
    (hasCommitDigest && !Object.is(commitDigest, mounted.commitDigest)) ||
    (hasActiveSuperblock &&
      !Object.is(activeSuperblock, mounted.activeSuperblock)) ||
    !safeIsArray(rawObjects) ||
    !Object.is(rawObjects.length, mounted.objects.length)
  ) {
    throw new Error(IMAGE_ERROR);
  }
  for (let i = 0; i < mounted.objects.length; i += 1) {
    if (
      !Object.is(rawObjects.length, mounted.objects.length) ||
      !hasOwn(rawObjects, i)
    ) {
      throw new Error(IMAGE_ERROR);
    }
    const candidate: unknown = rawObjects[i];
    if (!Object.is(rawObjects.length, mounted.objects.length)) {
      throw new Error(IMAGE_ERROR);
    }
    const expected = mounted.objects[i];
    if (!isPlainObject(candidate)) {
      throw new Error(IMAGE_ERROR);
    }
    const obj = candidate as Record<string, unknown>;
    const candId = readRequiredOwn(obj, 'id');
    const candKind = readRequiredOwn(obj, 'kind');
    if (
      !Object.is(candId, expected.id) ||
      !Object.is(candKind, expected.kind)
    ) {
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
  if (!Object.is(rawObjects.length, mounted.objects.length)) {
    throw new Error(IMAGE_ERROR);
  }
  if (hasSegments) {
    if (
      !safeIsArray(rawSegments) ||
      !Object.is(rawSegments.length, mounted.segments.length)
    ) {
      throw new Error(IMAGE_ERROR);
    }
    for (let i = 0; i < mounted.segments.length; i += 1) {
      if (
        !Object.is(rawSegments.length, mounted.segments.length) ||
        !hasOwn(rawSegments, i)
      ) {
        throw new Error(IMAGE_ERROR);
      }
      const candidate: unknown = rawSegments[i];
      if (!Object.is(rawSegments.length, mounted.segments.length)) {
        throw new Error(IMAGE_ERROR);
      }
      const expected = mounted.segments[i];
      if (!isPlainObject(candidate)) {
        throw new Error(IMAGE_ERROR);
      }
      const seg = candidate as Record<string, unknown>;
      const segKind = readOptionalOwn(seg, 'kind').value;
      const segOffset = readOptionalOwn(seg, 'offset').value;
      const segLength = readOptionalOwn(seg, 'length').value;
      const segDigest = readOptionalOwn(seg, 'digest').value;
      const segSchema = readOptionalOwn(seg, 'schema').value;
      const segFlags = readOptionalOwn(seg, 'flags').value;
      const segPayloadLength = readOptionalOwn(seg, 'payloadLength').value;
      if (
        !Object.is(segKind, expected.kind) ||
        !Object.is(segOffset, expected.offset) ||
        !Object.is(segLength, expected.length) ||
        !Object.is(segDigest, expected.digest) ||
        !Object.is(segSchema, expected.schema) ||
        !Object.is(segFlags, expected.flags) ||
        !Object.is(segPayloadLength, expected.payloadLength)
      ) {
        throw new Error(IMAGE_ERROR);
      }
    }
    if (!Object.is(rawSegments.length, mounted.segments.length)) {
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
      !safeIsArray(rawEvents) ||
      !Object.is(rawEvents.length, mounted.events.length)
    ) {
      throw new Error(IMAGE_ERROR);
    }
    for (let i = 0; i < mounted.events.length; i += 1) {
      if (
        !Object.is(rawEvents.length, mounted.events.length) ||
        !hasOwn(rawEvents, i)
      ) {
        throw new Error(IMAGE_ERROR);
      }
      const candidate: unknown = rawEvents[i];
      if (!Object.is(rawEvents.length, mounted.events.length)) {
        throw new Error(IMAGE_ERROR);
      }
      if (
        !isPlainObject(candidate) ||
        !canonicalCborEqual(candidate, mounted.events[i])
      ) {
        throw new Error(IMAGE_ERROR);
      }
    }
    if (!Object.is(rawEvents.length, mounted.events.length)) {
      throw new Error(IMAGE_ERROR);
    }
  }
  return mounted;
}
