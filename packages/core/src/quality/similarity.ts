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

/** Visit overlapping windows without allocating a character array per window. */
export function forEachNgram(
  s: string,
  n: number,
  visit: (gram: string) => void
): void {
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
  const text = normalize(s).trim();
  if (!text) return;

  // Move both UTF-16 offsets by one Unicode code point at a time. For a
  // short string the first window is the whole string, even when n is huge.
  let end = 0;
  for (let i = 0; i < n && end < text.length; i++) {
    end += text.codePointAt(end)! > 0xffff ? 2 : 1;
  }
  visit(text.slice(0, end));
  for (let start = 0; end < text.length;) {
    start += text.codePointAt(start)! > 0xffff ? 2 : 1;
    end += text.codePointAt(end)! > 0xffff ? 2 : 1;
    visit(text.slice(start, end));
  }
}

export function ngramSet(s: string, n = 5): Set<string> {
  const out = new Set<string>();
  forEachNgram(s, n, (gram) => out.add(gram));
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
