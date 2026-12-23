// src/quality/similarity.ts
import { normalize } from '../tokenize.js';

const REFLECT_APPLY = Reflect.apply;
const SET_VALUES = Set.prototype.values;
const SET_ITER_NEXT = Object.getPrototypeOf(new Set().values()).next as (
  this: SetIterator<unknown>
) => IteratorResult<unknown>;

function snapshotStringSet(input: unknown): Set<string> {
  if (!input || typeof input !== 'object') {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  let iter: SetIterator<unknown>;
  try {
    iter = REFLECT_APPLY(SET_VALUES, input, []) as SetIterator<unknown>;
  } catch {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  const snap = new Set<string>();
  for (;;) {
    const step = REFLECT_APPLY(SET_ITER_NEXT, iter, []);
    if (step.done) break;
    if (typeof step.value !== 'string') {
      throw new TypeError('Jaccard Set elements must be strings.');
    }
    snap.add(step.value);
  }
  return snap;
}

export function ngramSet(s: string, n = 5): Set<string> {
  if (typeof s !== 'string') {
    throw new TypeError('n-gram input must be a string.');
  }
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) {
    throw new RangeError('n-gram size must be a positive safe integer.');
  }
  const t = normalize(s);
  const out = new Set<string>();
  if (!t) return out;
  const chars = Array.from(t);
  if (chars.length < n) {
    out.add(t);
    return out;
  }
  for (let i = 0; i <= chars.length - n; i++) {
    out.add(chars.slice(i, i + n).join(''));
  }
  return out;
}

export function jaccardFromSets(a: Set<string>, b: Set<string>): number {
  const sa = snapshotStringSet(a);
  const sb = snapshotStringSet(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  const uni = sa.size + sb.size - inter;
  return uni ? inter / uni : 0;
}

export function jaccard5(s1: string, s2: string): number {
  return jaccardFromSets(ngramSet(s1, 5), ngramSet(s2, 5));
}
