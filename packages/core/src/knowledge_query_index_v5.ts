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
  const binary = trySnapshotBinaryInput(input);
  if (binary !== null) {
    return mountKnowledgeImageV5(binary);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(IMAGE_ERROR);
  }
  const record = input as unknown as Record<string, unknown>;
  if (
    !hasOwn(record, 'bytes') ||
    !hasOwn(record, 'stateRoot') ||
    !hasOwn(record, 'objects')
  ) {
    throw new Error(IMAGE_ERROR);
  }
  const rawBytes = record.bytes;
  const stateRoot = record.stateRoot;
  const rawObjects = record.objects;
  const hasCommitDigest = hasOwn(record, 'commitDigest');
  const commitDigest = hasCommitDigest ? record.commitDigest : undefined;
  const hasSegments = hasOwn(record, 'segments');
  const rawSegments = hasSegments ? record.segments : undefined;
  const hasActiveSuperblock = hasOwn(record, 'activeSuperblock');
  const activeSuperblock = hasActiveSuperblock
    ? record.activeSuperblock
    : undefined;
  const hasCommit = hasOwn(record, 'commit');
  const rawCommit = hasCommit ? record.commit : undefined;
  const hasEvents = hasOwn(record, 'events');
  const rawEvents = hasEvents ? record.events : undefined;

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
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate)
    ) {
      throw new Error(IMAGE_ERROR);
    }
    const obj = candidate as Record<string, unknown>;
    const candId = hasOwn(obj, 'id') ? obj.id : undefined;
    const candKind = hasOwn(obj, 'kind') ? obj.kind : undefined;
    if (candId !== expected.id || candKind !== expected.kind) {
      throw new Error(IMAGE_ERROR);
    }
    if (!hasOwn(obj, 'bytes') || !hasOwn(obj, 'meta')) {
      throw new Error(IMAGE_ERROR);
    }
    const candBytes = snapshotUint8Array(obj.bytes, true);
    if (!bytesEqual(candBytes, expected.bytes)) {
      throw new Error(IMAGE_ERROR);
    }
    const candMeta = obj.meta;
    if (!candMeta || typeof candMeta !== 'object' || Array.isArray(candMeta)) {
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
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        Array.isArray(candidate)
      ) {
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
      !rawCommit ||
      typeof rawCommit !== 'object' ||
      Array.isArray(rawCommit) ||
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
        !candidate ||
        typeof candidate !== 'object' ||
        Array.isArray(candidate) ||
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
