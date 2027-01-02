import {
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../../knowledge_image_v5.js';
import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { getTextDecoder } from '../../utils/utf8.js';
import { prepareImage, type PreparedImage } from './graph.js';
import { KarError } from './types.js';

const MAX_META_DEPTH = 64;
const MAX_META_ARRAY_LEN = 100_000;
const MAX_META_NODES = 100_000;
const MAX_IMAGE_OBJECTS = 100_000;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING = Symbol.prototype.toString;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

const IS_GENERATOR_OBJECT: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isGeneratorObject?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn =
      host.process?.getBuiltinModule?.('node:util/types')?.isGeneratorObject;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

type WebProbe = [Function | undefined, unknown[]];

const WEB_PROBES: WebProbe[] = [
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
];
const CLEARED_WEB_SLOTS = new WeakSet<object>();

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function ownField(obj: object, key: string): unknown {
  return hasOwn(obj, key) ? (obj as Record<string, unknown>)[key] : undefined;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function probeWebSlots(value: object): boolean {
  for (let i = 0; i < WEB_PROBES.length; i += 1) {
    const [method, args] = WEB_PROBES[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this web built-in
    }
  }
  return false;
}

function hasWebBuiltInSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  let matched = false;
  if (limit?.writable) {
    const target = Error as { stackTraceLimit?: unknown };
    target.stackTraceLimit = 0;
    try {
      matched = probeWebSlots(value);
    } finally {
      target.stackTraceLimit = limit.value;
    }
  } else {
    matched = probeWebSlots(value);
  }
  if (!matched) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return matched;
}

function isPlainMetaRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (value instanceof Error) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (IS_GENERATOR_OBJECT && IS_GENERATOR_OBJECT(value)) return false;
    if (hasBuiltInSlot(value)) return false;
    if (hasWebBuiltInSlot(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown): string {
  const fallback = 'KAR image input could not be mounted.';
  if (typeof error === 'string') {
    return error.length > 0 ? error : fallback;
  }
  if (error !== null && typeof error === 'object') {
    try {
      if (error instanceof Error) {
        const msg = error.message;
        if (typeof msg === 'string' && msg.length > 0) return msg;
      }
    } catch {
      // fall through
    }
    try {
      const msg = ownField(error, 'message');
      if (typeof msg === 'string' && msg.length > 0) return msg;
    } catch {
      // fall through
    }
  }
  if (typeof error === 'symbol') {
    try {
      const sym = REFLECT_APPLY(SYMBOL_TO_STRING, error, []);
      return sym.length > 0 ? sym : fallback;
    } catch {
      return fallback;
    }
  }
  try {
    const str = String(error);
    return str.length > 0 ? str : fallback;
  } catch {
    return fallback;
  }
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    try {
      return Boolean(arrayBufferDetachedGetter.call(buffer));
    } catch {
      return true;
    }
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  try {
    if (!ArrayBuffer.isView(value)) return null;
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function copyBinaryBytes(value: unknown): Uint8Array | null {
  const u8 = copyNonDetachedUint8Array(value);
  if (u8 !== null) return u8;
  if (isRealArrayBuffer(value)) {
    if (isDetachedArrayBuffer(value)) return null;
    try {
      const view = new Uint8Array(value);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isRealSharedArrayBuffer(value)) {
    try {
      const view = new Uint8Array(value);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  return null;
}

export type KarImageInput = Uint8Array | ArrayBuffer | KnowledgeImageV5;

export type ProjectedKnowledgeImage = PreparedImage & {
  stateRoot: string;
  objectRoot: string;
  commitDigest: string;
  objects: Map<
    string,
    {
      id: string;
      text: string;
      source?: string;
      metadata: Record<string, unknown>;
    }
  >;
};

export function imageBytes(image: KarImageInput): Uint8Array {
  const direct = copyBinaryBytes(image);
  if (direct !== null) return direct;
  if (image && typeof image === 'object') {
    try {
      if (
        !ARRAY_IS_ARRAY(image) &&
        !ArrayBuffer.isView(image) &&
        typeof ownField(image, 'stateRoot') === 'string' &&
        typeof ownField(image, 'commitDigest') === 'string' &&
        ownField(image, 'commit') !== undefined &&
        ARRAY_IS_ARRAY(ownField(image, 'objects'))
      ) {
        const mountedBytes = copyNonDetachedUint8Array(
          ownField(image, 'bytes')
        );
        if (mountedBytes !== null) return mountedBytes;
      }
    } catch {
      // Fall through to structured KarError below.
    }
  }
  throw new KarError(
    'KAR_IMAGE_REJECTED',
    'KAR image input must be V5 bytes or a mounted V5 image.'
  );
}

/** Mount from the supplied bytes. A mounted object is remounted from its bytes. */
export function openKarImage(image: KarImageInput): KnowledgeImageV5 {
  try {
    return mountKnowledgeImageV5(imageBytes(image));
  } catch (error) {
    throw new KarError('KAR_IMAGE_REJECTED', safeErrorMessage(error));
  }
}

export function projectKnowledgeImage(
  image: KnowledgeImageV5
): ProjectedKnowledgeImage {
  if (!image || typeof image !== 'object' || safeIsArray(image)) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image input must be an object.'
    );
  }
  let stateRoot: unknown;
  let commitDigest: unknown;
  let commit: unknown;
  let rawObjects: unknown;
  let objectRoot: unknown;
  try {
    if (ArrayBuffer.isView(image)) {
      throw new TypeError('Image input must not be a binary view.');
    }
    stateRoot = ownField(image, 'stateRoot');
    commitDigest = ownField(image, 'commitDigest');
    commit = ownField(image, 'commit');
    rawObjects = ownField(image, 'objects');
    if (
      !commit ||
      typeof commit !== 'object' ||
      ARRAY_IS_ARRAY(commit) ||
      ArrayBuffer.isView(commit)
    ) {
      throw new TypeError('Image commit must be an object.');
    }
    objectRoot = ownField(commit, 'objectRoot');
  } catch {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image fields could not be read.'
    );
  }
  if (
    typeof stateRoot !== 'string' ||
    typeof commitDigest !== 'string' ||
    typeof objectRoot !== 'string'
  ) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image roots must be strings.'
    );
  }

  let objectsLen: unknown;
  try {
    if (!ARRAY_IS_ARRAY(rawObjects)) {
      throw new TypeError('Image objects must be an array.');
    }
    objectsLen = rawObjects.length;
  } catch {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image objects must be a readable array.'
    );
  }
  if (
    typeof objectsLen !== 'number' ||
    !Number.isSafeInteger(objectsLen) ||
    objectsLen < 0 ||
    Object.is(objectsLen, -0) ||
    objectsLen > MAX_IMAGE_OBJECTS
  ) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image objects length is invalid.'
    );
  }
  if (objectsLen > 0) {
    let hasFirst = false;
    let hasLast = false;
    try {
      hasFirst = hasOwn(rawObjects as object, 0);
      hasLast = hasOwn(rawObjects as object, objectsLen - 1);
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image objects array is unreadable.'
      );
    }
    if (!hasFirst || !hasLast) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image objects array must not be sparse.'
      );
    }
  }

  const decoder = getTextDecoder();
  const objects = new Map<
    string,
    {
      id: string;
      text: string;
      source?: string;
      metadata: Record<string, unknown>;
    }
  >();
  const evidence: Array<{ id: string; text: string }> = [];
  const arr = rawObjects as unknown[];

  for (let i = 0; i < objectsLen; i += 1) {
    let rawObject: unknown;
    try {
      if (!Object.is(arr.length, objectsLen)) {
        throw new TypeError('objects length changed');
      }
      if (!hasOwn(arr, i)) {
        throw new TypeError('sparse objects hole');
      }
      rawObject = arr[i];
      if (!Object.is(arr.length, objectsLen)) {
        throw new TypeError('objects length changed');
      }
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image objects array could not be read safely.'
      );
    }
    if (!rawObject || typeof rawObject !== 'object' || safeIsArray(rawObject)) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image object entry must be an object.'
      );
    }
    let id: unknown;
    let kind: unknown;
    let rawBytes: unknown;
    let rawMeta: unknown;
    try {
      id = ownField(rawObject, 'id');
      kind = ownField(rawObject, 'kind');
      rawBytes = ownField(rawObject, 'bytes');
      rawMeta = ownField(rawObject, 'meta');
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image object fields could not be read.'
      );
    }
    if (typeof id !== 'string' || typeof kind !== 'string') {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image object id and kind must be strings.'
      );
    }
    const copiedBytes = copyNonDetachedUint8Array(rawBytes);
    if (copiedBytes === null) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image object bytes must be a valid Uint8Array.'
      );
    }
    let text: string;
    try {
      text = decoder.decode(copiedBytes);
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Mounted V5 image object bytes could not be decoded as UTF-8.'
      );
    }
    const projectedMeta = jsonMetadata(rawMeta);
    const source = objectSourceFromProjected(
      projectedMeta,
      kind as KnowledgeObjectV1['kind']
    );
    const row: {
      id: string;
      text: string;
      source?: string;
      metadata: Record<string, unknown>;
    } = {
      id,
      text,
      metadata: { kind, meta: projectedMeta },
    };
    if (source !== undefined) row.source = source;
    objects.set(id, row);
    evidence.push({ id, text });
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image objects array length is unreadable.'
    );
  }
  if (!Object.is(endLen, objectsLen)) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Mounted V5 image objects array mutated during projection.'
    );
  }

  const prepared = prepareImage({ version: 1, evidence });
  if (!prepared)
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'The mounted image did not project to a KAR evidence image.'
    );
  return {
    ...prepared,
    stateRoot,
    objectRoot,
    commitDigest,
    objects,
  };
}

/**
 * An evaluation is JSON. CBOR integers decode as bigint and byte strings as
 * Uint8Array, so project both to the JSON that Python and Rust emit.
 */
function jsonMetadata(
  value: unknown,
  seen: Set<object> = new Set(),
  depth = 0,
  budget: { remaining: number } = { remaining: MAX_META_NODES }
): unknown {
  if (depth > MAX_META_DEPTH) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata exceeds maximum nesting depth.'
    );
  }
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata exceeds maximum size.'
    );
  }
  if (typeof value === 'bigint') return Number(value);
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata contains an unsupported non-JSON value.'
    );
  }

  let isView = false;
  try {
    isView = ArrayBuffer.isView(value);
  } catch {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata contains an unreadable value.'
    );
  }
  if (isView) {
    let tag: unknown;
    try {
      tag = typedArrayTagGetter?.call(value);
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata contains an unreadable binary view.'
      );
    }
    if (tag !== 'Uint8Array') {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata contains an unsupported binary view.'
      );
    }
    const copied = copyNonDetachedUint8Array(value);
    if (copied === null) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata contains a detached or unreadable Uint8Array.'
      );
    }
    if (copied.byteLength > MAX_META_ARRAY_LEN) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata byte array exceeds maximum length.'
      );
    }
    const out: Record<string, number> = {};
    for (let i = 0; i < copied.byteLength; i += 1) {
      out[i] = copied[i];
    }
    return out;
  }

  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata contains a revoked or unreadable proxy.'
    );
  }
  if (isArr) {
    let len: unknown;
    try {
      len = (value as unknown[]).length;
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata array length is unreadable.'
      );
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > MAX_META_ARRAY_LEN
    ) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata array length is invalid.'
      );
    }
    if (len > 0) {
      let hasFirst = false;
      let hasLast = false;
      try {
        hasFirst = hasOwn(value, 0);
        hasLast = hasOwn(value, len - 1);
      } catch {
        throw new KarError(
          'KAR_IMAGE_REJECTED',
          'Object metadata array is unreadable.'
        );
      }
      if (!hasFirst || !hasLast) {
        throw new KarError(
          'KAR_IMAGE_REJECTED',
          'Object metadata array must not contain sparse holes.'
        );
      }
    }
    if (seen.has(value)) {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata contains a circular reference.'
      );
    }
    seen.add(value);
    try {
      const out: unknown[] = [];
      const arr = value as unknown[];
      for (let i = 0; i < len; i += 1) {
        let item: unknown;
        try {
          if (!Object.is(arr.length, len)) {
            throw new TypeError('array length changed');
          }
          if (!hasOwn(arr, i)) {
            throw new TypeError('sparse hole');
          }
          item = arr[i];
          if (!Object.is(arr.length, len)) {
            throw new TypeError('array length changed');
          }
        } catch {
          throw new KarError(
            'KAR_IMAGE_REJECTED',
            'Object metadata array could not be read safely.'
          );
        }
        out.push(jsonMetadata(item, seen, depth + 1, budget));
      }
      let endLen: unknown;
      try {
        endLen = arr.length;
      } catch {
        throw new KarError(
          'KAR_IMAGE_REJECTED',
          'Object metadata array length is unreadable.'
        );
      }
      if (!Object.is(endLen, len)) {
        throw new KarError(
          'KAR_IMAGE_REJECTED',
          'Object metadata array mutated during projection.'
        );
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }

  if (!isPlainMetaRecord(value)) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata must contain only plain objects.'
    );
  }
  if (seen.has(value)) {
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'Object metadata contains a circular reference.'
    );
  }
  seen.add(value);
  try {
    let keys: string[];
    try {
      keys = OBJ_KEYS(value);
    } catch {
      throw new KarError(
        'KAR_IMAGE_REJECTED',
        'Object metadata keys could not be read.'
      );
    }
    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let item: unknown;
      try {
        if (!hasOwn(value, key)) {
          throw new TypeError('metadata key removed during traversal');
        }
        item = value[key];
      } catch {
        throw new KarError(
          'KAR_IMAGE_REJECTED',
          'Object metadata property could not be read.'
        );
      }
      OBJ_DEFINE_PROPERTY(out, key, {
        value: jsonMetadata(item, seen, depth + 1, budget),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function objectSourceFromProjected(
  projectedMeta: unknown,
  kind: KnowledgeObjectV1['kind']
): string | undefined {
  const source =
    projectedMeta &&
    typeof projectedMeta === 'object' &&
    !ARRAY_IS_ARRAY(projectedMeta)
      ? ownField(projectedMeta, 'source')
      : undefined;
  if (typeof source === 'string' && source.length > 0) return source;
  return kind;
}
