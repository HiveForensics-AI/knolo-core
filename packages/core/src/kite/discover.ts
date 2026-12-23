import { CortexError } from '../cortex/errors.js';
import { resolveCortexPolicy } from '../cortex/policy.js';
import {
  mountCortexImage,
  retrieveHits,
  type CortexMounted,
} from '../cortex/retrieve.js';
import { KiteError } from './errors.js';
import type { KiteObligation, KiteRetrieval } from './types.js';

const RETRIEVAL_POLICY = resolveCortexPolicy({
  maxRounds: 1,
  maxCandidatesPerRound: 20,
});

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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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

function snapshotBinaryImage(image: unknown): Uint8Array {
  if (isUint8ArrayLike(image)) {
    try {
      const backingBuffer = TYPED_ARRAY_BUFFER_GETTER
        ? (TYPED_ARRAY_BUFFER_GETTER.call(image) as ArrayBufferLike)
        : image.buffer;
      if (isDetachedArrayBuffer(backingBuffer)) {
        throw new KiteError(
          'KITE_IMAGE_INVALID',
          'KITE image buffer is detached.',
          'image'
        );
      }
      const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
        ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(image))
        : image.byteOffset;
      const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
        ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(image))
        : image.byteLength;
      const slice = new Uint8Array(backingBuffer, byteOffset, byteLength);
      const copy = new Uint8Array(byteLength);
      copy.set(slice);
      return copy;
    } catch (error) {
      if (error instanceof KiteError) throw error;
      const message =
        error instanceof Error
          ? error.message
          : 'KITE image bytes could not be read.';
      throw new KiteError('KITE_IMAGE_INVALID', message, 'image', error);
    }
  }
  if (isArrayBufferLike(image)) {
    try {
      if (isDetachedArrayBuffer(image)) {
        throw new KiteError(
          'KITE_IMAGE_INVALID',
          'KITE image buffer is detached.',
          'image'
        );
      }
      const view = new Uint8Array(image);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch (error) {
      if (error instanceof KiteError) throw error;
      const message =
        error instanceof Error
          ? error.message
          : 'KITE image buffer could not be read.';
      throw new KiteError('KITE_IMAGE_INVALID', message, 'image', error);
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'KITE image input must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}

/**
 * One bounded V5 chunk search for one obligation.
 * A retrieval without an obligation id is a failure.
 */
export function namedRetrieval(
  obligationId: string,
  query: string,
  normalizedQuery: string,
  hitIds: readonly string[]
): KiteRetrieval {
  if (typeof obligationId !== 'string' || obligationId.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must name an obligation.',
      'obligationId'
    );
  }
  if (typeof query !== 'string' || query.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty query.',
      'query'
    );
  }
  if (
    typeof normalizedQuery !== 'string' ||
    normalizedQuery.trim().length === 0
  ) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty normalized query.',
      'normalizedQuery'
    );
  }
  if (!Array.isArray(hitIds)) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list must be an array of non-empty strings.',
      'hitIds'
    );
  }
  const length = hitIds.length;
  const copied: string[] = [];
  for (let i = 0; i < length; i += 1) {
    if (hitIds.length !== length) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list length changed during validation.',
        'hitIds'
      );
    }
    if (!hasOwn(hitIds, i)) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must contain only non-empty strings.',
        'hitIds'
      );
    }
    const entry: unknown = hitIds[i];
    if (hitIds.length !== length) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list length changed during validation.',
        'hitIds'
      );
    }
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must contain only non-empty strings.',
        'hitIds'
      );
    }
    copied.push(entry);
  }
  if (hitIds.length !== length) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list length changed during validation.',
      'hitIds'
    );
  }
  return {
    obligationId,
    query,
    normalizedQuery,
    hitIds: copied,
  };
}

export async function discoverObligation(
  mounted: CortexMounted,
  obligation: KiteObligation
): Promise<{ hitIds: string[]; sources: string[]; retrieval: KiteRetrieval }> {
  if (!mounted || typeof mounted !== 'object' || Array.isArray(mounted)) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const mountedRecord = mounted as unknown as Record<string, unknown>;
  const v5 = hasOwn(mountedRecord, 'v5') ? mountedRecord.v5 : undefined;
  if (!v5 || typeof v5 !== 'object' || Array.isArray(v5)) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const v5Mounted = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(v5Mounted, 'v5', {
    value: v5,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(v5Mounted, 'pack', {
    value: undefined,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  for (const field of ['image', 'bytes', 'ids', 'byId'] as const) {
    if (hasOwn(mountedRecord, field)) {
      Object.defineProperty(v5Mounted, field, {
        value: mountedRecord[field],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  if (
    !obligation ||
    typeof obligation !== 'object' ||
    Array.isArray(obligation)
  ) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation must be an object with own id and term.',
      'obligation'
    );
  }
  const obligationRecord = obligation as unknown as Record<string, unknown>;
  const id = hasOwn(obligationRecord, 'id') ? obligationRecord.id : undefined;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation id must be a non-empty string.',
      'obligation.id'
    );
  }
  const term = hasOwn(obligationRecord, 'term')
    ? obligationRecord.term
    : undefined;
  if (typeof term !== 'string' || term.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation term must be a non-empty string.',
      'obligation.term'
    );
  }

  let retrieved;
  try {
    retrieved = await retrieveHits(
      v5Mounted as unknown as CortexMounted,
      RETRIEVAL_POLICY,
      term,
      undefined
    );
  } catch (error) {
    if (error instanceof KiteError) throw error;
    if (
      error instanceof CortexError &&
      (error.code === 'CORTEX_POLICY_INVALID' ||
        error.code === 'CORTEX_EVIDENCE_UNBOUND')
    ) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        error.message,
        error.path ?? 'query',
        error
      );
    }
    const message =
      error instanceof Error ? error.message : 'Obligation retrieval failed.';
    throw new KiteError('KITE_IMAGE_INVALID', message, 'image', error);
  }

  const hitIds = retrieved.hits.map((hit) => hit.id);
  const sources = [
    ...new Set(
      retrieved.hits.flatMap((hit) => (hit.source ? [hit.source] : []))
    ),
  ].sort();
  return {
    hitIds,
    sources,
    retrieval: namedRetrieval(id, term, retrieved.normalizedQuery, hitIds),
  };
}

export function mountKiteImage(image: Uint8Array | ArrayBuffer): CortexMounted {
  const bytes = snapshotBinaryImage(image);
  try {
    const mounted = mountCortexImage(bytes);
    if (!mounted.v5) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'KITE phase 1 reads a V5 Knowledge Image.',
        'image'
      );
    }
    return mounted;
  } catch (error) {
    if (error instanceof KiteError) throw error;
    const message =
      error instanceof Error ? error.message : 'Image is invalid.';
    throw new KiteError('KITE_IMAGE_INVALID', message, 'image', error);
  }
}
