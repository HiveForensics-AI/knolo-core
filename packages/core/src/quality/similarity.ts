// src/quality/similarity.ts
import { normalize } from '../tokenize.js';

export function ngramSet(s: string, n = 5): Set<string> {
  if (typeof s !== 'string') {
    throw new TypeError('n-gram input must be a string.');
  }
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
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

const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const SET_HAS = Set.prototype.has;
const SET_VALUES = Set.prototype.values;

function setSize(value: unknown): number | null {
  if (!value || typeof value !== 'object' || !SET_SIZE) return null;
  try {
    return SET_SIZE.call(value) as number;
  } catch {
    return null;
  }
}

export function jaccardFromSets(a: Set<string>, b: Set<string>): number {
  const sizeA = setSize(a);
  const sizeB = setSize(b);
  if (sizeA === null || sizeB === null) {
    throw new TypeError('Jaccard inputs must be Set instances.');
  }
  if (sizeA === 0 && sizeB === 0) return 1;
  let inter = 0;
  for (const x of SET_VALUES.call(a)) {
    if (SET_HAS.call(b, x)) inter++;
  }
  const uni = sizeA + sizeB - inter;
  return uni ? inter / uni : 0;
}

export function jaccard5(s1: string, s2: string): number {
  return jaccardFromSets(ngramSet(s1, 5), ngramSet(s2, 5));
}
