import type { SemanticSidecar } from './types.js';
import { cosineSimilarity, normalizeVector } from './cosine.js';

const MAX_LEXICAL_CANDIDATES = 500_000;
const MAX_SIDECAR_BLOCKS = 500_000;
const MAX_VECTOR_DIM = 65_536;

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function readOwnData(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new TypeError(`${label} is unreadable.`);
  }
  if (!desc || 'get' in desc || 'set' in desc) {
    throw new TypeError(`${label} must be an own data property.`);
  }
  return desc.value;
}

function readOptionalOwnData(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new TypeError(`${label} is unreadable.`);
  }
  if (!desc) return undefined;
  if ('get' in desc || 'set' in desc) {
    throw new TypeError(`${label} must be an own data property.`);
  }
  return desc.value;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readDenseArray(
  value: unknown,
  maxLength: number,
  label: string
): unknown[] {
  if (!safeIsArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }
  let length: number;
  try {
    length = value.length;
  } catch {
    throw new TypeError(`${label} length is unreadable.`);
  }
  if (!isNonNegativeSafeInteger(length) || length > maxLength) {
    throw new RangeError(
      `${label} length must be a safe integer between 0 and ${maxLength}.`
    );
  }
  const out: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = Object.getOwnPropertyDescriptor(value, i);
    } catch {
      throw new TypeError(`${label}[${i}] is unreadable.`);
    }
    if (!desc || 'get' in desc || 'set' in desc) {
      throw new TypeError(`${label}[${i}] must be a dense own data element.`);
    }
    out.push(desc.value);
  }
  return out;
}

function readFloat32Array(value: unknown, label: string): Float32Array {
  if (!ArrayBuffer.isView(value)) {
    throw new TypeError(`${label} must be a Float32Array.`);
  }
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TAG
      ? TYPED_ARRAY_TAG.call(value)
      : value instanceof Float32Array
        ? 'Float32Array'
        : undefined;
  } catch {
    throw new TypeError(`${label} must be a Float32Array.`);
  }
  if (tag !== 'Float32Array') {
    throw new TypeError(`${label} must be a Float32Array.`);
  }
  let view: Float32Array;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Float32Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Float32Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Float32Array).byteLength;
    if (byteLength % 4 !== 0) {
      throw new TypeError(`${label} has an invalid byte length.`);
    }
    const len = byteLength / 4;
    if (len > MAX_VECTOR_DIM) {
      throw new RangeError(
        `${label} exceeds maximum dimension ${MAX_VECTOR_DIM}.`
      );
    }
    view = new Float32Array(buffer, byteOffset, len);
  } catch (err) {
    if (err instanceof RangeError || err instanceof TypeError) throw err;
    throw new TypeError(`${label} must be a non-detached Float32Array.`);
  }
  const copy = new Float32Array(view.length);
  for (let i = 0; i < view.length; i += 1) {
    const v = view[i];
    if (!Number.isFinite(v)) {
      throw new RangeError(`${label}[${i}] must be a finite number.`);
    }
    copy[i] = v === 0 ? 0 : v;
  }
  return copy;
}

function readVector(value: unknown, label: string): Float32Array {
  if (ArrayBuffer.isView(value)) {
    return readFloat32Array(value, label);
  }
  const items = readDenseArray(value, MAX_VECTOR_DIM, label);
  const copy = new Float32Array(items.length);
  for (let i = 0; i < items.length; i += 1) {
    const v = items[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new RangeError(`${label}[${i}] must be a finite number.`);
    }
    copy[i] = v === 0 ? 0 : v;
  }
  return copy;
}

export function rerankCandidates(params: {
  lexical: Array<{ blockId: number; score: number }>;
  sidecar: SemanticSidecar;
  queryEmbedding: Float32Array;
  topN: number;
  blend: { enabled: boolean; wLex: number; wSem: number };
  minSemanticScore?: number;
}): {
  reranked: Array<{ blockId: number; score: number }>;
  semanticScores: Map<number, number>;
  blendedScores: Map<number, number>;
} {
  if (!isPlainObject(params)) {
    throw new TypeError('rerankCandidates params must be a plain object.');
  }

  const rawLexical = readOwnData(params, 'lexical', 'params.lexical');
  const rawSidecar = readOwnData(params, 'sidecar', 'params.sidecar');
  const rawQueryEmbedding = readOwnData(
    params,
    'queryEmbedding',
    'params.queryEmbedding'
  );
  const rawTopN = readOwnData(params, 'topN', 'params.topN');
  const rawBlend = readOwnData(params, 'blend', 'params.blend');
  const rawMinSemanticScore = readOptionalOwnData(
    params,
    'minSemanticScore',
    'params.minSemanticScore'
  );

  if (!isNonNegativeSafeInteger(rawTopN)) {
    throw new RangeError('params.topN must be a non-negative safe integer.');
  }

  if (!isPlainObject(rawBlend)) {
    throw new TypeError('params.blend must be a plain object.');
  }
  const blendEnabled = readOwnData(rawBlend, 'enabled', 'params.blend.enabled');
  const rawWLex = readOwnData(rawBlend, 'wLex', 'params.blend.wLex');
  const rawWSem = readOwnData(rawBlend, 'wSem', 'params.blend.wSem');
  if (typeof blendEnabled !== 'boolean') {
    throw new TypeError('params.blend.enabled must be a boolean.');
  }
  if (typeof rawWLex !== 'number' || !Number.isFinite(rawWLex) || rawWLex < 0 || Object.is(rawWLex, -0)) {
    throw new RangeError(
      'params.blend.wLex must be a non-negative finite number.'
    );
  }
  if (typeof rawWSem !== 'number' || !Number.isFinite(rawWSem) || rawWSem < 0 || Object.is(rawWSem, -0)) {
    throw new RangeError(
      'params.blend.wSem must be a non-negative finite number.'
    );
  }
  const denom = rawWLex + rawWSem;
  if (!Number.isFinite(denom)) {
    throw new RangeError('params.blend weights sum must be finite.');
  }

  let minSemanticScore = 0;
  if (rawMinSemanticScore !== undefined) {
    if (
      typeof rawMinSemanticScore !== 'number' ||
      !Number.isFinite(rawMinSemanticScore)
    ) {
      throw new RangeError('params.minSemanticScore must be a finite number.');
    }
    minSemanticScore = rawMinSemanticScore === 0 ? 0 : rawMinSemanticScore;
  }

  const queryEmbedding = readFloat32Array(
    rawQueryEmbedding,
    'params.queryEmbedding'
  );

  const lexicalItems = readDenseArray(
    rawLexical,
    MAX_LEXICAL_CANDIDATES,
    'params.lexical'
  );
  const lexical: Array<{ blockId: number; score: number }> = [];
  for (let i = 0; i < lexicalItems.length; i += 1) {
    const entry = lexicalItems[i];
    if (!isPlainObject(entry)) {
      throw new TypeError(`params.lexical[${i}] must be a plain object.`);
    }
    const blockId = readOwnData(
      entry,
      'blockId',
      `params.lexical[${i}].blockId`
    );
    const score = readOwnData(entry, 'score', `params.lexical[${i}].score`);
    if (!isNonNegativeSafeInteger(blockId)) {
      throw new RangeError(
        `params.lexical[${i}].blockId must be a non-negative safe integer.`
      );
    }
    // Keep score as-is: existing semantic-rerank-large-lists.test.mjs pins
    // Math.min/Math.max coercion, valueOf() call order, TypeError on Symbol/BigInt,
    // and fallback-to-1 on NaN/Infinity in minMaxRange().
    lexical.push({ blockId, score: score as number });
  }

  if (!isPlainObject(rawSidecar)) {
    throw new TypeError('params.sidecar must be a plain object.');
  }
  const rawBlocks = readOwnData(rawSidecar, 'blocks', 'params.sidecar.blocks');
  const blockItems = readDenseArray(
    rawBlocks,
    MAX_SIDECAR_BLOCKS,
    'params.sidecar.blocks'
  );
  const blockVectors = new Map<number, Float32Array>();
  for (let i = 0; i < blockItems.length; i += 1) {
    const entry = blockItems[i];
    if (!isPlainObject(entry)) {
      throw new TypeError(
        `params.sidecar.blocks[${i}] must be a plain object.`
      );
    }
    const blockId = readOwnData(
      entry,
      'blockId',
      `params.sidecar.blocks[${i}].blockId`
    );
    const rawVec = readOwnData(
      entry,
      'vector',
      `params.sidecar.blocks[${i}].vector`
    );
    if (!isNonNegativeSafeInteger(blockId)) {
      throw new RangeError(
        `params.sidecar.blocks[${i}].blockId must be a non-negative safe integer.`
      );
    }
    const vec = readVector(rawVec, `params.sidecar.blocks[${i}].vector`);
    if (!blockVectors.has(blockId)) {
      blockVectors.set(blockId, vec);
    }
  }

  const topN = Math.min(rawTopN, lexical.length);
  const head = lexical.slice(0, topN);
  const tail = lexical.slice(topN);
  const q = normalizeVector(queryEmbedding);
  const semanticScores = new Map<number, number>();
  const blendedScores = new Map<number, number>();

  const lexNorm = minMax(head.map((h) => h.score));
  const zeroVec = new Float32Array(q.length);
  const semRaw: number[] = [];
  for (const item of head) {
    const vec = blockVectors.get(item.blockId) ?? zeroVec;
    const rawSim = cosineSimilarity(q, vec);
    semRaw.push(Number.isFinite(rawSim) ? rawSim : 0);
  }
  const semNorm = minMax(semRaw);

  const wLex = denom > 0 ? rawWLex / denom : 0.7;
  const wSem = denom > 0 ? rawWSem / denom : 0.3;

  const reranked = head.map((item, idx) => {
    const sem = semNorm[idx];
    semanticScores.set(item.blockId, sem);
    if (minSemanticScore > sem) {
      blendedScores.set(item.blockId, lexNorm[idx]);
      return { blockId: item.blockId, score: lexNorm[idx] };
    }
    const blendedRaw = blendEnabled ? wLex * lexNorm[idx] + wSem * sem : sem;
    const blended = blendedRaw === 0 ? 0 : blendedRaw;
    blendedScores.set(item.blockId, blended);
    return { blockId: item.blockId, score: blended };
  });

  reranked.sort((a, b) => b.score - a.score || a.blockId - b.blockId);
  return { reranked: [...reranked, ...tail], semanticScores, blendedScores };
}

function minMax(values: number[]): number[] {
  if (values.length === 0) return values;
  const { min, max } = minMaxRange(values);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return values.map(() => 1);
  }
  const span = max - min;
  if (!Number.isFinite(span)) {
    const halfMin = min * 0.5;
    const halfSpan = max * 0.5 - halfMin;
    return values.map((v) =>
      Math.min(1, Math.max(0, (v * 0.5 - halfMin) / halfSpan))
    );
  }
  return values.map((v) => Math.min(1, Math.max(0, (v - min) / span)));
}

// Math.min(...values) passes every value as an argument and overflows the
// call stack for long lists. The minimum and the maximum are folded in two
// passes, each converting every value to a number once with unary plus in list
// order, as Math.min(...values) and then Math.max(...values) convert their
// arguments, and each folding with Math.min or Math.max, so NaN, signed zeros
// and values that are not numbers give the same result as before, and a value
// whose conversion has side effects is converted the same number of times.
// This assumes that Math.min and Math.max are the native functions.
function minMaxRange(values: number[]): { min: number; max: number } {
  let min = Infinity;
  for (const value of values) min = Math.min(min, +value);
  let max = -Infinity;
  for (const value of values) max = Math.max(max, +value);
  return { min, max };
}
