// src/quality/diversify.ts
import { jaccard5 } from './similarity.js';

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

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

export type HitLike = { blockId: number; score: number; text: string; source?: string };

export type DiversifyOptions = {
  k: number;
  lambda?: number;      // trade-off relevance vs novelty
  simThreshold?: number; // near-duplicate cutoff
  sim?: (a: HitLike, b: HitLike) => number;
};

export function diversifyAndDedupe(
  hits: HitLike[],
  opts: DiversifyOptions
): HitLike[] {
  if (!isPlainRecord(opts)) {
    throw new TypeError('Diversify options must be a plain object.');
  }
  const rawK = ownField(opts, 'k');
  const rawLambda = ownField(opts, 'lambda');
  const rawThreshold = ownField(opts, 'simThreshold');
  const rawSim = ownField(opts, 'sim');
  if (rawSim !== undefined && typeof rawSim !== 'function') {
    throw new TypeError('Diversify sim option must be a function.');
  }
  const sim =
    (rawSim as ((a: HitLike, b: HitLike) => number) | undefined) ??
    ((a: HitLike, b: HitLike) => jaccard5(a.text, b.text));
  const limit =
    typeof rawK === 'number' && Number.isFinite(rawK) && !Object.is(rawK, -0)
      ? Math.max(0, Math.floor(rawK))
      : 0;
  if (limit === 0 || !isArraySafe(hits)) return [];
  const len = hits.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len <= 0 ||
    Object.is(len, -0)
  ) {
    return [];
  }
  const safeLambda =
    typeof rawLambda === 'number' && Number.isFinite(rawLambda)
      ? Math.min(1, Math.max(0, rawLambda))
      : 0.8;
  const threshold =
    typeof rawThreshold === 'number' && Number.isFinite(rawThreshold)
      ? rawThreshold
      : 0.92;

  const pool: Array<{ hit: HitLike; blockId: number; score: number }> = [];
  for (let i = 0; i < len; i++) {
    if (!REFLECT_APPLY(HAS_OWN, hits, [i])) continue;
    const item = hits[i];
    if (hits.length !== len) {
      throw new TypeError('Diversify hits array mutated during processing.');
    }
    if (!isPlainRecord(item)) continue;
    const score = ownField(item, 'score');
    const blockId = ownField(item, 'blockId');
    if (
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      typeof blockId !== 'number' ||
      !Number.isFinite(blockId)
    ) {
      continue;
    }
    pool.push({ hit: item as unknown as HitLike, blockId, score });
  }
  pool.sort((a, b) => b.score - a.score || a.blockId - b.blockId);

  const kept: HitLike[] = [];

  while (pool.length && kept.length < limit) {
    // compute MMR for current pool against kept
    let bestIdx = -1;
    let bestMMR = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const entry = pool[i];
      let maxSim = 0;
      let duplicate = false;
      for (const s of kept) {
        const v = sim(entry.hit, s);
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        if (v > maxSim) maxSim = v;
        if (v >= threshold) {
          duplicate = true;
          break;
        }
      }
      // skip near-duplicates
      if (duplicate) continue;
      const mmr = safeLambda * entry.score - (1 - safeLambda) * maxSim;
      if (bestIdx === -1 || mmr > bestMMR) {
        bestMMR = mmr;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    kept.push(pool.splice(bestIdx, 1)[0].hit);
  }

  return kept;
}
