const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function isNumericVector(value: unknown): value is ArrayLike<number> {
  if (Array.isArray(value)) return true;
  if (!ArrayBuffer.isView(value)) return false;
  const tag = typedArrayTagGetter ? typedArrayTagGetter.call(value) : undefined;
  return typeof tag === 'string' && tag !== 'BigInt64Array' && tag !== 'BigUint64Array';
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
    const rounded = Math.fround(vector[i] / maxAbs / scaledNorm);
    out[i] = rounded === 0 ? 0 : rounded;
  }
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (!isNumericVector(a) || !isNumericVector(b)) {
    throw new TypeError('Cosine similarity inputs must be numeric arrays or typed arrays.');
  }
  if (a.length !== b.length || a.length === 0) return 0;
  let maxAbsA = 0;
  let maxAbsB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    if (typeof av !== 'number' || typeof bv !== 'number' || !Number.isFinite(av) || !Number.isFinite(bv)) {
      return 0;
    }
    const absA = Math.abs(av);
    const absB = Math.abs(bv);
    if (absA > maxAbsA) maxAbsA = absA;
    if (absB > maxAbsB) maxAbsB = absB;
  }
  if (maxAbsA === 0 || maxAbsB === 0) return 0;
  let dot = 0;
  let normSqA = 0;
  let normSqB = 0;
  for (let i = 0; i < a.length; i++) {
    const sa = a[i] / maxAbsA;
    const sb = b[i] / maxAbsB;
    dot += sa * sb;
    normSqA += sa * sa;
    normSqB += sb * sb;
  }
  const denom = Math.sqrt(normSqA) * Math.sqrt(normSqB);
  if (!Number.isFinite(dot) || !Number.isFinite(denom) || denom === 0) return 0;
  const raw = dot / denom;
  if (!Number.isFinite(raw)) return 0;
  const clamped = raw > 1 ? 1 : raw < -1 ? -1 : raw;
  return clamped === 0 ? 0 : clamped;
}
