export type QuantizedVector = { q: Int8Array; scale: number };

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

function snapshotEmbeddingValues(
  embedding: unknown
): { values: Float64Array; valid: boolean } {
  if (!embedding || typeof embedding !== 'object') {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(embedding);
  } catch {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  if (isArr) {
    const arr = embedding as unknown[];
    const dims = arr.length;
    if (
      typeof dims !== 'number' ||
      !Number.isSafeInteger(dims) ||
      dims < 0 ||
      Object.is(dims, -0)
    ) {
      throw new TypeError('Embedding input must be a numeric array or typed array.');
    }
    const values = new Float64Array(dims);
    let valid = true;
    for (let i = 0; i < dims; i++) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        valid = false;
        continue;
      }
      const v = arr[i];
      if (arr.length !== dims) {
        throw new TypeError('Embedding array mutated during snapshot.');
      }
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        valid = false;
      } else {
        values[i] = v;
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
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, embedding, []);
  } catch {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  if (typeof tag !== 'string') {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  const Ctor = NUMERIC_TYPED_ARRAY_CTORS.get(tag);
  if (!Ctor) {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    embedding,
    []
  ) as ArrayBufferLike;
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError('Embedding TypedArray buffer is detached.');
  }
  const byteOffset = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_OFFSET,
    embedding,
    []
  ) as number;
  const dims = REFLECT_APPLY(TYPED_ARRAY_LENGTH, embedding, []) as number;
  const view = new Ctor(buffer, byteOffset, dims);
  const values = new Float64Array(dims);
  let valid = true;
  for (let i = 0; i < dims; i++) {
    const v = view[i];
    if (!Number.isFinite(v)) {
      valid = false;
    } else {
      values[i] = v;
    }
  }
  return { values, valid };
}

export function quantizeEmbeddingInt8L2Norm(embedding: Float32Array): QuantizedVector {
  const { values, valid } = snapshotEmbeddingValues(embedding);
  const dims = values.length;
  if (!valid || dims === 0) {
    return { q: new Int8Array(dims), scale: 0 };
  }
  let maxInputAbs = 0;
  for (let i = 0; i < dims; i++) {
    const v = values[i];
    const abs = Math.abs(v);
    if (abs > maxInputAbs) maxInputAbs = abs;
  }
  if (maxInputAbs === 0) {
    return { q: new Int8Array(dims), scale: 0 };
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) {
    const scaled = values[i] / maxInputAbs;
    normSq += scaled * scaled;
  }
  const scaledNorm = Math.sqrt(normSq);
  if (!Number.isFinite(scaledNorm) || scaledNorm === 0) {
    return { q: new Int8Array(dims), scale: 0 };
  }

  const normalized = new Float32Array(dims);
  let maxAbs = 0;
  for (let i = 0; i < dims; i++) {
    const value = values[i] / maxInputAbs / scaledNorm;
    normalized[i] = value;
    const abs = Math.abs(value);
    if (abs > maxAbs) maxAbs = abs;
  }

  const scale = maxAbs / 127;
  if (!Number.isFinite(scale) || scale === 0) {
    return { q: new Int8Array(dims), scale: 0 };
  }

  const q = new Int8Array(dims);
  for (let i = 0; i < dims; i++) {
    const quantized = Math.round(normalized[i] / scale);
    q[i] = clampInt8(quantized);
  }

  return { q, scale };
}

export function encodeScaleF16(scale: number): number {
  if (typeof scale !== 'number') {
    throw new TypeError('Scale must be a number.');
  }
  return float32ToFloat16(scale);
}

export function decodeScaleF16(encoded: number): number {
  if (typeof encoded !== 'number') {
    throw new TypeError('Encoded float16 value must be a number.');
  }
  if (!Number.isInteger(encoded) || encoded < 0 || encoded > 0xffff || Object.is(encoded, -0)) {
    throw new RangeError('Encoded float16 value must be an integer between 0 and 65535.');
  }
  return float16ToFloat32(encoded);
}

function clampInt8(value: number): number {
  if (value > 127) return 127;
  if (value < -127) return -127;
  return value;
}

const F32_SCRATCH = new Float32Array(1);
const U32_SCRATCH = new Uint32Array(F32_SCRATCH.buffer);

function float32ToFloat16(value: number): number {
  if (Number.isNaN(value)) return 0x7e00;
  if (value === Infinity) return 0x7c00;
  if (value === -Infinity) return 0xfc00;

  F32_SCRATCH[0] = value;
  const bits = U32_SCRATCH[0];

  const sign = (bits >>> 16) & 0x8000;
  const exp = (bits >>> 23) & 0xff;
  let mantissa = bits & 0x7fffff;

  if (exp === 0xff) {
    return sign | (mantissa ? 0x7e00 : 0x7c00);
  }

  let halfExp = exp - 127 + 15;

  if (halfExp >= 0x1f) {
    return sign | 0x7c00;
  }

  if (halfExp <= 0) {
    if (halfExp < -10) return sign;
    const shift = 1 - halfExp;
    const sig = mantissa | 0x800000;
    const totalShift = shift + 13;
    const halfBit = 1 << (totalShift - 1);
    const remMask = (1 << totalShift) - 1;
    const rem = sig & remMask;
    let frac = sig >>> totalShift;
    if (rem > halfBit || (rem === halfBit && (frac & 1) !== 0)) {
      frac += 1;
    }
    return sign | frac;
  }

  const remainder = mantissa & 0x1fff;
  if (remainder > 0x1000 || (remainder === 0x1000 && (mantissa & 0x2000) !== 0)) {
    mantissa += 0x2000;
    if (mantissa & 0x800000) {
      mantissa = 0;
      halfExp += 1;
      if (halfExp >= 0x1f) return sign | 0x7c00;
    }
  }

  return sign | (halfExp << 10) | (mantissa >>> 13);
}

function float16ToFloat32(bits: number): number {
  const sign = (bits & 0x8000) ? -1 : 1;
  const exp = (bits >>> 10) & 0x1f;
  const frac = bits & 0x03ff;

  if (exp === 0) {
    if (frac === 0) return sign * 0;
    return sign * Math.pow(2, -14) * (frac / 1024);
  }

  if (exp === 0x1f) {
    if (frac === 0) return sign * Infinity;
    return NaN;
  }

  return sign * Math.pow(2, exp - 15) * (1 + frac / 1024);
}
