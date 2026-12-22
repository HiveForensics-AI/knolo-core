// src/quality/similarity.ts
import { normalize } from '../tokenize.js';

const setValuesMethod = Set.prototype.values;

function snapshotRealSet(value: unknown): Set<string> | null {
  if (!value || typeof value !== 'object') return null;
  try {
    const iter = setValuesMethod.call(value) as IterableIterator<string>;
    const out = new Set<string>();
    for (const item of iter) out.add(item);
    return out;
  } catch {
    return null;
  }
}

export function ngramSet(s: string, n = 5): Set<string> {
  if (typeof s !== 'string') {
    throw new TypeError('n-gram input must be a string.');
  }
  if (
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    Object.is(n, -0) ||
    n < 1
  ) {
    throw new RangeError('n-gram size must be a positive integer.');
  }
  const t = normalize(s);
  const out = new Set<string>();
  if (t.length < n) {
    if (t) out.add(t);
    return out;
  }
  for (let i = 0; i <= t.length - n; i++) out.add(t.slice(i, i + n));
  return out;
}

export function jaccardFromSets(a: Set<string>, b: Set<string>): number {
  const snapA = snapshotRealSet(a);
  const snapB = snapshotRealSet(b);
  if (!snapA || !snapB) {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  if (snapA.size === 0 && snapB.size === 0) return 1;
  let inter = 0;
  for (const x of snapA) if (snapB.has(x)) inter++;
  const uni = snapA.size + snapB.size - inter;
  return uni ? inter / uni : 0;
}

export function jaccard5(s1: string, s2: string): number {
  return jaccardFromSets(ngramSet(s1, 5), ngramSet(s2, 5));
}
