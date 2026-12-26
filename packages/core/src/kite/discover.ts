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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function hasInvalidUtf16(value: string): boolean {
  if (value.includes('\u0000')) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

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

function isSharedArrayBufferLike(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (!SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotBinaryImage(image: unknown): Uint8Array {
  if (isUint8ArrayLike(image)) {
    try {
      if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
        TYPED_ARRAY_COPY_WITHIN.call(image, 0, 0, 0);
      }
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
  if (isSharedArrayBufferLike(image)) {
    try {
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
  if (
    typeof obligationId !== 'string' ||
    obligationId.trim().length === 0 ||
    hasInvalidUtf16(obligationId)
  ) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must name an obligation.',
      'obligationId'
    );
  }
  if (
    typeof query !== 'string' ||
    query.trim().length === 0 ||
    hasInvalidUtf16(query)
  ) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty query.',
      'query'
    );
  }
  if (
    typeof normalizedQuery !== 'string' ||
    normalizedQuery.trim().length === 0 ||
    hasInvalidUtf16(normalizedQuery)
  ) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty normalized query.',
      'normalizedQuery'
    );
  }
  let isArr = false;
  let length = 0;
  try {
    isArr = Array.isArray(hitIds);
    if (isArr) {
      length = hitIds.length;
    }
  } catch (error) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list could not be read.',
      'hitIds',
      error
    );
  }
  if (!isArr || !Number.isSafeInteger(length) || length < 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list must be an array of non-empty strings.',
      'hitIds'
    );
  }
  const copied: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < length; i += 1) {
    let entry: unknown;
    try {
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
      entry = hitIds[i];
      if (hitIds.length !== length) {
        throw new KiteError(
          'KITE_OBLIGATION_UNBOUND',
          'A retrieval hitIds list length changed during validation.',
          'hitIds'
        );
      }
    } catch (error) {
      if (error instanceof KiteError) throw error;
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list element could not be read.',
        'hitIds',
        error
      );
    }
    if (
      typeof entry !== 'string' ||
      entry.trim().length === 0 ||
      hasInvalidUtf16(entry)
    ) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must contain only non-empty strings.',
        'hitIds'
      );
    }
    if (seen.has(entry)) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must not contain duplicate hit ids.',
        'hitIds'
      );
    }
    seen.add(entry);
    copied.push(entry);
  }
  try {
    if (hitIds.length !== length) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list length changed during validation.',
        'hitIds'
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list length could not be read.',
      'hitIds',
      error
    );
  }
  return {
    obligationId,
    query,
    normalizedQuery,
    hitIds: copied,
  };
}

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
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
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

export async function discoverObligation(
  mounted: CortexMounted,
  obligation: KiteObligation
): Promise<{ hitIds: string[]; sources: string[]; retrieval: KiteRetrieval }> {
  if (!isPlainObjectRecord(mounted)) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const mountedRecord = mounted as unknown as Record<string, unknown>;
  let v5: unknown;
  try {
    v5 = hasOwn(mountedRecord, 'v5') ? mountedRecord.v5 : undefined;
  } catch (error) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image',
      error
    );
  }
  if (!isPlainObjectRecord(v5)) {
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
    let hasField = false;
    let fieldValue: unknown;
    try {
      hasField = hasOwn(mountedRecord, field);
      if (hasField) {
        fieldValue = mountedRecord[field];
      }
    } catch (error) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'KITE phase 1 reads a V5 Knowledge Image.',
        'image',
        error
      );
    }
    if (hasField) {
      Object.defineProperty(v5Mounted, field, {
        value: fieldValue,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  let obligationIsObject = false;
  try {
    obligationIsObject =
      Boolean(obligation) &&
      typeof obligation === 'object' &&
      !Array.isArray(obligation);
  } catch (error) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation must be an object with own id and term.',
      'obligation',
      error
    );
  }
  if (!obligationIsObject) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation must be an object with own id and term.',
      'obligation'
    );
  }
  const obligationRecord = obligation as unknown as Record<string, unknown>;
  let id: unknown;
  try {
    id = hasOwn(obligationRecord, 'id') ? obligationRecord.id : undefined;
  } catch (error) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation id could not be read.',
      'obligation.id',
      error
    );
  }
  if (typeof id !== 'string' || id.trim().length === 0 || hasInvalidUtf16(id)) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation id must be a non-empty string.',
      'obligation.id'
    );
  }
  let term: unknown;
  try {
    term = hasOwn(obligationRecord, 'term') ? obligationRecord.term : undefined;
  } catch (error) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation term could not be read.',
      'obligation.term',
      error
    );
  }
  if (
    typeof term !== 'string' ||
    term.trim().length === 0 ||
    hasInvalidUtf16(term)
  ) {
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
  const sourceSet = new Set<string>();
  for (const hit of retrieved.hits) {
    if (typeof hit.source !== 'string' || hit.source.trim().length === 0) {
      continue;
    }
    if (hasInvalidUtf16(hit.source)) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Retrieved source metadata must not contain NUL bytes or lone UTF-16 surrogates.',
        'image'
      );
    }
    sourceSet.add(hit.source);
  }
  const sources = [...sourceSet].sort();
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
