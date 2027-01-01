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

function assertPolicyObject(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    isBuiltInNonRecord(value) ||
    Object.prototype.toString.call(value) !== '[object Object]'
  ) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Policy must be an object.', 'policy');
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_POLICY_KEYS.has(key)) {
      throw new CortexError('CORTEX_POLICY_INVALID', `Unknown policy field: ${key}.`, key);
    }
  }
  return record;
}

function ownField<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K,
): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function ownFieldOrDefault<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K,
): unknown {
  const value = ownField(record, key);
  return value !== undefined ? value : CORTEX_DEFAULT_POLICY[key];
}

export function resolveCortexPolicy(input: Partial<CortexPolicyV1> = {}): CortexPolicyV1 {
  const record = assertPolicyObject(input);
  const policy = {
    maxRounds: ownFieldOrDefault(record, 'maxRounds'),
    maxCandidatesPerRound: ownFieldOrDefault(record, 'maxCandidatesPerRound'),
    maxEvidenceInAnswer: ownFieldOrDefault(record, 'maxEvidenceInAnswer'),
    requireCitations: ownFieldOrDefault(record, 'requireCitations'),
    allowSemanticRerank: ownFieldOrDefault(record, 'allowSemanticRerank'),
    allowAbstain: ownFieldOrDefault(record, 'allowAbstain'),
  } as CortexPolicyV1;
  return validateCortexPolicy(policy);
}

export function validateCortexPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  const record = assertPolicyObject(policy);
  const maxRounds = ownField(record, 'maxRounds') as number;
  const maxCandidatesPerRound = ownField(record, 'maxCandidatesPerRound') as number;
  const maxEvidenceInAnswer = ownField(record, 'maxEvidenceInAnswer') as number;
  const requireCitations = ownField(record, 'requireCitations') as boolean;
  const allowSemanticRerank = ownField(record, 'allowSemanticRerank') as boolean;
  const allowAbstain = ownField(record, 'allowAbstain') as boolean;
  assertInteger(maxRounds, 1, CORTEX_LIMITS.maxRounds, 'maxRounds');
  assertInteger(maxCandidatesPerRound, 1, CORTEX_LIMITS.maxCandidatesPerRound, 'maxCandidatesPerRound');
  assertInteger(maxEvidenceInAnswer, 1, CORTEX_LIMITS.maxEvidenceInAnswer, 'maxEvidenceInAnswer');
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
    throw new CortexError('CORTEX_POLICY_INVALID', 'Question must be a string.', 'question');
  }
  const normalized = question.trim().replace(/\s+/gu, ' ');
  if (!normalized) throw new CortexError('CORTEX_POLICY_INVALID', 'Question is empty.', 'question');
  if (normalized.length > CORTEX_LIMITS.maxQuestionChars) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Question exceeds 4000 characters.', 'question');
  }
  return normalized;
}

function assertInteger(value: number, min: number, max: number, path: string): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new CortexError('CORTEX_POLICY_INVALID', `${path} must be an integer from ${min} to ${max}.`, path);
  }
}

function assertBoolean(value: boolean, path: string): void {
  if (typeof value !== 'boolean') {
    throw new CortexError('CORTEX_POLICY_INVALID', `${path} must be a boolean.`, path);
  }
}
