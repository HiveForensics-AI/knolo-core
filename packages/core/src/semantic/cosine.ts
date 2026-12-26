const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'length'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function snapshotNumericVector(value: unknown): number[] | null {
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out = new Array<number>(len);
      for (let i = 0; i < len; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) return null;
        out[i] = value[i] as number;
      }
      return out;
    }
    if (!ArrayBuffer.isView(value)) return null;
    const tag = TYPED_ARRAY_TAG?.call(value);
    if (
      typeof tag !== 'string' ||
      tag === 'BigInt64Array' ||
      tag === 'BigUint64Array'
    ) {
      return null;
    }
    if (TYPED_ARRAY_BUFFER && ARRAY_BUFFER_DETACHED) {
      const buf = TYPED_ARRAY_BUFFER.call(value);
      try {
        if (ARRAY_BUFFER_DETACHED.call(buf) === true) return null;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const len = TYPED_ARRAY_LENGTH
      ? Number(TYPED_ARRAY_LENGTH.call(value))
      : (value as unknown as ArrayLike<number>).length;
    const out = new Array<number>(len);
    const view = value as unknown as ArrayLike<number>;
    for (let i = 0; i < len; i += 1) {
      out[i] = view[i];
    }
    return out;
  } catch {
    return null;
  }
}

export function normalizeVector(vector: Float32Array): Float32Array {
  const values = snapshotNumericVector(vector);
  if (!values) {
    throw new TypeError('Vector input must be a numeric array or typed array.');
  }
  const len = values.length;
  let maxAbs = 0;
  for (let i = 0; i < len; i++) {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return new Float32Array(len);
    }
    const abs = Math.abs(v);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs === 0) return new Float32Array(len);
  let normSq = 0;
  for (let i = 0; i < len; i++) {
    const scaled = values[i] / maxAbs;
    normSq += scaled * scaled;
  }
  const scaledNorm = Math.sqrt(normSq);
  if (!Number.isFinite(scaledNorm) || scaledNorm === 0) {
    return new Float32Array(len);
  }
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const normalized = values[i] / maxAbs / scaledNorm;
    out[i] = normalized === 0 ? 0 : normalized;
  }
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const left = snapshotNumericVector(a);
  const right = snapshotNumericVector(b);
  if (!left || !right) {
    throw new TypeError(
      'Cosine similarity inputs must be numeric arrays or typed arrays.'
    );
  }
  if (left.length !== right.length || left.length === 0) return 0;
  // Cosine is scale-invariant: divide out both magnitudes instead of
  // returning the raw dot product, which only equals the cosine when both
  // inputs happen to be unit vectors. Scale by each vector's largest
  // component first so extreme magnitudes cannot overflow or underflow.
  let maxA = 0;
  let maxB = 0;
  for (let i = 0; i < left.length; i++) {
    const av = left[i];
    const bv = right[i];
    if (
      typeof av !== 'number' ||
      typeof bv !== 'number' ||
      !Number.isFinite(av) ||
      !Number.isFinite(bv)
    ) {
      return 0;
    }
    if (Math.abs(av) > maxA) maxA = Math.abs(av);
    if (Math.abs(bv) > maxB) maxB = Math.abs(bv);
  }
  if (maxA === 0 || maxB === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < left.length; i++) {
    const av = left[i] / maxA;
    const bv = right[i] / maxB;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const cosine = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  if (!Number.isFinite(cosine)) return 0;
  const clamped = Math.min(1, Math.max(-1, cosine));
  return clamped === 0 ? 0 : clamped;
}
