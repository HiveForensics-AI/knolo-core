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
  const t = normalize(s);
  const out = new Set<string>();
  // Only blank text has no n-grams. Outer spaces stay: normalize() turns a final
  // period into one, and stored V4 receipts replay a ranking that counts it.
  if (!t.trim()) return out;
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
  const snapA = snapshotRealStringSet(a);
  const snapB = snapshotRealStringSet(b);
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
