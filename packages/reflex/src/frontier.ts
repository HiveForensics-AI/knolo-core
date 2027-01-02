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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

/** Verify the self-contained, content-addressed frontier envelope. */
export function validateReflexMRSFrontierV1(
  value: unknown
): asserts value is ReflexMRSFrontierV1 {
  if (
    !isRecord(value) ||
    !hasOwn(value, 'schema') ||
    value.schema !== FRONTIER_SCHEMA
  )
    throw new Error('Invalid Reflex MRS frontier schema.');
  const allowed = new Set([
    'schema',
    'candidateAtomIds',
    'requiredAtomIds',
    'threshold',
    'problemDigest',
    'entries',
    'frontierDigest',
  ]);
  for (const key of Object.keys(value))
    if (!allowed.has(key))
      throw new Error(`Unknown Reflex frontier field: ${key}`);
  const candidateAtomIds = snapshotStringArray(
    hasOwn(value, 'candidateAtomIds') ? value.candidateAtomIds : undefined,
    'candidateAtomIds'
  );
  const requiredAtomIds = snapshotStringArray(
    hasOwn(value, 'requiredAtomIds') ? value.requiredAtomIds : undefined,
    'requiredAtomIds'
  );
  const candidates = new Set(candidateAtomIds);
  if (requiredAtomIds.some((id) => !candidates.has(id)))
    throw new Error('Reflex frontier required atom is not a candidate.');
  const threshold = hasOwn(value, 'threshold') ? value.threshold : undefined;
  if (
    typeof threshold !== 'number' ||
    !Number.isFinite(threshold) ||
    !(threshold > 0 && threshold < 1)
  )
    throw new Error('Reflex frontier threshold must be between 0 and 1.');
  const problemDigest = hasOwn(value, 'problemDigest')
    ? value.problemDigest
    : undefined;
  if (typeof problemDigest !== 'string' || !DIGEST_PATTERN.test(problemDigest))
    throw new Error('Invalid Reflex frontier problemDigest.');
  const frontierDigest = hasOwn(value, 'frontierDigest')
    ? value.frontierDigest
    : undefined;
  if (
    typeof frontierDigest !== 'string' ||
    !DIGEST_PATTERN.test(frontierDigest)
  )
    throw new Error('Invalid Reflex frontier frontierDigest.');
  const rawEntries = hasOwn(value, 'entries') ? value.entries : undefined;
  if (!Array.isArray(rawEntries))
    throw new Error('Reflex frontier entries are required.');
  const seen = new Set<string>();
  const entryAllowed = new Set([
    'selectedAtomIds',
    'tokenCost',
    'predictedSuccess',
  ]);
  const entries: ReflexMRSFrontierEntryV1[] = [];
  for (let index = 0; index < rawEntries.length; index += 1) {
    const entry = hasOwn(rawEntries, index) ? rawEntries[index] : undefined;
    if (!isRecord(entry) || !hasOwn(entry, 'selectedAtomIds'))
      throw new Error('Invalid Reflex frontier entry.');
    for (const key of Object.keys(entry))
      if (!entryAllowed.has(key))
        throw new Error(`Unknown Reflex frontier entry field: ${key}`);
    const selectedAtomIds = snapshotEntryAtomIds(
      entry.selectedAtomIds,
      candidates
    );
    const tokenCost = hasOwn(entry, 'tokenCost') ? entry.tokenCost : undefined;
    const predictedSuccess = hasOwn(entry, 'predictedSuccess')
      ? entry.predictedSuccess
      : undefined;
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0) ||
      typeof predictedSuccess !== 'number' ||
      !Number.isFinite(predictedSuccess) ||
      predictedSuccess < 0 ||
      predictedSuccess > 1 ||
      Object.is(predictedSuccess, -0) ||
      predictedSuccess + Number.EPSILON < threshold
    )
      throw new Error('Invalid Reflex frontier entry metrics.');
    if (requiredAtomIds.some((id) => !selectedAtomIds.includes(id)))
      throw new Error('Reflex frontier entry omits a required atom.');
    const key = idSetKey(selectedAtomIds.slice().sort(compareBytes));
    if (seen.has(key)) throw new Error('Duplicate Reflex frontier entry.');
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
  if (!Array.isArray(candidateAtomIds))
    throw new Error('Reflex frontier lookup candidates must be unique.');
  const available = new Set<string>();
  for (let index = 0; index < candidateAtomIds.length; index += 1) {
    const id = hasOwn(candidateAtomIds, index)
      ? candidateAtomIds[index]
      : undefined;
    if (typeof id !== 'string' || !id.trim() || available.has(id))
      throw new Error('Reflex frontier lookup candidates must be unique.');
    available.add(id);
  }
  if (!isRecord(options))
    throw new Error('Reflex frontier lookup options must be an object.');
  const allowedOptions = new Set(['maxContextAtoms', 'maxInputTokens']);
  for (const key of Object.keys(options))
    if (!allowedOptions.has(key))
      throw new Error(`Unknown Reflex frontier lookup option: ${key}`);
  const maxContextAtoms = hasOwn(options, 'maxContextAtoms')
    ? options.maxContextAtoms
    : undefined;
  const maxInputTokens = hasOwn(options, 'maxInputTokens')
    ? options.maxInputTokens
    : undefined;
  for (const [name, value] of [
    ['maxContextAtoms', maxContextAtoms],
    ['maxInputTokens', maxInputTokens],
  ] as const) {
    if (
      value !== undefined &&
      (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0))
    )
      throw new Error(
        `Reflex frontier ${name} must be a non-negative safe integer.`
      );
  }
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

function snapshotStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value))
    throw new Error(`Invalid Reflex frontier ${label}.`);
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const item = hasOwn(value, index) ? value[index] : undefined;
    if (typeof item !== 'string' || !item)
      throw new Error(`Invalid Reflex frontier ${label}.`);
    if (seen.has(item)) throw new Error(`Duplicate Reflex frontier ${label}.`);
    seen.add(item);
    result.push(item);
  }
  return result;
}

function snapshotEntryAtomIds(
  value: unknown,
  candidates: Set<string>
): string[] {
  if (!Array.isArray(value)) throw new Error('Invalid Reflex frontier entry.');
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const id = hasOwn(value, index) ? value[index] : undefined;
    if (typeof id !== 'string' || !candidates.has(id) || seen.has(id))
      throw new Error('Invalid Reflex frontier entry atom IDs.');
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

const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try {
    DATE_GET_TIME.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  try {
    PROMISE_THEN.call(value);
    return true;
  } catch {}
  return false;
}

function isRecord(value: unknown): value is Record<string, any> {
  if (value === null || typeof value !== 'object') return false;
  return !hasExoticBrand(value);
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
