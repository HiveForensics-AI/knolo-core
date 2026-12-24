import { CortexError } from './errors.js';
import type { CortexPolicyV1 } from './types.js';

export const CORTEX_LIMITS = Object.freeze({
  maxRounds: 8,
  maxCandidatesPerRound: 200,
  maxEvidenceInAnswer: 32,
  maxQuestionChars: 4000,
  excerptChars: 500,
  maxAnswerChars: 8000,
  maxReasonChars: 500,
} as const);

export const CORTEX_DEFAULT_POLICY: Readonly<CortexPolicyV1> = Object.freeze({
  maxRounds: 4,
  maxCandidatesPerRound: 80,
  maxEvidenceInAnswer: 12,
  requireCitations: true,
  allowSemanticRerank: false,
  allowAbstain: true,
});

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
const SENTINEL_TARGET = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function isBuiltInNonRecord(value: object): boolean {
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
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      // not a FinalizationRegistry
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

const ALLOWED_POLICY_KEYS = new Set<string>([
  'maxRounds',
  'maxCandidatesPerRound',
  'maxEvidenceInAnswer',
  'requireCitations',
  'allowSemanticRerank',
  'allowAbstain',
  'allowPartialMatch',
]);

function assertPolicyObject(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    isBuiltInNonRecord(value) ||
    Object.prototype.toString.call(value) !== '[object Object]'
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_POLICY_KEYS.has(key)) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unknown policy field: ${key}.`,
        key
      );
    }
  }
  return record;
}

function ownField<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K
): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function ownFieldOrDefault<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K
): unknown {
  const value = ownField(record, key);
  return value !== undefined ? value : CORTEX_DEFAULT_POLICY[key];
}

export function resolveCortexPolicy(
  input: Partial<CortexPolicyV1> = {}
): CortexPolicyV1 {
  const record = assertPolicyObject(input);
  const policy = {
    maxRounds: ownFieldOrDefault(record, 'maxRounds'),
    maxCandidatesPerRound: ownFieldOrDefault(record, 'maxCandidatesPerRound'),
    maxEvidenceInAnswer: ownFieldOrDefault(record, 'maxEvidenceInAnswer'),
    requireCitations: ownFieldOrDefault(record, 'requireCitations'),
    allowSemanticRerank: ownFieldOrDefault(record, 'allowSemanticRerank'),
    allowAbstain: ownFieldOrDefault(record, 'allowAbstain'),
    allowPartialMatch: ownField(record, 'allowPartialMatch'),
  } as CortexPolicyV1;
  return validateCortexPolicy(policy);
}

export function validateCortexPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  const record = assertPolicyObject(policy);
  const maxRounds = ownField(record, 'maxRounds') as number;
  const maxCandidatesPerRound = ownField(
    record,
    'maxCandidatesPerRound'
  ) as number;
  const maxEvidenceInAnswer = ownField(record, 'maxEvidenceInAnswer') as number;
  const requireCitations = ownField(record, 'requireCitations') as boolean;
  const allowSemanticRerank = ownField(
    record,
    'allowSemanticRerank'
  ) as boolean;
  const allowAbstain = ownField(record, 'allowAbstain') as boolean;
  const partialMatch = ownField(record, 'allowPartialMatch');
  const allowPartialMatch = (
    partialMatch === undefined ? false : partialMatch
  ) as boolean;
  assertInteger(maxRounds, 1, CORTEX_LIMITS.maxRounds, 'maxRounds');
  assertInteger(
    maxCandidatesPerRound,
    1,
    CORTEX_LIMITS.maxCandidatesPerRound,
    'maxCandidatesPerRound'
  );
  assertInteger(
    maxEvidenceInAnswer,
    1,
    CORTEX_LIMITS.maxEvidenceInAnswer,
    'maxEvidenceInAnswer'
  );
  assertBoolean(requireCitations, 'requireCitations');
  assertBoolean(allowSemanticRerank, 'allowSemanticRerank');
  assertBoolean(allowAbstain, 'allowAbstain');
  assertBoolean(allowPartialMatch, 'allowPartialMatch');
  return {
    maxRounds,
    maxCandidatesPerRound,
    maxEvidenceInAnswer,
    requireCitations,
    allowSemanticRerank,
    allowAbstain,
    // Left out when it is off, so the traces of a default policy stay the same.
    ...(allowPartialMatch ? { allowPartialMatch } : {}),
  };
}

export function normalizeCortexQuestion(question: string): string {
  if (typeof question !== 'string') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  const normalized = question.trim().replace(/\s+/gu, ' ');
  if (!normalized)
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question is empty.',
      'question'
    );
  if (normalized.length > CORTEX_LIMITS.maxQuestionChars) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question exceeds 4000 characters.',
      'question'
    );
  }
  return normalized;
}

function assertInteger(
  value: number,
  min: number,
  max: number,
  path: string
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be an integer from ${min} to ${max}.`,
      path
    );
  }
}

function assertBoolean(value: boolean, path: string): void {
  if (typeof value !== 'boolean') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be a boolean.`,
      path
    );
  }
}
