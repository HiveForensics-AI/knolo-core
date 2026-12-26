import { parseKiteCertificate } from './certificate.js';
import { KiteError } from './errors.js';
import { parseKiteDelta } from './rules.js';
import {
  KITE_VERDICTS,
  type KiteCertificate,
  type KiteSessionResult,
  type KiteVerdict,
} from './types.js';

type SnappedNextResult = {
  stateRoot: string;
  question: string;
  asOf: string | null;
  semanticRoot: string | null;
  verdict: KiteVerdict;
  obligationIds: string[];
  negativeCollections: string[];
};

const VALID_VERDICTS = new Set<string>(KITE_VERDICTS);

export function reviewKiteDelta(input: {
  certificate: unknown;
  delta: unknown;
  next: KiteSessionResult;
}): {
  invalidated: boolean;
  verdict: KiteVerdict;
  fullVerdict: KiteVerdict;
  same: boolean;
} {
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta review input must be an object.',
      'input'
    );
  }
  let rawCertificate: unknown;
  let rawDelta: unknown;
  let rawNext: unknown;
  try {
    rawCertificate = ownField(input, 'certificate');
    rawDelta = ownField(input, 'delta');
    rawNext = ownField(input, 'next');
  } catch (error) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta review input fields could not be read.',
      'input',
      error
    );
  }

  const certificate = parseKiteCertificate(rawCertificate);
  const delta = parseKiteDelta(rawDelta);
  const next = snapshotNextResult(rawNext);

  if (delta.fromStateRoot !== certificate.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta fromStateRoot does not match the certificate.',
      'delta.fromStateRoot'
    );
  }
  if (delta.toStateRoot !== next.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta toStateRoot does not match the next image.',
      'delta.toStateRoot'
    );
  }
  assertSameContract(certificate, next);
  const invalidated =
    overlaps(delta.changedObligationIds, certificate.obligationIds) ||
    overlaps(delta.retractedSources, certificate.sourcePartitions) ||
    overlaps(delta.insertedCollections, certificate.negativeCollections);
  const fullVerdict = next.verdict;
  const verdict = invalidated ? fullVerdict : certificate.verdict;
  return {
    invalidated,
    verdict,
    fullVerdict,
    same: verdict === fullVerdict,
  };
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return !hasExoticBrand(value);
}

function snapshotDenseStringList(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  const len = value.length;
  const copy: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
    if (!own(value, i)) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must not be sparse.`,
        path
      );
    }
    const item = value[i];
    if (value.length !== len) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must contain only strings.`,
        path
      );
    }
    copy.push(item);
  }
  if (value.length !== len) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} length changed during validation.`,
      path
    );
  }
  return copy;
}

function snapshotNextResult(value: unknown): SnappedNextResult {
  if (!isObjectRecord(value)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result must be an object.',
      'next'
    );
  }
  const safeRead = (obj: object, key: string, path: string): unknown => {
    try {
      return ownField(obj, key);
    } catch (error) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `Failed to read ${path}.`,
        path,
        error
      );
    }
  };
  const stateRoot = safeRead(value, 'stateRoot', 'next.stateRoot');
  if (
    typeof stateRoot !== 'string' ||
    stateRoot.length === 0 ||
    stateRoot.includes('\u0000') ||
    hasLoneSurrogate(stateRoot)
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result stateRoot must be a non-empty valid UTF-16 string.',
      'next.stateRoot'
    );
  }
  const question = safeRead(value, 'question', 'next.question');
  if (
    typeof question !== 'string' ||
    question.includes('\u0000') ||
    hasLoneSurrogate(question)
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result question must be a valid UTF-16 string.',
      'next.question'
    );
  }
  const asOf = safeRead(value, 'asOf', 'next.asOf');
  if (
    asOf !== null &&
    (typeof asOf !== 'string' ||
      asOf.includes('\u0000') ||
      hasLoneSurrogate(asOf))
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result asOf must be a valid UTF-16 string or null.',
      'next.asOf'
    );
  }
  const semanticRoot = safeRead(value, 'semanticRoot', 'next.semanticRoot');
  if (
    semanticRoot !== null &&
    (typeof semanticRoot !== 'string' ||
      semanticRoot.includes('\u0000') ||
      hasLoneSurrogate(semanticRoot))
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result semanticRoot must be a valid UTF-16 string or null.',
      'next.semanticRoot'
    );
  }
  const verdict = safeRead(value, 'verdict', 'next.verdict');
  if (typeof verdict !== 'string' || !VALID_VERDICTS.has(verdict)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result verdict must be a valid KITE verdict.',
      'next.verdict'
    );
  }
  const dependencies = safeRead(value, 'dependencies', 'next.dependencies');
  if (!isObjectRecord(dependencies)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result dependencies must be an object.',
      'next.dependencies'
    );
  }
  const rawObligationIds = safeRead(
    dependencies,
    'obligationIds',
    'next.obligationIds'
  );
  assertNotHugeSparse(rawObligationIds, 'next.obligationIds');
  const obligationIds = snapshotDenseStringList(
    rawObligationIds,
    'next.obligationIds'
  );
  assertCleanStrings(obligationIds, 'next.obligationIds');
  const rawNegativeCollections = safeRead(
    dependencies,
    'negativeCollections',
    'next.negativeCollections'
  );
  assertNotHugeSparse(rawNegativeCollections, 'next.negativeCollections');
  const negativeCollections = snapshotDenseStringList(
    rawNegativeCollections,
    'next.negativeCollections'
  );
  assertCleanStrings(negativeCollections, 'next.negativeCollections');
  return {
    stateRoot,
    question,
    asOf,
    semanticRoot,
    verdict: verdict as KiteVerdict,
    obligationIds,
    negativeCollections,
  };
}

/**
 * A reused verdict is only meaningful for the same question, asOf,
 * semanticRoot, and obligation/negative-collection sets. Otherwise the
 * certificate answers a different contract.
 */
function assertSameContract(
  certificate: KiteCertificate,
  next: SnappedNextResult
): void {
  if (next.question !== certificate.question) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result answers a different question than the certificate.',
      'next.question'
    );
  }
  if (next.asOf !== certificate.asOf) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different asOf than the certificate.',
      'next.asOf'
    );
  }
  if (next.semanticRoot !== certificate.semanticRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different semanticRoot than the certificate.',
      'next.semanticRoot'
    );
  }
  if (!sameList(next.obligationIds, certificate.obligationIds)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    );
  }
  if (!sameList(next.negativeCollections, certificate.negativeCollections)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses different negative collections than the certificate.',
      'next.negativeCollections'
    );
  }
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function overlaps(left: readonly string[], right: readonly string[]): boolean {
  const known = new Set(right);
  return left.some((item) => known.has(item));
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertNotHugeSparse(value: unknown, path: string): void {
  if (!Array.isArray(value)) return;
  let len: number;
  try {
    len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new KiteError('KITE_DELTA_INVALID', `${path} length is invalid.`, path);
    }
    if (len > 10_000 && Object.keys(value).length < len) {
      throw new KiteError('KITE_DELTA_INVALID', `${path} must not be sparse.`, path);
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError('KITE_DELTA_INVALID', `${path} could not be read.`, path, error);
  }
}

function assertCleanStrings(values: readonly string[], path: string): void {
  for (const item of values) {
    if (item.includes('\u0000') || hasLoneSurrogate(item)) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must not contain NUL bytes or lone UTF-16 surrogates.`,
        path
      );
    }
  }
}
