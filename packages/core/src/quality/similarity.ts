// src/quality/similarity.ts
import { normalize } from '../tokenize.js';

const setForEachMethod = Set.prototype.forEach;

function snapshotRealStringSet(value: unknown): Set<string> | null {
  if (!value || typeof value !== 'object') return null;
  const out = new Set<string>();
  let invalidElement = false;
  try {
    setForEachMethod.call(value, (item: unknown) => {
      if (typeof item !== 'string') {
        invalidElement = true;
        return;
      }
      out.add(item);
    });
  } catch {
    return null;
  }
  if (invalidElement) {
    throw new TypeError('Jaccard Set inputs must contain only strings.');
  }
  return out;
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
  const t = normalize(s).trim();
  const out = new Set<string>();
  if (!t) return out;
  const chars = Array.from(t);
  if (chars.length < n) {
    out.add(t);
    return out;
  }
  if (chars.length === t.length) {
    // No surrogate pairs: slices of the text are the same n-grams, much faster.
    for (let i = 0; i <= t.length - n; i++) out.add(t.slice(i, i + n));
    return out;
  }
  for (let i = 0; i <= chars.length - n; i++) {
    out.add(chars.slice(i, i + n).join(''));
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const uni = a.size + b.size - inter;
  return uni ? inter / uni : 0;
}

export function jaccardFromSets(a: Set<string>, b: Set<string>): number {
  const snapA = snapshotRealStringSet(a);
  const snapB = snapshotRealStringSet(b);
  if (!snapA || !snapB) {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  return jaccard(snapA, snapB);
}

export function jaccard5(s1: string, s2: string): number {
  return jaccard(ngramSet(s1, 5), ngramSet(s2, 5));
}
