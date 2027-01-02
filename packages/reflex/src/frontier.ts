import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  enumerateReflexMRSSubsetsV1,
  validateReflexMRSProblemV1,
  type ReflexMRSProblemV1,
  type ReflexMRSSubsetV1,
} from './optimizer.js';

const FRONTIER_SCHEMA = 'knolo.reflex.mrs-frontier/v1' as const;
const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;

export type ReflexMRSFrontierEntryV1 = {
  selectedAtomIds: string[];
  tokenCost: number;
  predictedSuccess: number;
};

export type ReflexMRSFrontierV1 = {
  schema: typeof FRONTIER_SCHEMA;
  candidateAtomIds: string[];
  requiredAtomIds: string[];
  threshold: number;
  problemDigest: string;
  entries: ReflexMRSFrontierEntryV1[];
  frontierDigest: string;
};

export type ReflexMRSFrontierLookupOptionsV1 = {
  maxContextAtoms?: number;
  maxInputTokens?: number;
};

/** Build the exact offline Pareto frontier for a finite MRS problem. */
export function buildReflexMRSFrontierV1(
  problem: ReflexMRSProblemV1
): ReflexMRSFrontierV1 {
  validateReflexMRSProblemV1(problem);
  const enumeration = enumerateReflexMRSSubsetsV1(problem);
  if (enumeration.status === 'search_limit')
    throw new Error(enumeration.reason ?? 'MRS frontier search limit reached.');
  const entries = paretoFrontier(enumeration.subsets);
  const frontier = {
    schema: FRONTIER_SCHEMA,
    candidateAtomIds: problem.atoms.map((atom) => atom.id).sort(compareBytes),
    requiredAtomIds: [...(problem.requiredAtomIds ?? [])].sort(compareBytes),
    threshold: problem.successThreshold,
    problemDigest: computeReflexMRSProblemDigestV1(problem),
    entries,
  } satisfies Omit<ReflexMRSFrontierV1, 'frontierDigest'>;
  return {
    ...frontier,
    frontierDigest: computeFrontierDigest(frontier),
  };
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function ownValue(value: object, key: PropertyKey): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(value, key)
      ? (value as Record<PropertyKey, unknown>)[key]
      : undefined;
  } catch {
    return undefined;
  }
}

function ownKeysSafe(value: object): string[] | null {
  try {
    return Object.keys(value);
  } catch {
    return null;
  }
}

function arrayLengthSafe(value: unknown[]): number | null {
  try {
    const length = value.length;
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      Object.is(length, -0)
    ) {
      return null;
    }
    return length;
  } catch {
    return null;
  }
}

/** Verify the self-contained, content-addressed frontier envelope. */
export function validateReflexMRSFrontierV1(
  value: unknown
): asserts value is ReflexMRSFrontierV1 {
  if (!isRecord(value))
    throw new Error(
      'Invalid Reflex MRS frontier schema. frontier must be an object.'
    );
  if (!hasOwn(value, 'schema') || ownValue(value, 'schema') !== FRONTIER_SCHEMA)
    throw new Error(
      `Invalid Reflex MRS frontier schema. schema must be "${FRONTIER_SCHEMA}".`
    );
  const allowed = new Set([
    'schema',
    'candidateAtomIds',
    'requiredAtomIds',
    'threshold',
    'problemDigest',
    'entries',
    'frontierDigest',
  ]);
  const frontierKeys = ownKeysSafe(value);
  if (!frontierKeys)
    throw new Error(
      'Invalid Reflex MRS frontier schema. frontier must be an object.'
    );
  for (const key of frontierKeys)
    if (!allowed.has(key))
      throw new Error(`Unknown Reflex frontier field: ${key}`);
  const candidateAtomIds = snapshotStringArray(
    ownValue(value, 'candidateAtomIds'),
    'candidateAtomIds'
  );
  const requiredAtomIds = snapshotStringArray(
    ownValue(value, 'requiredAtomIds'),
    'requiredAtomIds'
  );
  const candidates = new Set(candidateAtomIds);
  for (let i = 0; i < requiredAtomIds.length; i += 1) {
    if (!candidates.has(requiredAtomIds[i]))
      throw new Error(
        `Reflex frontier required atom is not a candidate. requiredAtomIds[${i}] (${shownId(requiredAtomIds[i])}) is not in candidateAtomIds.`
      );
  }
  const threshold = ownValue(value, 'threshold');
  if (
    typeof threshold !== 'number' ||
    !Number.isFinite(threshold) ||
    !(threshold > 0 && threshold < 1)
  )
    throw new Error('Reflex frontier threshold must be between 0 and 1.');
  const problemDigest = ownValue(value, 'problemDigest');
  if (typeof problemDigest !== 'string' || !DIGEST_PATTERN.test(problemDigest))
    throw new Error(
      'Invalid Reflex frontier problemDigest. problemDigest must be a sha256 digest.'
    );
  const frontierDigest = ownValue(value, 'frontierDigest');
  if (
    typeof frontierDigest !== 'string' ||
    !DIGEST_PATTERN.test(frontierDigest)
  )
    throw new Error(
      'Invalid Reflex frontier frontierDigest. frontierDigest must be a sha256 digest.'
    );
  const rawEntries = ownValue(value, 'entries');
  if (!isArraySafe(rawEntries))
    throw new Error(
      'Reflex frontier entries are required. entries must be an array.'
    );
  const rawEntriesLength = arrayLengthSafe(rawEntries);
  if (rawEntriesLength === null)
    throw new Error(
      'Reflex frontier entries are required. entries must be an array.'
    );
  const seen = new Set<string>();
  const entryAllowed = new Set([
    'selectedAtomIds',
    'tokenCost',
    'predictedSuccess',
  ]);
  const entries: ReflexMRSFrontierEntryV1[] = [];
  for (let index = 0; index < rawEntriesLength; index += 1) {
    const entry = ownValue(rawEntries, index);
    if (!isRecord(entry) || !hasOwn(entry, 'selectedAtomIds'))
      throw new Error(
        `Invalid Reflex frontier entry. entries[${index}] must be an object with selectedAtomIds.`
      );
    const entryKeys = ownKeysSafe(entry);
    if (!entryKeys)
      throw new Error(
        `Invalid Reflex frontier entry. entries[${index}] must be an object with selectedAtomIds.`
      );
    for (const key of entryKeys)
      if (!entryAllowed.has(key))
        throw new Error(`Unknown Reflex frontier entry field: ${key}`);
    const selectedAtomIds = snapshotEntryAtomIds(
      ownValue(entry, 'selectedAtomIds'),
      candidates,
      index
    );
    const tokenCost = ownValue(entry, 'tokenCost');
    const predictedSuccess = ownValue(entry, 'predictedSuccess');
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0)
    )
      throw new Error(
        `Invalid Reflex frontier entry metrics. entries[${index}].tokenCost must be a non-negative finite number (not -0).`
      );
    if (
      typeof predictedSuccess !== 'number' ||
      !Number.isFinite(predictedSuccess) ||
      predictedSuccess < 0 ||
      predictedSuccess > 1 ||
      Object.is(predictedSuccess, -0)
    )
      throw new Error(
        `Invalid Reflex frontier entry metrics. entries[${index}].predictedSuccess must be a number between 0 and 1 (not -0).`
      );
    if (predictedSuccess + Number.EPSILON < threshold)
      throw new Error(
        `Invalid Reflex frontier entry metrics. entries[${index}].predictedSuccess (${predictedSuccess}) is below threshold (${threshold}).`
      );
    const missingRequired = requiredAtomIds.find(
      (id) => !selectedAtomIds.includes(id)
    );
    if (missingRequired !== undefined)
      throw new Error(
        `Reflex frontier entry omits a required atom. entries[${index}] is missing required atom ${shownId(missingRequired)}.`
      );
    const key = idSetKey(selectedAtomIds.slice().sort(compareBytes));
    if (seen.has(key))
      throw new Error(
        `Duplicate Reflex frontier entry. entries[${index}] repeats an earlier atom set.`
      );
    seen.add(key);
    entries.push({ selectedAtomIds, tokenCost, predictedSuccess });
  }
  const snapshot: Omit<ReflexMRSFrontierV1, 'frontierDigest'> = {
    schema: FRONTIER_SCHEMA,
    candidateAtomIds,
    requiredAtomIds,
    threshold,
    problemDigest,
    entries,
  };
  if (computeFrontierDigest(snapshot) !== frontierDigest)
    throw new Error('Reflex frontier digest mismatch.');
}

/** Return the cheapest compatible Pareto entry without enumerating subsets. */
export function lookupReflexMRSFrontierV1(
  frontier: ReflexMRSFrontierV1,
  candidateAtomIds: string[],
  options: ReflexMRSFrontierLookupOptionsV1 = {}
): ReflexMRSFrontierEntryV1 | null {
  validateReflexMRSFrontierV1(frontier);
  if (!isArraySafe(candidateAtomIds))
    throw new Error(
      'Reflex frontier lookup candidates must be unique. candidateAtomIds must be an array.'
    );
  const candidateLength = arrayLengthSafe(candidateAtomIds);
  if (candidateLength === null)
    throw new Error(
      'Reflex frontier lookup candidates must be unique. candidateAtomIds must be an array.'
    );
  const available = new Set<string>();
  for (let index = 0; index < candidateLength; index += 1) {
    const id = ownValue(candidateAtomIds, index);
    if (typeof id !== 'string' || !id.trim())
      throw new Error(
        `Reflex frontier lookup candidates must be unique. candidateAtomIds[${index}] must be a non-empty string.`
      );
    if (available.has(id))
      throw new Error(
        `Reflex frontier lookup candidates must be unique. candidateAtomIds[${index}] (${shownId(id)}) is duplicated.`
      );
    available.add(id);
  }
  if (!isRecord(options))
    throw new Error('Reflex frontier lookup options must be an object.');
  const allowedOptions = new Set(['maxContextAtoms', 'maxInputTokens']);
  const optionKeys = ownKeysSafe(options);
  if (!optionKeys)
    throw new Error('Reflex frontier lookup options must be an object.');
  for (const key of optionKeys)
    if (!allowedOptions.has(key))
      throw new Error(`Unknown Reflex frontier lookup option: ${key}`);
  const rawMaxContextAtoms = ownValue(options, 'maxContextAtoms');
  const rawMaxInputTokens = ownValue(options, 'maxInputTokens');
  for (const [name, value] of [
    ['maxContextAtoms', rawMaxContextAtoms],
    ['maxInputTokens', rawMaxInputTokens],
  ] as const) {
    if (
      value !== undefined &&
      (typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0 ||
        Object.is(value, -0))
    )
      throw new Error(
        `Reflex frontier ${name} must be a non-negative safe integer.`
      );
  }
  const maxContextAtoms = rawMaxContextAtoms as number | undefined;
  const maxInputTokens = rawMaxInputTokens as number | undefined;
  const compatible = frontier.entries.filter(
    (entry) =>
      entry.selectedAtomIds.every((id) => available.has(id)) &&
      (maxContextAtoms === undefined ||
        entry.selectedAtomIds.length <= maxContextAtoms) &&
      (maxInputTokens === undefined || entry.tokenCost <= maxInputTokens)
  );
  const selected = compatible.sort(compareEntries)[0];
  return selected
    ? { ...selected, selectedAtomIds: selected.selectedAtomIds.slice() }
    : null;
}

export function computeReflexMRSFrontierEntryDigestV1(
  entry: ReflexMRSFrontierEntryV1
): string {
  return digestDomain(
    'reflex-mrs-frontier-entry',
    canonicalCbor(serializeEntry(entry) as never)
  );
}

export function computeReflexMRSProblemDigestV1(
  problem: ReflexMRSProblemV1
): string {
  validateReflexMRSProblemV1(problem);
  return digestDomain(
    'reflex-mrs-problem',
    canonicalCbor({
      atoms: problem.atoms
        .slice()
        .sort((left, right) => compareBytes(left.id, right.id))
        .map((atom) => ({
          id: atom.id,
          tokenCost: numberToken(atom.tokenCost),
          contribution: numberToken(atom.contribution),
          requires: [...(atom.requires ?? [])].sort(compareBytes),
          conflicts: [...(atom.conflicts ?? [])].sort(compareBytes),
        })),
      requiredAtomIds: [...(problem.requiredAtomIds ?? [])].sort(compareBytes),
      intercept: numberToken(problem.intercept),
      successThreshold: numberToken(problem.successThreshold),
      interactions: (problem.interactions ?? [])
        .map((interaction) => ({
          atomIds: [...interaction.atomIds].sort(compareBytes),
          contribution: numberToken(interaction.contribution),
        }))
        .sort((left, right) => compareIds(left.atomIds, right.atomIds)),
      maxTokenCost:
        problem.maxTokenCost === undefined
          ? null
          : numberToken(problem.maxTokenCost),
      maxSearchAtoms: problem.maxSearchAtoms ?? 20,
    } as never)
  );
}

function paretoFrontier(
  subsets: ReflexMRSSubsetV1[]
): ReflexMRSFrontierEntryV1[] {
  const unique = new Map<string, ReflexMRSSubsetV1>();
  for (const subset of subsets) {
    const key = `${numberToken(subset.tokenCost)}\0${numberToken(subset.predictedSuccess)}`;
    const previous = unique.get(key);
    if (
      !previous ||
      compareIds(subset.selectedAtomIds, previous.selectedAtomIds) < 0
    )
      unique.set(key, subset);
  }
  return [...unique.values()]
    .filter(
      (candidate, _, all) =>
        !all.some(
          (other) =>
            other !== candidate &&
            other.tokenCost <= candidate.tokenCost &&
            other.predictedSuccess >= candidate.predictedSuccess &&
            (other.tokenCost < candidate.tokenCost ||
              other.predictedSuccess > candidate.predictedSuccess)
        )
    )
    .map((entry) => ({
      selectedAtomIds: entry.selectedAtomIds.slice(),
      tokenCost: entry.tokenCost,
      predictedSuccess: entry.predictedSuccess,
    }))
    .sort(compareEntries);
}

function computeFrontierDigest(
  frontier: Omit<ReflexMRSFrontierV1, 'frontierDigest'>
): string {
  return digestDomain(
    'reflex-mrs-frontier',
    canonicalCbor({
      schema: frontier.schema,
      candidateAtomIds: frontier.candidateAtomIds.slice().sort(compareBytes),
      requiredAtomIds: frontier.requiredAtomIds.slice().sort(compareBytes),
      threshold: numberToken(frontier.threshold),
      problemDigest: frontier.problemDigest,
      entries: frontier.entries.map(serializeEntry),
    } as never)
  );
}

function serializeEntry(entry: ReflexMRSFrontierEntryV1) {
  return {
    selectedAtomIds: entry.selectedAtomIds.slice(),
    tokenCost: numberToken(entry.tokenCost),
    predictedSuccess: numberToken(entry.predictedSuccess),
  };
}

function compareEntries(
  left: ReflexMRSFrontierEntryV1,
  right: ReflexMRSFrontierEntryV1
): number {
  return (
    left.tokenCost - right.tokenCost ||
    right.predictedSuccess - left.predictedSuccess ||
    left.selectedAtomIds.length - right.selectedAtomIds.length ||
    compareIds(left.selectedAtomIds, right.selectedAtomIds)
  );
}

function idSetKey(ids: string[]): string {
  return JSON.stringify(ids);
}

function compareIds(left: string[], right: string[]): number {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = compareBytes(left[index], right[index]);
    if (diff !== 0) return diff;
  }
  return left.length - right.length;
}

function shownId(value: string): string {
  return /^[\w@.:/+-]{1,100}$/.test(value) ? value : '(unprintable)';
}

function snapshotStringArray(value: unknown, label: string): string[] {
  if (!isArraySafe(value))
    throw new Error(
      `Invalid Reflex frontier ${label}. ${label} must be an array.`
    );
  const length = arrayLengthSafe(value);
  if (length === null)
    throw new Error(
      `Invalid Reflex frontier ${label}. ${label} must be an array.`
    );
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const item = ownValue(value, index);
    if (typeof item !== 'string' || !item)
      throw new Error(
        `Invalid Reflex frontier ${label}. ${label}[${index}] must be a non-empty string.`
      );
    if (seen.has(item))
      throw new Error(
        `Duplicate Reflex frontier ${label}. ${label}[${index}] (${shownId(item)}) is duplicated.`
      );
    seen.add(item);
    result.push(item);
  }
  return result;
}

function snapshotEntryAtomIds(
  value: unknown,
  candidates: Set<string>,
  entryIndex: number
): string[] {
  if (!isArraySafe(value))
    throw new Error(
      `Invalid Reflex frontier entry. entries[${entryIndex}].selectedAtomIds must be an array.`
    );
  const length = arrayLengthSafe(value);
  if (length === null)
    throw new Error(
      `Invalid Reflex frontier entry. entries[${entryIndex}].selectedAtomIds must be an array.`
    );
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const id = ownValue(value, index);
    if (typeof id !== 'string')
      throw new Error(
        `Invalid Reflex frontier entry atom IDs. entries[${entryIndex}].selectedAtomIds[${index}] must be a string.`
      );
    if (!candidates.has(id))
      throw new Error(
        `Invalid Reflex frontier entry atom IDs. entries[${entryIndex}].selectedAtomIds[${index}] (${shownId(id)}) is not in candidateAtomIds.`
      );
    if (seen.has(id))
      throw new Error(
        `Invalid Reflex frontier entry atom IDs. entries[${entryIndex}].selectedAtomIds[${index}] (${shownId(id)}) is duplicated.`
      );
    seen.add(id);
    result.push(id);
  }
  return result;
}

function numberToken(value: number): string {
  return Number.isFinite(value)
    ? (Object.is(value, -0) ? 0 : value).toPrecision(17)
    : 'non-finite';
}

function isRecord(value: unknown): value is Record<string, any> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

function compareBytes(left: string, right: string): number {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.min(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index++) {
    if (leftBytes[index] !== rightBytes[index])
      return leftBytes[index] - rightBytes[index];
  }
  return leftBytes.length - rightBytes.length;
}
