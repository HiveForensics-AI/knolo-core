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
  return float64ToFloat16(scale);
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

const F64_VIEW = new DataView(new ArrayBuffer(8));

function float64ToFloat16(value: number): number {
  if (Number.isNaN(value)) return 0x7e00;
  if (value === Infinity) return 0x7c00;
  if (value === -Infinity) return 0xfc00;

  F64_VIEW.setFloat64(0, value, false);
  const hi = F64_VIEW.getUint32(0, false);
  const lo = F64_VIEW.getUint32(4, false);

  const sign = (hi >>> 16) & 0x8000;
  const exp = (hi >>> 20) & 0x7ff;
  const fracHi = hi & 0xfffff;
  const fracLo = lo;

  if (exp === 0x7ff) {
    return fracHi !== 0 || fracLo !== 0 ? 0x7e00 : sign | 0x7c00;
  }

  let halfExp = exp - 1023 + 15;

  if (halfExp >= 0x1f) {
    return sign | 0x7c00;
  }

  if (halfExp <= 0) {
    if (halfExp < -10) return sign;
    // Round the full 53-bit binary64 significand directly to the half
    // subnormal grid (ties to even), avoiding float32 double-rounding.
    const fullHi = fracHi | 0x100000;
    const shift = 11 - halfExp;
    const roundBit = 1 << (shift - 1);
    const retained = fullHi >>> shift;
    const remHi = fullHi & (roundBit - 1);
    const roundUp =
      (fullHi & roundBit) !== 0 &&
      (remHi !== 0 || fracLo !== 0 || (retained & 1) === 1);
    return sign | (retained + (roundUp ? 1 : 0));
  }

  let mantissa = fracHi >>> 10;
  if (fracHi & 0x200) {
    if ((fracHi & 0x1ff) !== 0 || fracLo !== 0 || (mantissa & 1) === 1) {
      mantissa += 1;
      if (mantissa === 0x400) {
        mantissa = 0;
        halfExp += 1;
        if (halfExp >= 0x1f) return sign | 0x7c00;
      }
    }
  }

  return sign | (halfExp << 10) | mantissa;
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
