import type { SemanticSidecar } from './types.js';
import { cosineSimilarity, normalizeVector } from './cosine.js';

const OBJECT_PROTO = Object.prototype;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_TO_STRING = Error.prototype.toString;
const NOOP = (): void => {};
const SENTINEL_TARGET = {};
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try { DATE_GET_TIME.call(value); return true; } catch {}
  try { REGEXP_EXEC.call(value, ''); return true; } catch {}
  if (MAP_SIZE) { try { MAP_SIZE.call(value); return true; } catch {} }
  if (SET_SIZE) { try { SET_SIZE.call(value); return true; } catch {} }
  if (ARRAY_BUFFER_BYTE_LENGTH) { try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) { try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch {}
  try { WEAK_SET_HAS.call(value, value); return true; } catch {}
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch {}
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch {} }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch {} }
  try { NUMBER_VALUE_OF.call(value); return true; } catch {}
  try { STRING_VALUE_OF.call(value); return true; } catch {}
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch {}
  try { SYMBOL_VALUE_OF.call(value); return true; } catch {}
  if (BIGINT_VALUE_OF) { try { BIGINT_VALUE_OF.call(value); return true; } catch {} }
  try {
    if (typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError === 'function' && (Error as unknown as { isError: (v: unknown) => boolean }).isError(value)) {
      return true;
    }
  } catch {}
  try {
    if (Object.prototype.toString.call(value) === '[object Error]') {
      ERROR_TO_STRING.call(value);
      return true;
    }
  } catch {}
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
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
  if (!isPlainRecord(params)) {
    throw new TypeError('rerankCandidates params must be a plain object.');
  }
  const lexicalInput = ownField(params, 'lexical');
  const sidecarInput = ownField(params, 'sidecar');
  const queryEmbeddingInput = ownField(params, 'queryEmbedding');
  const rawTopN = ownField(params, 'topN');
  const blendInput = ownField(params, 'blend');
  const rawMinSem = ownField(params, 'minSemanticScore');

  if (!Array.isArray(lexicalInput)) {
    throw new TypeError('rerankCandidates params.lexical must be an array.');
  }
  const lexical: Array<{ blockId: number; score: number }> = [];
  for (let i = 0; i < lexicalInput.length; i += 1) {
    if (!HAS_OWN.call(lexicalInput, i)) {
      throw new TypeError('rerankCandidates params.lexical must not be sparse.');
    }
    const item = lexicalInput[i];
    if (!isPlainRecord(item)) {
      throw new TypeError('rerankCandidates lexical entries must be plain objects.');
    }
    const blockId = ownField(item, 'blockId');
    const score = ownField(item, 'score');
    if (typeof blockId !== 'number') {
      throw new TypeError('rerankCandidates lexical entries require numeric blockId.');
    }
    lexical.push({ blockId, score: score as number });
  }

  if (!isPlainRecord(sidecarInput) || !Array.isArray(ownField(sidecarInput, 'blocks'))) {
    throw new TypeError('rerankCandidates params.sidecar must be a plain object with a blocks array.');
  }
  const sidecarBlocks = ownField(sidecarInput, 'blocks') as unknown[];
  if (!isPlainRecord(blendInput)) {
    throw new TypeError('rerankCandidates params.blend must be a plain object.');
  }
  const blendEnabled = ownField(blendInput, 'enabled');
  const rawLex = ownField(blendInput, 'wLex') as number;
  const rawSem = ownField(blendInput, 'wSem') as number;
  const minSemanticScore =
    rawMinSem === undefined
      ? 0
      : typeof rawMinSem === 'number' && !Object.is(rawMinSem, -0) && Number.isFinite(rawMinSem)
        ? rawMinSem
        : 0;

  const topN =
    rawTopN === Infinity
      ? lexical.length
      : typeof rawTopN === 'number' && Number.isFinite(rawTopN) && !Object.is(rawTopN, -0)
        ? Math.min(Math.max(0, Math.floor(rawTopN)), lexical.length)
        : 0;
  const head = lexical.slice(0, topN);
  const tail = lexical.slice(topN);
  const q = normalizeVector(queryEmbeddingInput as Float32Array);
  const semanticScores = new Map<number, number>();
  const blendedScores = new Map<number, number>();

  const blockVectors = new Map<number, number[]>();
  for (let i = 0; i < sidecarBlocks.length; i += 1) {
    if (!HAS_OWN.call(sidecarBlocks, i)) {
      throw new TypeError('rerankCandidates sidecar.blocks must not be sparse.');
    }
    const block = sidecarBlocks[i];
    if (!isPlainRecord(block)) {
      throw new TypeError('rerankCandidates sidecar blocks must be plain objects.');
    }
    const blockId = ownField(block, 'blockId') as number;
    const vector = ownField(block, 'vector') as number[];
    if (!blockVectors.has(blockId)) {
      blockVectors.set(blockId, vector);
    }
  }

  const lexNorm = minMax(head.map((h) => h.score));
  const semRaw: number[] = [];
  for (const item of head) {
    const rawVec = blockVectors.get(item.blockId);
    const vec = rawVec ? normalizeVector(rawVec as unknown as Float32Array) : new Float32Array(q.length);
    semRaw.push(cosineSimilarity(q, vec));
  }
  const semNorm = minMax(semRaw);
  let wLex = 0.7;
  let wSem = 0.3;
  if (
    Number.isFinite(rawLex) &&
    Number.isFinite(rawSem) &&
    rawLex >= 0 &&
    rawSem >= 0 &&
    !Object.is(rawLex, -0) &&
    !Object.is(rawSem, -0)
  ) {
    const scale = Math.max(rawLex, rawSem);
    if (scale > 0) {
      const sLex = rawLex / scale;
      const sSem = rawSem / scale;
      const denom = sLex + sSem;
      wLex = sLex / denom;
      wSem = sSem / denom;
    }
  }

  const reranked = head.map((item, idx) => {
    const sem = semNorm[idx];
    semanticScores.set(item.blockId, sem);
    if (minSemanticScore > sem) {
      blendedScores.set(item.blockId, lexNorm[idx]);
      return { blockId: item.blockId, score: lexNorm[idx] };
    }
    const blended = blendEnabled ? wLex * lexNorm[idx] + wSem * sem : sem;
    blendedScores.set(item.blockId, blended);
    return { blockId: item.blockId, score: blended };
  });

  reranked.sort((a, b) => b.score - a.score || a.blockId - b.blockId);
  return { reranked: [...reranked, ...tail], semanticScores, blendedScores };
}

function minMax(values: number[]): number[] {
  if (values.length === 0) return values;
  const { min, max } = minMaxRange(values);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return values.map(() => 1);
  return values.map((v) => Math.min(1, Math.max(0, (v - min) / (max - min))));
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
