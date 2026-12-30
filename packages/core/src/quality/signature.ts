// src/quality/signature.ts
// "KNS" - simple, deterministic lexical numeric signature for tie-breaking.
const PRIMES = [257, 263, 269] as const;

const IS_ARRAY = Array.isArray;
const OBJ_GET_OWN_DESC = Object.getOwnPropertyDescriptor;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;

export type KNSSignature = [number, number, number];

function snapshotKnsTuple(tuple: unknown): KNSSignature {
  let isArr = false;
  try {
    isArr = IS_ARRAY(tuple);
  } catch {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  if (!isArr) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  const arr = tuple as unknown[];
  let startLen: unknown;
  try {
    startLen = arr.length;
  } catch {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  if (!Object.is(startLen, PRIMES.length)) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < PRIMES.length; i += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = OBJ_GET_OWN_DESC(arr, String(i));
    } catch {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (!desc) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    let val: unknown;
    try {
      if (REFLECT_APPLY(HAS_OWN, desc, ['get'])) {
        val =
          typeof desc.get === 'function'
            ? REFLECT_APPLY(desc.get, arr, [])
            : undefined;
      } else {
        val = desc.value;
      }
    } catch {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    let midLen: unknown;
    try {
      midLen = arr.length;
    } catch {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (!Object.is(midLen, PRIMES.length)) {
      throw new TypeError('KNS signatures must be 3-element numeric tuples.');
    }
    if (
      typeof val !== 'number' ||
      !Number.isFinite(val) ||
      Object.is(val, -0)
    ) {
      throw new RangeError('KNS signature elements must be finite numbers.');
    }
    out[i] = val;
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  if (!Object.is(endLen, PRIMES.length)) {
    throw new TypeError('KNS signatures must be 3-element numeric tuples.');
  }
  return out;
}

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

export function knsDistance(a: KNSSignature, b: KNSSignature): number {
  const sa = snapshotKnsTuple(a);
  const sb = snapshotKnsTuple(b);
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
