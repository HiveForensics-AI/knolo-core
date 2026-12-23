import type { SemanticSidecar } from './types.js';
import { cosineSimilarity, normalizeVector } from './cosine.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isPlainEntryRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

function snapshotDenseArray(value: unknown, label: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError(`rerankCandidates ${label} must be an array.`);
  }
  const arr = value as unknown[];
  const len = arr.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`rerankCandidates ${label} length is invalid.`);
  }
  const out = new Array<unknown>(len);
  for (let i = 0; i < len; i++) {
    if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
      throw new TypeError(`rerankCandidates ${label} must be dense.`);
    }
    out[i] = arr[i];
    if (arr.length !== len) {
      throw new TypeError(`rerankCandidates ${label} mutated during snapshot.`);
    }
  }
  return out;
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
  const rawLexical = ownField(params, 'lexical');
  const rawSidecar = ownField(params, 'sidecar');
  const rawQueryEmbedding = ownField(params, 'queryEmbedding');
  const rawTopN = ownField(params, 'topN');
  const rawBlend = ownField(params, 'blend');
  const rawMinSemanticScore = ownField(params, 'minSemanticScore');

  if (!isPlainRecord(rawSidecar)) {
    throw new TypeError('rerankCandidates sidecar must be a plain object.');
  }
  if (!isPlainRecord(rawBlend)) {
    throw new TypeError('rerankCandidates blend must be a plain object.');
  }
  if (Object.is(rawTopN, -0)) {
    throw new RangeError('rerankCandidates topN must not be -0.');
  }

  const lexicalRaw = snapshotDenseArray(rawLexical, 'lexical');
  const lexical: Array<{ blockId: number; score: number }> = [];
  for (let i = 0; i < lexicalRaw.length; i++) {
    const entry = lexicalRaw[i];
    if (!isPlainEntryRecord(entry)) {
      throw new TypeError('rerankCandidates lexical entries must be plain objects.');
    }
    lexical.push({
      blockId: ownField(entry, 'blockId') as number,
      score: ownField(entry, 'score') as number,
    });
  }

  const sidecarBlocksRaw = snapshotDenseArray(
    ownField(rawSidecar, 'blocks'),
    'sidecar.blocks'
  );
  const blockVectors = new Map<number, unknown>();
  for (let i = 0; i < sidecarBlocksRaw.length; i++) {
    const entry = sidecarBlocksRaw[i];
    if (!isPlainEntryRecord(entry)) {
      throw new TypeError('rerankCandidates sidecar blocks must be plain objects.');
    }
    const blockId = ownField(entry, 'blockId') as number;
    if (!blockVectors.has(blockId)) {
      blockVectors.set(blockId, ownField(entry, 'vector'));
    }
  }

  const topN =
    rawTopN === Infinity
      ? lexical.length
      : typeof rawTopN === 'number' && Number.isFinite(rawTopN)
        ? Math.min(Math.max(0, Math.floor(rawTopN)), lexical.length)
        : 0;
  const head = lexical.slice(0, topN);
  const tail = lexical.slice(topN);
  const q = normalizeVector(rawQueryEmbedding as Float32Array);
  const semanticScores = new Map<number, number>();
  const blendedScores = new Map<number, number>();

  const lexNorm = minMax(head.map((h) => h.score));
  const semRaw: number[] = [];
  for (const item of head) {
    const rawVec = blockVectors.get(item.blockId);
    const vec = rawVec
      ? normalizeVector(rawVec as Float32Array)
      : new Float32Array(q.length);
    semRaw.push(cosineSimilarity(q, vec));
  }
  const semNorm = minMax(semRaw);

  const blendEnabled = ownField(rawBlend, 'enabled') === true;
  const rawLex = ownField(rawBlend, 'wLex');
  const rawSem = ownField(rawBlend, 'wSem');
  let wLex = 0.7;
  let wSem = 0.3;
  if (
    typeof rawLex === 'number' &&
    typeof rawSem === 'number' &&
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
  const minSemanticScore =
    typeof rawMinSemanticScore === 'number' ? rawMinSemanticScore : 0;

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
  const span = max - min;
  if (Number.isFinite(span)) {
    return values.map((v) => Math.min(1, Math.max(0, (v - min) / span)));
  }
  const halfMin = min * 0.5;
  const halfSpan = max * 0.5 - halfMin;
  return values.map((v) =>
    Math.min(1, Math.max(0, (v * 0.5 - halfMin) / halfSpan))
  );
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
