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

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(record: object, key: PropertyKey): boolean {
  return HAS_OWN.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function safeOwnField(
  record: Record<string, unknown>,
  key: string,
  code: 'KITE_CONTRACT_INVALID' | 'BOUND_EXCEEDED' | 'KITE_IMAGE_INVALID',
  path: string
): unknown {
  try {
    return ownField(record, key);
  } catch (error) {
    throw new KiteError(code, `Failed to read ${path}.`, path, error);
  }
}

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

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_GETTER) {
    try {
      if (TYPED_ARRAY_TAG_GETTER.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
    try { ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try { DATA_VIEW_BYTE_LENGTH.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function snapshotOwnEnumerableRecord(
  record: Record<string, unknown>,
  code: 'KITE_CONTRACT_INVALID' | 'BOUND_EXCEEDED',
  path: string
): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  let keys: string[];
  try {
    keys = Object.keys(record);
  } catch (error) {
    throw new KiteError(code, `Failed to inspect ${path} keys.`, path, error);
  }
  for (const key of keys) {
    let val: unknown;
    try {
      val = record[key];
    } catch (error) {
      throw new KiteError(code, `Failed to read ${path}.${key}.`, `${path}.${key}`, error);
    }
    const desc = Object.create(null) as PropertyDescriptor;
    desc.value = val;
    desc.enumerable = true;
    desc.writable = true;
    desc.configurable = true;
    Object.defineProperty(copy, key, desc);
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
  const snapshot = snapshotOwnEnumerableRecord(
    input,
    'KITE_CONTRACT_INVALID',
    'contract'
  );
  if (Array.isArray(snapshot.obligations)) {
    const rawObligations = snapshot.obligations;
    let len: number;
    try {
      len = rawObligations.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Contract obligations length is invalid.',
          'obligations'
        );
      }
      if (len > 10_000 && Object.keys(rawObligations).length < len) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Obligation must be an object.',
          'obligations.0'
        );
      }
    } catch (error) {
      if (error instanceof KiteError) throw error;
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations could not be read.',
        'obligations',
        error
      );
    }
    const obligations: unknown[] = [];
    for (let i = 0; i < len; i++) {
      const path = `obligations.${i}`;
      let item: unknown;
      try {
        if (rawObligations.length !== len) {
          throw new KiteError(
            'KITE_CONTRACT_INVALID',
            'Contract obligations array length changed during evaluation.',
            'obligations'
          );
        }
        if (!Object.prototype.hasOwnProperty.call(rawObligations, i)) {
          throw new KiteError(
            'KITE_CONTRACT_INVALID',
            'Obligation must be an object.',
            path
          );
        }
        item = rawObligations[i];
        if (rawObligations.length !== len) {
          throw new KiteError(
            'KITE_CONTRACT_INVALID',
            'Contract obligations array length changed during evaluation.',
            'obligations'
          );
        }
      } catch (error) {
        if (error instanceof KiteError) throw error;
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          `Obligation at ${path} could not be read.`,
          path,
          error
        );
      }
      if (!isPlainObject(item)) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Obligation must be an object.',
          path
        );
      }
      obligations.push(
        snapshotOwnEnumerableRecord(item, 'KITE_CONTRACT_INVALID', path)
      );
    }
    try {
      if (rawObligations.length !== len) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'Contract obligations array length changed during evaluation.',
          'obligations'
        );
      }
    } catch (error) {
      if (error instanceof KiteError) throw error;
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length could not be verified.',
        'obligations',
        error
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
  return snapshotOwnEnumerableRecord(input, 'BOUND_EXCEEDED', 'bounds');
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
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
      if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
        TYPED_ARRAY_COPY_WITHIN.call(input, 0, 0, 0);
      }
      buffer = TYPED_ARRAY_BUFFER_GETTER.call(input) as ArrayBufferLike;
      byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER.call(input) as number;
      byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER.call(input) as number;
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
        throw new Error('TypedArray bounds are invalid.');
      }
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
  let validInput = false;
  try {
    validInput =
      Boolean(input) &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      !hasExoticBrand(input);
  } catch (error) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE evaluation input must be an object.',
      'input',
      error
    );
  }
  if (!validInput) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE evaluation input must be an object.',
      'input'
    );
  }
  const record = input as Record<string, unknown>;
  const contract = parseKiteContract(
    snapshotContractInput(
      safeOwnField(record, 'contract', 'KITE_CONTRACT_INVALID', 'input.contract')
    )
  );
  if (hasInvalidUtf16(contract.question)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must not contain NUL bytes or lone UTF-16 surrogates.',
      'question'
    );
  }
  const bounds = resolveKiteBounds(
    snapshotBoundsInput(
      safeOwnField(record, 'bounds', 'BOUND_EXCEEDED', 'input.bounds')
    )
  );
  const mounted = mountKiteImage(
    snapshotImageBytes(
      safeOwnField(record, 'image', 'KITE_IMAGE_INVALID', 'input.image')
    )
  );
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
