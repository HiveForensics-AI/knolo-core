import {
  discoverObligation,
  mountKiteImage,
  namedRetrieval,
} from './discover.js';
import { KiteError } from './errors.js';
import { parseKiteContract, resolveKiteBounds } from './contract.js';
import {
  KITE_EVALUATION_FORMAT,
  type KiteEvaluation,
  type KiteObligationResult,
  type KiteRetrieval,
} from './types.js';

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function snapshotOwnEnumerableRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    Object.defineProperty(copy, key, {
      value: record[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

function snapshotContractInput(input: unknown): unknown {
  if (!isPlainObject(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract must be an object.',
      'contract'
    );
  }
  const snapshot = snapshotOwnEnumerableRecord(input);
  if (Array.isArray(snapshot.obligations)) {
    const rawObligations = snapshot.obligations;
    const len = rawObligations.length;
    const obligations: unknown[] = [];
    for (let i = 0; i < len; i++) {
      if (rawObligations.length !== len) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Contract obligations array length changed during evaluation.',
          'obligations'
        );
      }
      const path = `obligations.${i}`;
      if (!Object.prototype.hasOwnProperty.call(rawObligations, i)) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Obligation must be an object.',
          path
        );
      }
      const item = rawObligations[i];
      if (rawObligations.length !== len) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Contract obligations array length changed during evaluation.',
          'obligations'
        );
      }
      if (!isPlainObject(item)) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Obligation must be an object.',
          path
        );
      }
      obligations.push(snapshotOwnEnumerableRecord(item));
    }
    if (rawObligations.length !== len) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations array length changed during evaluation.',
        'obligations'
      );
    }
    snapshot.obligations = obligations;
  }
  return snapshot;
}

function snapshotBoundsInput(input: unknown): unknown {
  if (input === undefined) return undefined;
  if (!isPlainObject(input)) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Bounds must be an object.',
      'bounds'
    );
  }
  return snapshotOwnEnumerableRecord(input);
}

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
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return false;
  }
  if (!TYPED_ARRAY_TAG_GETTER) {
    return false;
  }
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
    return false;
  }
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
    !SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER
  ) {
    return false;
  }
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function assertNotDetachedBuffer(buffer: ArrayBufferLike): void {
  try {
    // Works across Node 18/20/22+, ArrayBuffer, and SharedArrayBuffer without ArrayBuffer.prototype.detached.
    new DataView(buffer);
  } catch {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'Image buffer is detached.',
      'image'
    );
  }
}

function snapshotImageBytes(input: unknown): Uint8Array {
  if (isUint8ArrayLike(input)) {
    let buffer: ArrayBufferLike;
    let byteOffset: number;
    let byteLength: number;
    try {
      if (
        !TYPED_ARRAY_BUFFER_GETTER ||
        !TYPED_ARRAY_BYTE_OFFSET_GETTER ||
        !TYPED_ARRAY_BYTE_LENGTH_GETTER
      ) {
        throw new Error('TypedArray intrinsic getters are unavailable.');
      }
      buffer = TYPED_ARRAY_BUFFER_GETTER.call(input) as ArrayBufferLike;
      byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER.call(input) as number;
      byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER.call(input) as number;
    } catch (error) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image buffer is detached or unreadable.',
        'image',
        error
      );
    }
    assertNotDetachedBuffer(buffer);
    try {
      const slice = new Uint8Array(buffer, byteOffset, byteLength);
      const out = new Uint8Array(byteLength);
      out.set(slice);
      return out;
    } catch (error) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image buffer is detached or unreadable.',
        'image',
        error
      );
    }
  }
  if (isArrayBufferLike(input) || isSharedArrayBufferLike(input)) {
    const buffer = input as ArrayBufferLike;
    assertNotDetachedBuffer(buffer);
    try {
      const view = new Uint8Array(buffer);
      const out = new Uint8Array(view.byteLength);
      out.set(view);
      return out;
    } catch (error) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image buffer is detached or unreadable.',
        'image',
        error
      );
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'Image must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}

export async function evaluateKite(input: {
  image: Uint8Array | ArrayBuffer;
  contract: unknown;
  bounds?: unknown;
}): Promise<KiteEvaluation> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE evaluation input must be an object.',
      'input'
    );
  }
  const record = input as Record<string, unknown>;
  const contract = parseKiteContract(
    snapshotContractInput(ownField(record, 'contract'))
  );
  const bounds = resolveKiteBounds(
    snapshotBoundsInput(ownField(record, 'bounds'))
  );
  const mounted = mountKiteImage(snapshotImageBytes(ownField(record, 'image')));
  if (!mounted.v5) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const objectCount = mounted.v5.objects.length;
  if (objectCount > bounds.maxGraphNodes) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Image object count exceeds maxGraphNodes.',
      'bounds.maxGraphNodes'
    );
  }
  if (contract.obligations.length > bounds.maxRetrievals) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Obligation count exceeds the retrieval bound.',
      'bounds.maxRetrievals'
    );
  }
  const met: KiteObligationResult[] = [];
  const unmet: KiteObligationResult[] = [];
  const retrievals: KiteRetrieval[] = [];
  for (const obligation of contract.obligations) {
    const found = await discoverObligation(mounted, obligation);
    const result = {
      id: obligation.id,
      kind: obligation.kind,
      hitIds: found.hitIds,
    };
    if (found.hitIds.length > 0) {
      met.push(result);
      continue;
    }
    unmet.push({ id: result.id, kind: result.kind, hitIds: [] });
    retrievals.push(found.retrieval);
  }
  for (const retrieval of retrievals) {
    namedRetrieval(
      retrieval.obligationId,
      retrieval.query,
      retrieval.normalizedQuery,
      retrieval.hitIds
    );
  }
  return {
    format: KITE_EVALUATION_FORMAT,
    question: contract.question,
    stateRoot: mounted.image.stateRoot,
    met,
    unmet,
    retrievals,
    bounds: {
      ...bounds,
      variantsChecked: 0,
      counterfactualChanges: 0,
    },
  };
}
