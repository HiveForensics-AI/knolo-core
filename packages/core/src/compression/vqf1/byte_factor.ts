import { sha256Hex } from '../../utils/sha256.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
  type VqfTableLimits,
} from './table_utils.js';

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

function copyNonDetachedUint8ArrayBounded(
  value: unknown,
  remainingBytes: number
): Uint8Array | null {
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
    if (byteLength > remainingBytes) return null;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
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
  if (target.length > source.length) return undefined;
  outer: for (
    let offset = 0;
    offset <= source.length - target.length;
    offset++
  ) {
    for (let i = 0; i < target.length; i++) {
      if (source[offset + i] !== target[i]) continue outer;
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
    const limits = tableLimits(options);
    const hash = options.candidateHash ?? sha256Hex;
    const candidates = new Map<string, Uint8Array[]>();
    const references: Uint8Array[] = [];
    const unique: Uint8Array[] = [];
    let logicalBytes = 0;
    for (const inputBytes of input) {
      if (references.length >= limits.maxEntries)
        throw new RangeError('VQF blobs exceed the entry limit.');
      // Own bytes via internal slots before retaining; Buffer inputs must not alias their source.
      const bytes = copyNonDetachedUint8ArrayBounded(
        inputBytes,
        limits.maxBytes - logicalBytes
      );
      if (!bytes) throw new RangeError('VQF blobs exceed the byte limit.');
      logicalBytes += bytes.length;
      const key = hash(options.candidateHash ? bytes.slice() : bytes);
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
    checkOrdinal(ordinal, this.count);
    return this.blobs[ordinal].slice();
  }
}
