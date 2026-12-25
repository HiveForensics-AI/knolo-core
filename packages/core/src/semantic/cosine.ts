function isNumericVector(value: unknown): value is ArrayLike<number> {
  if (Array.isArray(value)) return true;
  if (!ArrayBuffer.isView(value)) return false;
  const tag = Object.prototype.toString.call(value);
  return (
    tag !== '[object DataView]' &&
    tag !== '[object BigInt64Array]' &&
    tag !== '[object BigUint64Array]'
  );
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
