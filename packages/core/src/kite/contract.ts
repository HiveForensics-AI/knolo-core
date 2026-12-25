import { KiteError } from './errors.js';
import {
  KITE_BOUNDS,
  KITE_CONDITION_KINDS,
  KITE_CONTRACT_FORMAT,
  type KiteBounds,
  type KiteConditionKind,
  type KiteContract,
  type KiteObligation,
} from './types.js';

const ID = /^[a-z][a-z0-9-]{0,63}$/;
// Words of any alphabet. A mark, such as a Hindi vowel sign, follows a letter.
const TERM =
  /^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[ -][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u;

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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !hasExoticBrand(value);
}

function hasExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[]
): boolean {
  const keys = Object.keys(record);
  if (keys.length !== expected.length) return false;
  for (const key of expected) {
    if (!HAS_OWN.call(record, key)) return false;
  }
  return true;
}

export function parseKiteContract(input: unknown): KiteContract {
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract must be an object.',
      'contract'
    );
  }
  if (!hasExactKeys(input, ['format', 'question', 'obligations'])) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract fields must be format, question, and obligations.',
      'contract'
    );
  }
  const format = input.format;
  if (format !== KITE_CONTRACT_FORMAT) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract format is not knolo-kite-contract-1.',
      'format'
    );
  }
  const question = normalizeQuestion(input.question);
  const rawObligations = input.obligations;
  if (!Array.isArray(rawObligations) || rawObligations.length === 0) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract needs at least one obligation.',
      'obligations'
    );
  }
  const len = rawObligations.length;
  const seen = new Set<string>();
  const obligations: KiteObligation[] = [];
  for (let index = 0; index < len; index += 1) {
    if (rawObligations.length !== len) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length changed during validation.',
        'obligations'
      );
    }
    if (!HAS_OWN.call(rawObligations, index)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Obligation entry must not be a sparse hole.',
        `obligations.${index}`
      );
    }
    const item = rawObligations[index];
    if (rawObligations.length !== len) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length changed during validation.',
        'obligations'
      );
    }
    obligations.push(parseObligation(item, index, seen));
  }
  if (rawObligations.length !== len) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations length changed during validation.',
      'obligations'
    );
  }
  return { format: KITE_CONTRACT_FORMAT, question, obligations };
}

export function resolveKiteBounds(input: unknown): KiteBounds {
  const bounds: KiteBounds = { ...KITE_BOUNDS };
  if (input === undefined) return bounds;
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Bounds must be an object.',
      'bounds'
    );
  }
  for (const key of Object.keys(input)) {
    if (
      key !== 'maxGraphNodes' &&
      key !== 'maxVariants' &&
      key !== 'maxCounterfactualChanges' &&
      key !== 'maxRetrievals'
    ) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        `Unknown bound ${key}.`,
        `bounds.${key}`
      );
    }
    const value = input[key];
    const cap = KITE_BOUNDS[key as keyof typeof KITE_BOUNDS];
    if (
      !Number.isInteger(value) ||
      (value as number) < 1 ||
      (value as number) > cap
    ) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        `${key} must be an integer from 1 to ${cap}.`,
        `bounds.${key}`
      );
    }
    bounds[key as keyof KiteBounds] = value as number;
  }
  return bounds;
}

function parseObligation(
  input: unknown,
  index: number,
  seen: Set<string>
): KiteObligation {
  const path = `obligations.${index}`;
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation must be an object.',
      path
    );
  }
  if (!hasExactKeys(input, ['id', 'kind', 'term'])) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation fields must be id, kind, and term.',
      path
    );
  }
  const id = input.id;
  if (typeof id !== 'string' || !ID.test(id)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation id must be a short lowercase token.',
      `${path}.id`
    );
  }
  if (seen.has(id)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `Obligation id ${id} is repeated.`,
      `${path}.id`
    );
  }
  seen.add(id);
  const kind = input.kind;
  if (!isKind(kind)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation kind is not a KITE condition.',
      `${path}.kind`
    );
  }
  const term = input.term;
  if (typeof term !== 'string' || !TERM.test(term)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation term must be words of letters and digits.',
      `${path}.term`
    );
  }
  const words = term.split(/[ -]/u);
  if (words.some((word) => word.length < 3) || term.length > 200) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Each obligation term word must be 3 to 200 characters.',
      `${path}.term`
    );
  }
  return { id, kind, term };
}

function normalizeQuestion(input: unknown): string {
  if (typeof input !== 'string') {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  const question = collapseKiteQuestion(input);
  if (!question || question.length > 4000) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must be 1 to 4000 characters.',
      'question'
    );
  }
  return question;
}

/** The whitespace form a contract stores its question in. */
export function collapseKiteQuestion(input: string): string {
  return input.trim().replace(/\s+/gu, ' ');
}

function isKind(value: unknown): value is KiteConditionKind {
  return (
    typeof value === 'string' &&
    (KITE_CONDITION_KINDS as readonly string[]).includes(value)
  );
}
