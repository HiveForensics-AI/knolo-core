import { CortexError } from './errors.js';
import type { CortexPolicyV1 } from './types.js';

const hasOwn = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const stringTrim = String.prototype.trim;
const stringReplace = String.prototype.replace;
const arrayIsArray = Array.isArray;
const reflectApply = Reflect.apply;
const reflectOwnKeys = Reflect.ownKeys;
const getOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const isSafeInteger = Number.isSafeInteger;
const objectIs = Object.is;

const MAX_RAW_QUESTION_CHARS = 65_536;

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

function isBuiltInNonRecord(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean
  );
}

const ALLOWED_POLICY_KEYS = new Set<string>([
  'maxRounds',
  'maxCandidatesPerRound',
  'maxEvidenceInAnswer',
  'requireCitations',
  'allowSemanticRerank',
  'allowAbstain',
]);

function assertAndSnapshotPolicyObject(
  value: unknown
): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  try {
    if (
      arrayIsArray(value) ||
      isBuiltInNonRecord(value) ||
      reflectApply(objectToString, value, []) !== '[object Object]'
    ) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        'Policy must be an object.',
        'policy'
      );
    }
  } catch (error) {
    if (error instanceof CortexError) throw error;
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }

  const record = value as Record<string, unknown>;
  let ownKeys: Array<string | symbol>;
  try {
    ownKeys = reflectOwnKeys(record);
  } catch {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }

  const snapshot = Object.create(null) as Record<string, unknown>;
  for (const key of ownKeys) {
    if (typeof key !== 'string') {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        'Unknown symbol policy field.',
        'policy'
      );
    }
    if (!ALLOWED_POLICY_KEYS.has(key)) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unknown policy field: ${key}.`,
        key
      );
    }
    let desc: PropertyDescriptor | undefined;
    try {
      desc = getOwnPropertyDescriptor(record, key);
    } catch {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unable to read policy field: ${key}.`,
        key
      );
    }
    if (
      desc === undefined ||
      reflectApply(hasOwn, desc, ['get']) ||
      reflectApply(hasOwn, desc, ['set']) ||
      !reflectApply(hasOwn, desc, ['value'])
    ) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Policy field ${key} must be a data property.`,
        key
      );
    }
    snapshot[key] = desc.value;
  }
  return snapshot;
}

function ownFieldOrDefault<K extends keyof CortexPolicyV1>(
  snapshot: Record<string, unknown>,
  key: K
): unknown {
  const value = snapshot[key];
  return value !== undefined ? value : CORTEX_DEFAULT_POLICY[key];
}

export function resolveCortexPolicy(
  input: Partial<CortexPolicyV1> = {}
): CortexPolicyV1 {
  const snapshot = assertAndSnapshotPolicyObject(input);
  const policy = {
    maxRounds: ownFieldOrDefault(snapshot, 'maxRounds'),
    maxCandidatesPerRound: ownFieldOrDefault(snapshot, 'maxCandidatesPerRound'),
    maxEvidenceInAnswer: ownFieldOrDefault(snapshot, 'maxEvidenceInAnswer'),
    requireCitations: ownFieldOrDefault(snapshot, 'requireCitations'),
    allowSemanticRerank: ownFieldOrDefault(snapshot, 'allowSemanticRerank'),
    allowAbstain: ownFieldOrDefault(snapshot, 'allowAbstain'),
  } as CortexPolicyV1;
  return validateCortexPolicy(policy);
}

export function validateCortexPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  const snapshot = assertAndSnapshotPolicyObject(policy);
  const maxRounds = snapshot['maxRounds'] as number;
  const maxCandidatesPerRound = snapshot['maxCandidatesPerRound'] as number;
  const maxEvidenceInAnswer = snapshot['maxEvidenceInAnswer'] as number;
  const requireCitations = snapshot['requireCitations'] as boolean;
  const allowSemanticRerank = snapshot['allowSemanticRerank'] as boolean;
  const allowAbstain = snapshot['allowAbstain'] as boolean;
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
  return {
    maxRounds,
    maxCandidatesPerRound,
    maxEvidenceInAnswer,
    requireCitations,
    allowSemanticRerank,
    allowAbstain,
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
  if (question.length > MAX_RAW_QUESTION_CHARS) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question exceeds 4000 characters.',
      'question'
    );
  }
  const trimmed = reflectApply(stringTrim, question, []);
  const normalized = reflectApply(stringReplace, trimmed, [/\s+/gu, ' ']);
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
  if (
    typeof value !== 'number' ||
    !isSafeInteger(value) ||
    objectIs(value, -0) ||
    value < min ||
    value > max
  ) {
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
