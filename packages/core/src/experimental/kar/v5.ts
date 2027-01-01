import {
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../../knowledge_image_v5.js';
import { getTextDecoder } from '../../utils/utf8.js';
import { prepareImage, type PreparedImage } from './graph.js';
import { KarError } from './types.js';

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

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function ownField(obj: object, key: string): unknown {
  return hasOwn(obj, key) ? (obj as Record<string, unknown>)[key] : undefined;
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
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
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
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  if (isRealSharedArrayBuffer(value)) {
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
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
  if (
    image &&
    typeof image === 'object' &&
    !Array.isArray(image) &&
    !ArrayBuffer.isView(image) &&
    typeof ownField(image, 'stateRoot') === 'string' &&
    typeof ownField(image, 'commitDigest') === 'string' &&
    ownField(image, 'commit') !== undefined &&
    Array.isArray(ownField(image, 'objects'))
  ) {
    const mountedBytes = copyNonDetachedUint8Array(ownField(image, 'bytes'));
    if (mountedBytes !== null) return mountedBytes;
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
    const message = error instanceof Error ? error.message : String(error);
    throw new KarError('KAR_IMAGE_REJECTED', message);
  }
}

export function projectKnowledgeImage(
  image: KnowledgeImageV5
): ProjectedKnowledgeImage {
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
  const evidence = image.objects.map((object) => {
    const text = decoder.decode(object.bytes);
    const source = objectSource(object);
    const row: {
      id: string;
      text: string;
      source?: string;
      metadata: Record<string, unknown>;
    } = {
      id: object.id,
      text,
      metadata: { kind: object.kind, meta: jsonMetadata(object.meta) },
    };
    if (source !== undefined) row.source = source;
    objects.set(object.id, row);
    return { id: object.id, text };
  });
  const prepared = prepareImage({ version: 1, evidence });
  if (!prepared)
    throw new KarError(
      'KAR_IMAGE_REJECTED',
      'The mounted image did not project to a KAR evidence image.'
    );
  return {
    ...prepared,
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    objects,
  };
}

/**
 * An evaluation is JSON. CBOR integers decode as bigint and byte strings as
 * Uint8Array, so project both to the JSON that Python and Rust emit.
 */
function jsonMetadata(value: unknown): unknown {
  if (typeof value === 'bigint') {
    // A JSON number past the safe range loses digits, so send it as text.
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : value.toString();
  }
  if (value instanceof Uint8Array) return { ...value };
  if (Array.isArray(value)) return value.map(jsonMetadata);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, jsonMetadata(item)])
    );
  }
  return value;
}

function objectSource(object: KnowledgeObjectV1): string | undefined {
  const source =
    object.meta && typeof object.meta === 'object'
      ? ownField(object.meta, 'source')
      : undefined;
  if (typeof source === 'string' && source.length > 0) return source;
  return object.kind;
}
