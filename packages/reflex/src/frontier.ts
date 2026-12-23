import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  enumerateReflexMRSSubsetsV1,
  validateReflexMRSProblemV1,
  type ReflexMRSProblemV1,
  type ReflexMRSSubsetV1,
} from './optimizer.js';

const FRONTIER_SCHEMA = 'knolo.reflex.mrs-frontier/v1' as const;
const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const FRONTIER_ALLOWED_KEYS = new Set([
  'schema',
  'candidateAtomIds',
  'requiredAtomIds',
  'threshold',
  'problemDigest',
  'entries',
  'frontierDigest',
]);
const ENTRY_ALLOWED_KEYS = new Set([
  'selectedAtomIds',
  'tokenCost',
  'predictedSuccess',
]);
const LOOKUP_OPTION_KEYS = new Set(['maxContextAtoms', 'maxInputTokens']);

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
  const snapped = snapshotValidatedProblem(problem);
  const enumeration = enumerateReflexMRSSubsetsV1(snapped);
  if (enumeration.status === 'search_limit')
    throw new Error(enumeration.reason ?? 'MRS frontier search limit reached.');
  const entries = paretoFrontier(enumeration.subsets);
  const frontier = {
    schema: FRONTIER_SCHEMA,
    candidateAtomIds: snapped.atoms.map((atom) => atom.id).sort(compareBytes),
    requiredAtomIds: [...(snapped.requiredAtomIds ?? [])].sort(compareBytes),
    threshold: snapped.successThreshold,
    problemDigest: computeProblemDigestFromSnapshot(snapped),
    entries,
  } satisfies Omit<ReflexMRSFrontierV1, 'frontierDigest'>;
  return {
    ...frontier,
    frontierDigest: computeFrontierDigest(frontier),
  };
}

// Array.isArray throws on a revoked Proxy; report it as an unusable value.
function isArray(value: unknown): value is any[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isRevokedProxy(value: unknown): boolean {
  try {
    Array.isArray(value);
    return false;
  } catch {
    return true;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotDenseArray(value: unknown, errorMessage: string): unknown[] {
  if (!isArray(value)) throw new Error(errorMessage);
  const length = value.length;
  const out = new Array<unknown>(length);
  for (let index = 0; index < length; index += 1) {
    if (!hasOwn(value, index)) throw new Error(errorMessage);
    out[index] = value[index];
  }
  if (value.length !== length) throw new Error(errorMessage);
  return out;
}

function snapshotOptionalStringArray(
  value: unknown,
  errorMessage: string
): string[] | undefined {
  if (value === undefined) return undefined;
  const items = snapshotDenseArray(value, errorMessage);
  return items.map((item) => {
    if (typeof item !== 'string') throw new Error(errorMessage);
    return item;
  });
}

function snapshotValidatedProblem(
  problem: ReflexMRSProblemV1
): ReflexMRSProblemV1 {
  const invalid = 'Invalid Reflex MRS problem.';
  if (isRevokedProxy(problem)) throw new Error(invalid);
  for (const key of ['atoms', 'interactions', 'requiredAtomIds']) {
    if (
      isRecord(problem) &&
      isRevokedProxy(Object.getOwnPropertyDescriptor(problem, key)?.value)
    ) {
      throw new Error(invalid);
    }
  }
  if (!isRecord(problem)) {
    validateReflexMRSProblemV1(problem);
  }
  const record = problem as unknown as Record<string, unknown>;
  const rawAtoms = ownValue(record, 'atoms');
  const atoms = isArray(rawAtoms)
    ? snapshotDenseArray(rawAtoms, 'Reflex MRS problem atoms are invalid.').map(
        (rawAtom) => {
          if (!isRecord(rawAtom)) return rawAtom as never;
          const atomObj: Record<string, unknown> = {};
          for (const key of Object.keys(rawAtom)) {
            if (key === 'requires') {
              atomObj.requires = snapshotOptionalStringArray(
                rawAtom.requires,
                'Invalid Reflex MRS atom requires.'
              );
            } else if (key === 'conflicts') {
              atomObj.conflicts = snapshotOptionalStringArray(
                rawAtom.conflicts,
                'Invalid Reflex MRS atom conflicts.'
              );
            } else {
              atomObj[key] = rawAtom[key];
            }
          }
          return atomObj as never;
        }
      )
    : (rawAtoms as never);

  const rawInteractions = ownValue(record, 'interactions');
  const interactions = isArray(rawInteractions)
    ? snapshotDenseArray(
        rawInteractions,
        'Invalid Reflex MRS interactions.'
      ).map((rawInteraction) => {
        if (!isRecord(rawInteraction)) return rawInteraction as never;
        const interObj: Record<string, unknown> = {};
        for (const key of Object.keys(rawInteraction)) {
          if (key === 'atomIds') {
            interObj.atomIds = snapshotOptionalStringArray(
              rawInteraction.atomIds,
              'Invalid Reflex MRS interaction atomIds.'
            );
          } else {
            interObj[key] = rawInteraction[key];
          }
        }
        return interObj as never;
      })
    : (rawInteractions as never);

  const rawRequired = ownValue(record, 'requiredAtomIds');
  const requiredAtomIds = isArray(rawRequired)
    ? snapshotOptionalStringArray(
        rawRequired,
        'Invalid Reflex MRS requiredAtomIds.'
      )
    : (rawRequired as never);

  const snapped: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    if (key === 'atoms') snapped.atoms = atoms;
    else if (key === 'interactions') snapped.interactions = interactions;
    else if (key === 'requiredAtomIds')
      snapped.requiredAtomIds = requiredAtomIds;
    else snapped[key] = record[key];
  }
  validateReflexMRSProblemV1(snapped as unknown as ReflexMRSProblemV1);
  return snapped as unknown as ReflexMRSProblemV1;
}

function snapshotValidatedFrontier(value: unknown): ReflexMRSFrontierV1 {
  if (!isRecord(value) || ownValue(value, 'schema') !== FRONTIER_SCHEMA)
    throw new Error('Invalid Reflex MRS frontier schema.');
  for (const key of Object.keys(value))
    if (!FRONTIER_ALLOWED_KEYS.has(key))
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
  if (requiredAtomIds.some((id) => !candidates.has(id)))
    throw new Error('Reflex frontier required atom is not a candidate.');
  const threshold = ownValue(value, 'threshold');
  if (
    typeof threshold !== 'number' ||
    !Number.isFinite(threshold) ||
    !(threshold > 0 && threshold < 1)
  )
    throw new Error('Reflex frontier threshold must be between 0 and 1.');
  const problemDigest = ownValue(value, 'problemDigest');
  if (typeof problemDigest !== 'string' || !DIGEST_PATTERN.test(problemDigest))
    throw new Error('Invalid Reflex frontier problemDigest.');
  const frontierDigest = ownValue(value, 'frontierDigest');
  if (
    typeof frontierDigest !== 'string' ||
    !DIGEST_PATTERN.test(frontierDigest)
  )
    throw new Error('Invalid Reflex frontier frontierDigest.');
  const rawEntries = snapshotDenseArray(
    ownValue(value, 'entries'),
    'Reflex frontier entries are required.'
  );
  const seen = new Set<string>();
  const entries: ReflexMRSFrontierEntryV1[] = [];
  for (let index = 0; index < rawEntries.length; index += 1) {
    const entry = rawEntries[index];
    if (!isRecord(entry) || !hasOwn(entry, 'selectedAtomIds'))
      throw new Error('Invalid Reflex frontier entry.');
    for (const key of Object.keys(entry))
      if (!ENTRY_ALLOWED_KEYS.has(key))
        throw new Error(`Unknown Reflex frontier entry field: ${key}`);
    const selectedAtomIds = snapshotEntryAtomIds(
      entry.selectedAtomIds,
      candidates
    );
    const tokenCost = ownValue(entry, 'tokenCost');
    const predictedSuccess = ownValue(entry, 'predictedSuccess');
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
  return { ...snapshot, frontierDigest };
}

/** Verify the self-contained, content-addressed frontier envelope. */
export function validateReflexMRSFrontierV1(
  value: unknown
): asserts value is ReflexMRSFrontierV1 {
  snapshotValidatedFrontier(value);
}

/** Return the cheapest compatible Pareto entry without enumerating subsets. */
export function lookupReflexMRSFrontierV1(
  frontier: ReflexMRSFrontierV1,
  candidateAtomIds: string[],
  options: ReflexMRSFrontierLookupOptionsV1 = {}
): ReflexMRSFrontierEntryV1 | null {
  const verified = snapshotValidatedFrontier(frontier);
  const rawCandidates = snapshotDenseArray(
    candidateAtomIds,
    'Reflex frontier lookup candidates must be unique.'
  );
  const available = new Set<string>();
  for (let index = 0; index < rawCandidates.length; index += 1) {
    const id = rawCandidates[index];
    if (typeof id !== 'string' || !id.trim() || available.has(id))
      throw new Error('Reflex frontier lookup candidates must be unique.');
    available.add(id);
  }
  if (!isRecord(options))
    throw new Error('Reflex frontier lookup options must be an object.');
  for (const key of Object.keys(options))
    if (!LOOKUP_OPTION_KEYS.has(key))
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
  const compatible = verified.entries.filter(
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
  if (!isRecord(entry) || !hasOwn(entry, 'selectedAtomIds')) {
    throw new Error('Invalid Reflex frontier entry.');
  }
  for (const key of Object.keys(entry)) {
    if (!ENTRY_ALLOWED_KEYS.has(key)) {
      throw new Error(`Unknown Reflex frontier entry field: ${key}`);
    }
  }
  const selectedAtomIds = snapshotStringArray(
    entry.selectedAtomIds,
    'selectedAtomIds'
  );
  const tokenCost = ownValue(entry, 'tokenCost');
  const predictedSuccess = ownValue(entry, 'predictedSuccess');
  if (
    typeof tokenCost !== 'number' ||
    !Number.isFinite(tokenCost) ||
    tokenCost < 0 ||
    Object.is(tokenCost, -0) ||
    typeof predictedSuccess !== 'number' ||
    !Number.isFinite(predictedSuccess) ||
    predictedSuccess < 0 ||
    predictedSuccess > 1 ||
    Object.is(predictedSuccess, -0)
  ) {
    throw new Error('Invalid Reflex frontier entry metrics.');
  }
  return digestDomain(
    'reflex-mrs-frontier-entry',
    canonicalCbor(
      serializeEntry({ selectedAtomIds, tokenCost, predictedSuccess }) as never
    )
  );
}

function computeProblemDigestFromSnapshot(problem: ReflexMRSProblemV1): string {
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

export function computeReflexMRSProblemDigestV1(
  problem: ReflexMRSProblemV1
): string {
  const snapped = snapshotValidatedProblem(problem);
  return computeProblemDigestFromSnapshot(snapped);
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
  const items = snapshotDenseArray(value, `Invalid Reflex frontier ${label}.`);
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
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
  if (!isArray(value)) throw new Error('Invalid Reflex frontier entry.');
  const items = snapshotDenseArray(
    value,
    'Invalid Reflex frontier entry atom IDs.'
  );
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < items.length; index += 1) {
    const id = items[index];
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

const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;

function hasIntrinsicSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasSlotWithArg(
  method: ((token: object) => boolean) | undefined,
  value: object
): boolean {
  if (!method) return false;
  try {
    method.call(value, {});
    return true;
  } catch {
    return false;
  }
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return Object.prototype.toString.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    if (hasOwn(value, Symbol.toStringTag) || hasErrorBrand(value)) {
      return false;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return false;
    }
    if (
      value instanceof Date ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof RegExp ||
      value instanceof ArrayBuffer ||
      ArrayBuffer.isView(value)
    ) {
      return false;
    }
    if (
      typeof SharedArrayBuffer === 'function' &&
      value instanceof SharedArrayBuffer
    ) {
      return false;
    }
    if (
      hasIntrinsicSlot(MAP_SIZE, value) ||
      hasIntrinsicSlot(SET_SIZE, value) ||
      hasIntrinsicSlot(DATE_VALUE_OF, value) ||
      hasIntrinsicSlot(REGEXP_SOURCE, value) ||
      hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
      hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
      hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value)
    ) {
      return false;
    }
    if (TYPED_ARRAY_TAG) {
      try {
        if (TYPED_ARRAY_TAG.call(value) !== undefined) return false;
      } catch {
        // Not a TypedArray.
      }
    }
    const weak = globalThis as unknown as {
      WeakRef?: { prototype: { deref: () => unknown } };
      FinalizationRegistry?: {
        prototype: { unregister: (token: object) => boolean };
      };
    };
    if (
      hasIntrinsicSlot(weak.WeakRef?.prototype.deref, value) ||
      hasSlotWithArg(weak.FinalizationRegistry?.prototype.unregister, value)
    ) {
      return false;
    }
    return true;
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
