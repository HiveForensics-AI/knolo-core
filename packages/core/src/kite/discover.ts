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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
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
  if (ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value, []);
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
  if (TYPED_ARRAY_TAG_GETTER) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_GETTER, value, []) !== undefined) {
        return true;
      }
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
  for (const fn of BOXED_VALUE_OF_FNS) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainObjectSafe(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwnSafe(
  record: Record<string, unknown>,
  key: PropertyKey,
  code: 'KITE_IMAGE_INVALID' | 'KITE_OBLIGATION_UNBOUND',
  message: string,
  path: string
): { present: boolean; value: unknown } {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch (error) {
    throw new KiteError(code, message, path, error);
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
    } catch (error) {
      throw new KiteError(code, message, path, error);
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
  let isArr: boolean;
  try {
    isArr = Array.isArray(hitIds);
  } catch (error) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list must be an array of non-empty strings.',
      'hitIds',
      error
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list must be an array of non-empty strings.',
      'hitIds'
    );
  }
  const hitIdsRecord = hitIds as unknown as Record<string, unknown>;
  const readLength = (): number => {
    const lenRead = readOwnSafe(
      hitIdsRecord,
      'length',
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list length could not be read.',
      'hitIds'
    );
    if (
      !lenRead.present ||
      typeof lenRead.value !== 'number' ||
      !Number.isSafeInteger(lenRead.value) ||
      lenRead.value < 0 ||
      Object.is(lenRead.value, -0)
    ) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list length must be a non-negative safe integer.',
        'hitIds'
      );
    }
    return lenRead.value;
  };
  const length = readLength();
  const copied: string[] = [];
  for (let i = 0; i < length; i += 1) {
    if (readLength() !== length) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list length changed during validation.',
        'hitIds'
      );
    }
    const elemRead = readOwnSafe(
      hitIdsRecord,
      String(i),
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list entry could not be read.',
      'hitIds'
    );
    if (!elemRead.present) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must contain only non-empty strings.',
        'hitIds'
      );
    }
    const entry = elemRead.value;
    if (readLength() !== length) {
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
  if (readLength() !== length) {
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
  if (!isPlainObjectSafe(mounted)) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const mountedRecord = mounted;
  const v5Read = readOwnSafe(
    mountedRecord,
    'v5',
    'KITE_IMAGE_INVALID',
    'KITE phase 1 reads a V5 Knowledge Image.',
    'image'
  );
  const v5 = v5Read.present ? v5Read.value : undefined;
  if (!isPlainObjectSafe(v5)) {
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
    const fieldRead = readOwnSafe(
      mountedRecord,
      field,
      'KITE_IMAGE_INVALID',
      `KITE mounted image field "${field}" could not be read.`,
      'image'
    );
    if (fieldRead.present) {
      Object.defineProperty(v5Mounted, field, {
        value: fieldRead.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  if (!isPlainObjectSafe(obligation)) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation must be an object with own id and term.',
      'obligation'
    );
  }
  const obligationRecord = obligation;
  const idRead = readOwnSafe(
    obligationRecord,
    'id',
    'KITE_OBLIGATION_UNBOUND',
    'Obligation id could not be read.',
    'obligation.id'
  );
  const id = idRead.present ? idRead.value : undefined;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'Obligation id must be a non-empty string.',
      'obligation.id'
    );
  }
  const termRead = readOwnSafe(
    obligationRecord,
    'term',
    'KITE_OBLIGATION_UNBOUND',
    'Obligation term could not be read.',
    'obligation.term'
  );
  const term = termRead.present ? termRead.value : undefined;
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
