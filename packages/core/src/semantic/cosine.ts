const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function isNumericVector(value: unknown): value is ArrayLike<number> {
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) return false;
      }
      return true;
    }
    if (!ArrayBuffer.isView(value)) return false;
    const tag = TYPED_ARRAY_TAG?.call(value);
    if (
      typeof tag !== 'string' ||
      tag === 'BigInt64Array' ||
      tag === 'BigUint64Array'
    ) {
      return false;
    }
    if (TYPED_ARRAY_BUFFER && ARRAY_BUFFER_DETACHED) {
      const buf = TYPED_ARRAY_BUFFER.call(value);
      try {
        if (ARRAY_BUFFER_DETACHED.call(buf) === true) return false;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeVector(vector: Float32Array): Float32Array {
  if (!isNumericVector(vector)) {
    throw new TypeError('Vector input must be a numeric array or typed array.');
  }
  let maxAbs = 0;
  for (let i = 0; i < vector.length; i++) {
    const v = vector[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return new Float32Array(vector.length);
    }
    const abs = Math.abs(v);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs === 0) return new Float32Array(vector.length);
  let normSq = 0;
  for (let i = 0; i < vector.length; i++) {
    const scaled = vector[i] / maxAbs;
    normSq += scaled * scaled;
  }
  const scaledNorm = Math.sqrt(normSq);
  if (!Number.isFinite(scaledNorm) || scaledNorm === 0) {
    return new Float32Array(vector.length);
  }
  const out = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) {
    const normalized = vector[i] / maxAbs / scaledNorm;
    out[i] = normalized === 0 ? 0 : normalized;
  }
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (!isNumericVector(a) || !isNumericVector(b)) {
    throw new TypeError('Cosine similarity inputs must be numeric arrays or typed arrays.');
  }
  if (a.length !== b.length || a.length === 0) return 0;
  // Cosine is scale-invariant: divide out both magnitudes instead of
  // returning the raw dot product, which only equals the cosine when both
  // inputs happen to be unit vectors. Scale by each vector's largest
  // component first so extreme magnitudes cannot overflow or underflow.
  let maxA = 0;
  let maxB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    if (typeof av !== 'number' || typeof bv !== 'number' || !Number.isFinite(av) || !Number.isFinite(bv)) {
      return 0;
    }
    if (Math.abs(av) > maxA) maxA = Math.abs(av);
    if (Math.abs(bv) > maxB) maxB = Math.abs(bv);
  }
  if (maxA === 0 || maxB === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i] / maxA;
    const bv = b[i] / maxB;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const cosine = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  if (!Number.isFinite(cosine)) return 0;
  const clamped = Math.min(1, Math.max(-1, cosine));
  return clamped === 0 ? 0 : clamped;
}
