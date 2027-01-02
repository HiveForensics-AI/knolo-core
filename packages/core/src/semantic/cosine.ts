const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const HAS_OWN = Object.prototype.hasOwnProperty;

type NumericTypedArrayCtor = {
  new (
    buffer: ArrayBufferLike,
    byteOffset: number,
    length: number
  ): ArrayLike<number>;
  readonly BYTES_PER_ELEMENT: number;
};

const NUMERIC_TYPED_ARRAY_CTORS: Record<string, NumericTypedArrayCtor> = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
};
const float16Ctor = (
  globalThis as unknown as { Float16Array?: NumericTypedArrayCtor }
).Float16Array;
if (typeof float16Ctor === 'function') {
  NUMERIC_TYPED_ARRAY_CTORS.Float16Array = float16Ctor;
}

type VectorSnapshot = {
  values: Float64Array;
  length: number;
  hasNonFinite: boolean;
};

function snapshotNumericVector(value: unknown): VectorSnapshot | null {
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0))
        return null;
      const values = new Float64Array(len);
      let hasNonFinite = false;
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len) return null;
        if (!HAS_OWN.call(value, i)) return null;
        const elem = value[i];
        if (value.length !== len) return null;
        if (typeof elem !== 'number' || !Number.isFinite(elem)) {
          hasNonFinite = true;
        } else {
          values[i] = elem;
        }
      }
      if (value.length !== len) return null;
      return { values, length: len, hasNonFinite };
    }
    if (!ArrayBuffer.isView(value)) return null;
    const tag = TYPED_ARRAY_TAG?.call(value);
    if (
      typeof tag !== 'string' ||
      !HAS_OWN.call(NUMERIC_TYPED_ARRAY_CTORS, tag)
    ) {
      return null;
    }
    const Ctor = NUMERIC_TYPED_ARRAY_CTORS[tag];
    if (
      !TYPED_ARRAY_BUFFER ||
      !TYPED_ARRAY_BYTE_OFFSET ||
      !TYPED_ARRAY_BYTE_LENGTH
    ) {
      return null;
    }
    const buf = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buf) === true) return null;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
    const len = byteLength / Ctor.BYTES_PER_ELEMENT;
    if (!Number.isSafeInteger(len) || len < 0) return null;
    const cleanView = new Ctor(buf, byteOffset, len);
    const values = new Float64Array(len);
    let hasNonFinite = false;
    for (let i = 0; i < len; i += 1) {
      const elem = cleanView[i];
      if (!Number.isFinite(elem)) {
        hasNonFinite = true;
      } else {
        values[i] = elem;
      }
    }
    return { values, length: len, hasNonFinite };
  } catch {
    return null;
  }
}

export function normalizeVector(vector: Float32Array): Float32Array {
  const snap = snapshotNumericVector(vector);
  if (!snap) {
    throw new TypeError('Vector input must be a numeric array or typed array.');
  }
  if (snap.hasNonFinite || snap.length === 0) {
    return new Float32Array(snap.length);
  }
  const { values, length } = snap;
  let maxAbs = 0;
  for (let i = 0; i < length; i++) {
    const abs = Math.abs(values[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs === 0) return new Float32Array(length);
  let normSq = 0;
  for (let i = 0; i < length; i++) {
    const scaled = values[i] / maxAbs;
    normSq += scaled * scaled;
  }
  const scaledNorm = Math.sqrt(normSq);
  if (!Number.isFinite(scaledNorm) || scaledNorm === 0) {
    return new Float32Array(length);
  }
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const normalized = values[i] / maxAbs / scaledNorm;
    out[i] = normalized === 0 ? 0 : normalized;
  }
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const snapA = snapshotNumericVector(a);
  const snapB = snapshotNumericVector(b);
  if (!snapA || !snapB) {
    throw new TypeError(
      'Cosine similarity inputs must be numeric arrays or typed arrays.'
    );
  }
  if (
    snapA.length !== snapB.length ||
    snapA.length === 0 ||
    snapA.hasNonFinite ||
    snapB.hasNonFinite
  ) {
    return 0;
  }
  const va = snapA.values;
  const vb = snapB.values;
  // Cosine is scale-invariant: divide out both magnitudes instead of
  // returning the raw dot product, which only equals the cosine when both
  // inputs happen to be unit vectors. Scale by each vector's largest
  // component first so extreme magnitudes cannot overflow or underflow.
  let maxA = 0;
  let maxB = 0;
  for (let i = 0; i < snapA.length; i++) {
    const absA = Math.abs(va[i]);
    const absB = Math.abs(vb[i]);
    if (absA > maxA) maxA = absA;
    if (absB > maxB) maxB = absB;
  }
  if (maxA === 0 || maxB === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < snapA.length; i++) {
    const av = va[i] / maxA;
    const bv = vb[i] / maxB;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const cosine = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  if (!Number.isFinite(cosine)) return 0;
  const clamped = Math.min(1, Math.max(-1, cosine));
  return clamped === 0 ? 0 : clamped;
}
