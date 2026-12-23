const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'length'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;

type NumericTypedArrayCtor = new (
  buffer: ArrayBufferLike,
  byteOffset: number,
  length: number
) => ArrayLike<number>;

const NUMERIC_TYPED_ARRAY_CTORS = new Map<string, NumericTypedArrayCtor>([
  ['Int8Array', Int8Array],
  ['Uint8Array', Uint8Array],
  ['Uint8ClampedArray', Uint8ClampedArray],
  ['Int16Array', Int16Array],
  ['Uint16Array', Uint16Array],
  ['Int32Array', Int32Array],
  ['Uint32Array', Uint32Array],
  ['Float32Array', Float32Array],
  ['Float64Array', Float64Array],
]);
if (typeof (globalThis as { Float16Array?: unknown }).Float16Array === 'function') {
  NUMERIC_TYPED_ARRAY_CTORS.set(
    'Float16Array',
    (globalThis as unknown as { Float16Array: NumericTypedArrayCtor }).Float16Array
  );
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotNumericVector(
  value: unknown,
  typeMessage: string
): { values: Float64Array; valid: boolean } {
  if (!value || typeof value !== 'object') {
    throw new TypeError(typeMessage);
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new TypeError(typeMessage);
  }
  if (isArr) {
    const arr = value as unknown[];
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new TypeError(typeMessage);
    }
    const values = new Float64Array(len);
    let valid = true;
    for (let i = 0; i < len; i++) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        valid = false;
        continue;
      }
      const item = arr[i];
      if (arr.length !== len) {
        throw new TypeError('Vector array mutated during snapshot.');
      }
      if (typeof item !== 'number' || !Number.isFinite(item)) {
        valid = false;
      } else {
        values[i] = item;
      }
    }
    return { values, valid };
  }

  if (
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_LENGTH
  ) {
    throw new TypeError(typeMessage);
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new TypeError(typeMessage);
  }
  if (typeof tag !== 'string') {
    throw new TypeError(typeMessage);
  }
  const Ctor = NUMERIC_TYPED_ARRAY_CTORS.get(tag);
  if (!Ctor) {
    throw new TypeError(typeMessage);
  }
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    value,
    []
  ) as ArrayBufferLike;
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError('Vector TypedArray buffer is detached.');
  }
  const byteOffset = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_OFFSET,
    value,
    []
  ) as number;
  const length = REFLECT_APPLY(TYPED_ARRAY_LENGTH, value, []) as number;
  const view = new Ctor(buffer, byteOffset, length);
  const values = new Float64Array(length);
  let valid = true;
  for (let i = 0; i < length; i++) {
    const item = view[i];
    if (!Number.isFinite(item)) {
      valid = false;
    } else {
      values[i] = item;
    }
  }
  return { values, valid };
}

export function normalizeVector(vector: Float32Array): Float32Array {
  const snap = snapshotNumericVector(
    vector,
    'Vector input must be a numeric array or typed array.'
  );
  const len = snap.values.length;
  if (!snap.valid || len === 0) {
    return new Float32Array(len);
  }
  let maxAbs = 0;
  for (let i = 0; i < len; i++) {
    const abs = Math.abs(snap.values[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs === 0) return new Float32Array(len);
  let normSq = 0;
  for (let i = 0; i < len; i++) {
    const scaled = snap.values[i] / maxAbs;
    normSq += scaled * scaled;
  }
  const scaledNorm = Math.sqrt(normSq);
  if (!Number.isFinite(scaledNorm) || scaledNorm === 0) {
    return new Float32Array(len);
  }
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const normalized = snap.values[i] / maxAbs / scaledNorm;
    out[i] = normalized === 0 ? 0 : normalized;
  }
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const sa = snapshotNumericVector(
    a,
    'Cosine similarity inputs must be numeric arrays or typed arrays.'
  );
  const sb = snapshotNumericVector(
    b,
    'Cosine similarity inputs must be numeric arrays or typed arrays.'
  );
  const len = sa.values.length;
  if (len !== sb.values.length || len === 0 || !sa.valid || !sb.valid) {
    return 0;
  }
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += sa.values[i] * sb.values[i];
  }
  if (!Number.isFinite(dot)) return 0;
  return dot === 0 ? 0 : dot;
}
