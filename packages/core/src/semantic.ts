export type QuantizedVector = { q: Int8Array; scale: number };

const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function isNumericVector(value: unknown): value is ArrayLike<number> {
  if (Array.isArray(value)) return true;
  if (!ArrayBuffer.isView(value)) return false;
  const tag = typedArrayTagGetter ? typedArrayTagGetter.call(value) : undefined;
  return (
    typeof tag === 'string' &&
    tag !== 'BigInt64Array' &&
    tag !== 'BigUint64Array'
  );
}

export function quantizeEmbeddingInt8L2Norm(
  embedding: Float32Array
): QuantizedVector {
  if (!isNumericVector(embedding)) {
    throw new TypeError(
      'Embedding input must be a numeric array or typed array.'
    );
  }
  const dims = embedding.length;
  // Snapshot once: a getter-backed array can return a different value on each read.
  // Float64 keeps doubles such as Number.MAX_VALUE finite; Float32 would overflow.
  const isArray = Array.isArray(embedding);
  const values = new Float64Array(dims);
  for (let i = 0; i < dims; i++) {
    if (isArray) {
      if (embedding.length !== dims) {
        throw new TypeError('Embedding array mutated during quantization.');
      }
      if (!Object.prototype.hasOwnProperty.call(embedding, i)) {
        throw new TypeError('Embedding array must not contain sparse holes.');
      }
    }
    const v = embedding[i];
    if (isArray && embedding.length !== dims) {
      throw new TypeError('Embedding array mutated during quantization.');
    }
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
  if (
    !Number.isInteger(encoded) ||
    encoded < 0 ||
    Object.is(encoded, -0) ||
    encoded > 0xffff
  ) {
    throw new RangeError(
      'Encoded float16 value must be an integer between 0 and 65535.'
    );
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
    // Round the full 24-bit significand to the half subnormal grid, ties to
    // even, matching IEEE 754 binary16 conversion.
    const full = mantissa | 0x800000;
    const shift = 14 - halfExp;
    const roundBit = 1 << (shift - 1);
    const retained = full >>> shift;
    const remainder = full & (roundBit - 1);
    const roundUp =
      (full & roundBit) !== 0 && (remainder !== 0 || (retained & 1) === 1);
    return sign | (retained + (roundUp ? 1 : 0));
  }

  if (mantissa & 0x1000) {
    if ((mantissa & 0xfff) !== 0 || (mantissa & 0x2000) !== 0) {
      mantissa += 0x2000;
      if (mantissa & 0x800000) {
        mantissa = 0;
        halfExp += 1;
        if (halfExp >= 0x1f) return sign | 0x7c00;
      }
    }
  }

  return sign | (halfExp << 10) | (mantissa >>> 13);
}

function float16ToFloat32(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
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
