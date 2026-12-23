export type QuantizedVector = { q: Int8Array; scale: number };

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);

const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;

const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;

const typedArrayLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'length'
)?.get;

const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

const arrayBufferSlice = ArrayBuffer.prototype.slice;

const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;

function isAttachedBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (sharedArrayBufferByteLengthGetter) {
    try {
      if (typeof sharedArrayBufferByteLengthGetter.call(buffer) === 'number') {
        return true;
      }
    } catch {
      // Not a SharedArrayBuffer; fall through to ArrayBuffer check.
    }
  }
  if (arrayBufferDetachedGetter) {
    try {
      return arrayBufferDetachedGetter.call(buffer) === false;
    } catch {
      return false;
    }
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return true;
  } catch {
    return false;
  }
}

function isNumericTypedArray(value: unknown): value is ArrayLike<number> {
  if (!ArrayBuffer.isView(value)) return false;
  try {
    const tag = typedArrayTagGetter ? typedArrayTagGetter.call(value) : undefined;
    return typeof tag === 'string' && tag !== 'BigInt64Array' && tag !== 'BigUint64Array';
  } catch {
    return false;
  }
}

export function quantizeEmbeddingInt8L2Norm(embedding: Float32Array): QuantizedVector {
  let isArray = false;
  try {
    isArray = Array.isArray(embedding);
  } catch {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }
  const isTypedArray = !isArray && isNumericTypedArray(embedding);
  if (!isArray && !isTypedArray) {
    throw new TypeError('Embedding input must be a numeric array or typed array.');
  }

  let dims: number;
  if (isTypedArray) {
    let buffer: unknown;
    try {
      buffer = typedArrayBufferGetter
        ? typedArrayBufferGetter.call(embedding)
        : (embedding as unknown as ArrayBufferView).buffer;
      dims = typedArrayLengthGetter
        ? (typedArrayLengthGetter.call(embedding) as number)
        : embedding.length;
    } catch {
      throw new TypeError('Embedding input must be a numeric array or non-detached typed array.');
    }
    if (!isAttachedBuffer(buffer)) {
      throw new TypeError('Embedding input must be a numeric array or non-detached typed array.');
    }
  } else {
    dims = embedding.length;
    if (typeof dims !== 'number' || !Number.isInteger(dims) || dims < 0 || Object.is(dims, -0)) {
      throw new TypeError('Embedding input must be a numeric array or typed array.');
    }
  }

  // Snapshot once: a getter-backed array can return a different value on each read.
  // Float64 keeps doubles such as Number.MAX_VALUE finite; Float32 would overflow.
  const values = new Float64Array(dims);
  for (let i = 0; i < dims; i++) {
    if (isArray && !Object.prototype.hasOwnProperty.call(embedding, i)) {
      return { q: new Int8Array(dims), scale: 0 };
    }
    const v = embedding[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return { q: new Int8Array(dims), scale: 0 };
    }
    values[i] = v;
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
  if (!Number.isInteger(encoded) || encoded < 0 || encoded > 0xffff) {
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
    mantissa = (mantissa | 0x800000) >>> (1 - halfExp);
    if (mantissa & 0x1000) mantissa += 0x2000;
    return sign | (mantissa >>> 13);
  }

  if (mantissa & 0x1000) {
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
