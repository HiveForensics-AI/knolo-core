// src/quality/signature.ts
// "KNS" — simple, deterministic lexical numeric signature for tie-breaking.
const PRIMES = Object.freeze([257, 263, 269] as const);
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

export type KNSSignature = [number, number, number];

function snapshotSignature(value: unknown): [number, number, number] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  if (!isArr) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  const arr = value as unknown[];
  const initialLen = arr.length;
  if (initialLen !== PRIMES.length || Object.is(initialLen, -0)) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  const snap: number[] = [0, 0, 0];
  for (let i = 0; i < PRIMES.length; i++) {
    if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    const item = arr[i];
    if (arr.length !== PRIMES.length) {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (
      typeof item !== 'number' ||
      !Number.isFinite(item) ||
      Object.is(item, -0)
    ) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    snap[i] = item;
  }
  if (arr.length !== PRIMES.length) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  return [snap[0], snap[1], snap[2]];
}

export function knsSignature(s: string): KNSSignature {
  if (typeof s !== 'string') {
    throw new TypeError('KNS signature input must be a string.');
  }
  let s1 = 0, s2 = 0, s3 = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    s1 = (s1 + code) % PRIMES[0];
    s2 = (s2 + code * (i + 1)) % PRIMES[1];
    s3 = (s3 + ((code << 1) ^ (i + 7))) % PRIMES[2];
  }
  return [s1, s2, s3];
}

export function knsDistance(a: KNSSignature, b: KNSSignature): number {
  const sa = snapshotSignature(a);
  const sb = snapshotSignature(b);
  // circular distance on a mod prime, averaged & normalized to 0..1
  let acc = 0;
  for (let i = 0; i < PRIMES.length; i++) {
    const p = PRIMES[i];
    const da = ((sa[i] % p) + p) % p;
    const db = ((sb[i] % p) + p) % p;
    const diff = (((da - db) % p) + p) % p;
    const circ = Math.min(diff, p - diff) / p;
    acc += circ;
  }
  return acc / PRIMES.length;
}
