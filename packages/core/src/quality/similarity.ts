// src/quality/similarity.ts
import { normalize } from '../tokenize.js';

export function ngramSet(s: string, n = 5): Set<string> {
  if (typeof s !== 'string') {
    throw new TypeError('n-gram input must be a string.');
  }
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) {
    throw new RangeError('n-gram size must be a positive integer.');
  }
  const t = normalize(s);
  const out = new Set<string>();
  // Slice by code point, not UTF-16 code unit, so astral letters that
  // survive normalize() are never split into lone surrogates.
  const chars = [...t];
  if (chars.length < n) {
    if (t) out.add(t);
    return out;
  }
  for (let i = 0; i <= chars.length - n; i++) {
    out.add(chars.slice(i, i + n).join(''));
  }
  return out;
}

export function jaccardFromSets(a: Set<string>, b: Set<string>): number {
  if (!(a instanceof Set) || !(b instanceof Set)) {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const uni = a.size + b.size - inter;
  return uni ? inter / uni : 0;
}

export function jaccard5(s1: string, s2: string): number {
  return jaccardFromSets(ngramSet(s1, 5), ngramSet(s2, 5));
}
