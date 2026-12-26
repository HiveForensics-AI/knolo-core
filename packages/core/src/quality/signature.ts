// src/quality/signature.ts
// "KNS" — simple, deterministic lexical numeric signature for tie-breaking.
const PRIMES = [257, 263, 269] as const;

export type KNSSignature = [number, number, number];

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

function isThreeElementArray(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value) && value.length === PRIMES.length;
  } catch {
    return false;
  }
}

export function knsDistance(a: KNSSignature, b: KNSSignature): number {
  if (!isThreeElementArray(a) || !isThreeElementArray(b)) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  // circular distance on a mod prime, averaged & normalized to 0..1
  let acc = 0;
  for (let i = 0; i < PRIMES.length; i++) {
    if (a.length !== PRIMES.length || b.length !== PRIMES.length) {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (
      !Object.prototype.hasOwnProperty.call(a, i) ||
      !Object.prototype.hasOwnProperty.call(b, i)
    ) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    const av = a[i];
    const bv = b[i];
    if (a.length !== PRIMES.length || b.length !== PRIMES.length) {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (
      typeof av !== 'number' ||
      typeof bv !== 'number' ||
      !Number.isFinite(av) ||
      !Number.isFinite(bv) ||
      Object.is(av, -0) ||
      Object.is(bv, -0)
    ) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    const p = PRIMES[i];
    const da = ((av % p) + p) % p;
    const db = ((bv % p) + p) % p;
    const diff = (((da - db) % p) + p) % p;
    const circ = Math.min(diff, p - diff) / p;
    acc += circ;
  }
  if (a.length !== PRIMES.length || b.length !== PRIMES.length) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  return acc / PRIMES.length;
}
