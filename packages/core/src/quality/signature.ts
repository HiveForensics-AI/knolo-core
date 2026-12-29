// src/quality/signature.ts
// "KNS" — simple, deterministic lexical numeric signature for tie-breaking.
const PRIMES = [257, 263, 269] as const;
const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;
const TUPLE_ERROR_MESSAGE = 'KNS signatures must be 3-element numeric tuples.';
const ELEMENT_ERROR_MESSAGE = 'KNS signature elements must be finite numbers.';

export type KNSSignature = [number, number, number];

export function knsSignature(s: string): KNSSignature {
  if (typeof s !== 'string') {
    throw new TypeError('KNS signature input must be a string.');
  }
  let s1 = 0,
    s2 = 0,
    s3 = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    s1 = (s1 + code) % PRIMES[0];
    s2 = (s2 + code * (i + 1)) % PRIMES[1];
    s3 = (s3 + ((code << 1) ^ (i + 7))) % PRIMES[2];
  }
  return [s1, s2, s3];
}

function assertTupleArray(tuple: unknown): asserts tuple is unknown[] {
  let isArray = false;
  try {
    isArray = Array.isArray(tuple);
  } catch {
    throw new TypeError(TUPLE_ERROR_MESSAGE);
  }
  if (!isArray) {
    throw new TypeError(TUPLE_ERROR_MESSAGE);
  }
}

function assertTupleLength(tuple: unknown[]): void {
  let len: unknown;
  try {
    len = tuple.length;
  } catch {
    throw new TypeError(TUPLE_ERROR_MESSAGE);
  }
  if (typeof len !== 'number' || len !== PRIMES.length) {
    throw new TypeError(TUPLE_ERROR_MESSAGE);
  }
}

function readOwnCoordinateValue(tuple: unknown[], index: number): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(tuple, String(index));
  } catch {
    throw new RangeError(ELEMENT_ERROR_MESSAGE);
  }
  if (!desc) {
    throw new RangeError(ELEMENT_ERROR_MESSAGE);
  }
  if (reflectApply(hasOwn, desc, ['value'])) {
    return desc.value;
  }
  const getter = reflectApply(hasOwn, desc, ['get']) ? desc.get : undefined;
  if (typeof getter === 'function') {
    try {
      return reflectApply(getter, tuple, []);
    } catch {
      throw new RangeError(ELEMENT_ERROR_MESSAGE);
    }
  }
  return undefined;
}

export function knsDistance(a: KNSSignature, b: KNSSignature): number {
  assertTupleArray(a);
  assertTupleArray(b);
  assertTupleLength(a);
  assertTupleLength(b);
  // circular distance on a mod prime, averaged & normalized to 0..1
  let acc = 0;
  for (let i = 0; i < PRIMES.length; i++) {
    assertTupleLength(a);
    assertTupleLength(b);
    const av = readOwnCoordinateValue(a, i);
    const bv = readOwnCoordinateValue(b, i);
    assertTupleLength(a);
    assertTupleLength(b);
    if (
      typeof av !== 'number' ||
      typeof bv !== 'number' ||
      !Number.isFinite(av) ||
      !Number.isFinite(bv) ||
      Object.is(av, -0) ||
      Object.is(bv, -0)
    ) {
      throw new RangeError(ELEMENT_ERROR_MESSAGE);
    }
    const p = PRIMES[i];
    const da = ((av % p) + p) % p;
    const db = ((bv % p) + p) % p;
    const diff = (((da - db) % p) + p) % p;
    const circ = Math.min(diff, p - diff) / p;
    acc += circ;
  }
  assertTupleLength(a);
  assertTupleLength(b);
  return acc / PRIMES.length;
}
