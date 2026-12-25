export type ReflexMRSAtomV1 = {
  id: string;
  tokenCost: number;
  contribution: number;
  requires?: string[];
  conflicts?: string[];
};

export type ReflexMRSInteractionV1 = {
  atomIds: [string, string];
  contribution: number;
};

export type ReflexMRSProblemV1 = {
  atoms: ReflexMRSAtomV1[];
  requiredAtomIds?: string[];
  intercept: number;
  successThreshold: number;
  interactions?: ReflexMRSInteractionV1[];
  maxTokenCost?: number;
  maxSearchAtoms?: number;
};

export type ReflexMRSResultV1 = {
  schema: 'knolo.reflex.mrs-result/v1';
  status: 'optimal' | 'infeasible' | 'search_limit';
  selectedAtomIds: string[];
  tokenCost: number | null;
  predictedSuccess: number | null;
  threshold: number;
  enumeratedSubsets: number;
  reason?: string;
};

export type ReflexMRSSubsetV1 = {
  selectedAtomIds: string[];
  tokenCost: number;
  predictedSuccess: number;
};

export type ReflexMRSEnumerationV1 = {
  status: 'complete' | 'search_limit';
  subsets: ReflexMRSSubsetV1[];
  enumeratedSubsets: number;
  reason?: string;
};

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    let proto: unknown = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (HAS_OWN(proto, Symbol.toStringTag) || HAS_OWN(proto, 'constructor')) {
        const parent = Object.getPrototypeOf(proto);
        if (
          parent !== null ||
          HAS_OWN(proto, Symbol.toStringTag) ||
          typeof (proto as { constructor?: unknown }).constructor !==
            'function' ||
          (proto as { constructor: Function }).constructor.name !== 'Object'
        ) {
          return false;
        }
        break;
      }
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

type SnappedMRSAtom = {
  id: string;
  tokenCost: number;
  contribution: number;
  requires: string[];
  conflicts: string[];
};

type SnappedMRSInteraction = {
  atomIds: [string, string];
  contribution: number;
};

type SnappedMRSProblem = {
  atoms: SnappedMRSAtom[];
  requiredAtomIds: string[];
  intercept: number;
  successThreshold: number;
  interactions: SnappedMRSInteraction[];
  maxTokenCost: number | undefined;
  maxSearchAtoms: number;
};

/**
 * Solve the finite surrogate MRS problem exactly by exhaustive enumeration.
 * `optimal` means every subset in the declared candidate pool was searched;
 * it is not a claim about real-model quality or global behavior outside that
 * pool. Larger research problems should use a separately verified solver.
 */
export function optimizeMinimumReflexSetV1(
  problem: ReflexMRSProblemV1
): ReflexMRSResultV1 {
  const snapped = snapshotReflexMRSProblemV1(problem);
  const enumeration = enumerateSnappedMRS(snapped);
  if (enumeration.status === 'search_limit') {
    return {
      schema: 'knolo.reflex.mrs-result/v1',
      status: 'search_limit',
      selectedAtomIds: [],
      tokenCost: null,
      predictedSuccess: null,
      threshold: snapped.successThreshold,
      enumeratedSubsets: 0,
      reason: enumeration.reason,
    };
  }
  const best = enumeration.subsets.reduce<ReflexMRSSubsetV1 | null>(
    (current, candidate) =>
      current === null || isBetter(candidate, current) ? candidate : current,
    null
  );

  return best
    ? {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'optimal',
        selectedAtomIds: best.selectedAtomIds,
        tokenCost: best.tokenCost,
        predictedSuccess: best.predictedSuccess,
        threshold: snapped.successThreshold,
        enumeratedSubsets: enumeration.enumeratedSubsets,
      }
    : {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'infeasible',
        selectedAtomIds: [],
        tokenCost: null,
        predictedSuccess: null,
        threshold: snapped.successThreshold,
        enumeratedSubsets: enumeration.enumeratedSubsets,
        reason: 'No feasible subset in the declared candidate pool.',
      };
}

/** Enumerate every feasible subset in the declared finite candidate pool. */
export function enumerateReflexMRSSubsetsV1(
  problem: ReflexMRSProblemV1
): ReflexMRSEnumerationV1 {
  const snapped = snapshotReflexMRSProblemV1(problem);
  return enumerateSnappedMRS(snapped);
}

function enumerateSnappedMRS(
  problem: SnappedMRSProblem
): ReflexMRSEnumerationV1 {
  const atoms = problem.atoms
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  const maxSearchAtoms = problem.maxSearchAtoms;
  if (atoms.length > maxSearchAtoms) {
    return {
      status: 'search_limit',
      subsets: [],
      enumeratedSubsets: 0,
      reason: `Candidate pool has ${atoms.length} atoms; exact search limit is ${maxSearchAtoms}.`,
    };
  }

  const subsetCount = 2 ** atoms.length;
  const subsets: ReflexMRSSubsetV1[] = [];
  let enumeratedSubsets = 0;
  for (let mask = 0; mask < subsetCount; mask++) {
    enumeratedSubsets++;
    const selected = atoms.filter((_, index) => (mask & (1 << index)) !== 0);
    const evaluated = evaluateSubset(problem, selected);
    if (evaluated) subsets.push(evaluated);
  }
  return { status: 'complete', subsets, enumeratedSubsets };
}

function evaluateSubset(
  problem: SnappedMRSProblem,
  selected: SnappedMRSAtom[]
): ReflexMRSSubsetV1 | null {
  const selectedIds = new Set(selected.map((atom) => atom.id));
  if (problem.requiredAtomIds.some((id) => !selectedIds.has(id))) return null;
  if (
    selected.some((atom) =>
      atom.requires.some((dependency) => !selectedIds.has(dependency))
    )
  )
    return null;
  if (
    selected.some((atom) =>
      atom.conflicts.some((conflict) => selectedIds.has(conflict))
    )
  )
    return null;
  const tokenCost = exactSum(selected.map((atom) => atom.tokenCost));
  if (problem.maxTokenCost !== undefined && tokenCost > problem.maxTokenCost)
    return null;
  const logitTerms = [problem.intercept];
  for (const atom of selected) logitTerms.push(atom.contribution);
  for (const interaction of problem.interactions) {
    if (
      selectedIds.has(interaction.atomIds[0]) &&
      selectedIds.has(interaction.atomIds[1])
    ) {
      logitTerms.push(interaction.contribution);
    }
  }
  const logit = exactSum(logitTerms);
  const predictedSuccess = sigmoid(logit);
  if (
    !Number.isFinite(predictedSuccess) ||
    predictedSuccess + Number.EPSILON < problem.successThreshold
  )
    return null;
  return {
    selectedAtomIds: selected.map((atom) => atom.id),
    tokenCost,
    predictedSuccess,
  };
}

function isBetter(
  candidate: ReflexMRSSubsetV1,
  current: ReflexMRSSubsetV1
): boolean {
  return (
    candidate.tokenCost < current.tokenCost ||
    (candidate.tokenCost === current.tokenCost &&
      (candidate.selectedAtomIds.length < current.selectedAtomIds.length ||
        (candidate.selectedAtomIds.length === current.selectedAtomIds.length &&
          compareIdLists(candidate.selectedAtomIds, current.selectedAtomIds) <
            0)))
  );
}

function compareIdLists(left: string[], right: string[]): number {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index++) {
    const order = compareBytes(left[index], right[index]);
    if (order !== 0) return order;
  }
  return left.length - right.length;
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function validateReflexMRSProblemV1(problem: ReflexMRSProblemV1): void {
  snapshotReflexMRSProblemV1(problem);
}

function snapshotReflexMRSProblemV1(
  problem: ReflexMRSProblemV1
): SnappedMRSProblem {
  if (!isPlainRecord(problem) || !own(problem, 'atoms')) {
    throw new Error('MRS atoms are required.');
  }
  const rawAtoms = problem.atoms;
  if (!safeIsArray(rawAtoms)) {
    throw new Error('MRS atoms are required.');
  }
  const intercept = own(problem, 'intercept') ? problem.intercept : undefined;
  if (typeof intercept !== 'number' || !Number.isFinite(intercept)) {
    throw new Error('MRS intercept must be finite.');
  }
  const successThreshold = own(problem, 'successThreshold')
    ? problem.successThreshold
    : undefined;
  if (
    typeof successThreshold !== 'number' ||
    !Number.isFinite(successThreshold) ||
    !(successThreshold > 0 && successThreshold < 1)
  ) {
    throw new Error('MRS success threshold must be between 0 and 1.');
  }
  const rawMaxSearchAtoms = own(problem, 'maxSearchAtoms')
    ? problem.maxSearchAtoms
    : undefined;
  if (
    rawMaxSearchAtoms !== undefined &&
    (typeof rawMaxSearchAtoms !== 'number' ||
      !Number.isInteger(rawMaxSearchAtoms) ||
      Object.is(rawMaxSearchAtoms, -0) ||
      rawMaxSearchAtoms < 0 ||
      rawMaxSearchAtoms > 30)
  ) {
    throw new Error('MRS maxSearchAtoms must be an integer between 0 and 30.');
  }
  const maxSearchAtoms =
    rawMaxSearchAtoms === undefined ? 20 : rawMaxSearchAtoms;

  const atomsLength = rawAtoms.length;
  const ids = new Set<string>();
  const rawAtomRecords: Array<{
    id: string;
    tokenCost: number;
    contribution: number;
    rawRequires: unknown;
    rawConflicts: unknown;
  }> = [];
  for (let i = 0; i < atomsLength; i += 1) {
    if (!own(rawAtoms, i)) throw new Error('MRS atoms must not be sparse.');
    const atom = rawAtoms[i];
    if (!isPlainRecord(atom)) throw new Error('MRS atom must be an object.');
    const atomId = own(atom, 'id') ? atom.id : undefined;
    if (typeof atomId !== 'string' || !atomId.trim() || ids.has(atomId)) {
      throw new Error('MRS atom IDs must be unique.');
    }
    const tokenCost = own(atom, 'tokenCost') ? atom.tokenCost : undefined;
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0)
    ) {
      throw new Error(`Invalid token cost for MRS atom: ${atomId}`);
    }
    const contribution = own(atom, 'contribution')
      ? atom.contribution
      : undefined;
    if (typeof contribution !== 'number' || !Number.isFinite(contribution)) {
      throw new Error(`Invalid contribution for MRS atom: ${atomId}`);
    }
    ids.add(atomId);
    rawAtomRecords.push({
      id: atomId,
      tokenCost,
      contribution,
      rawRequires: own(atom, 'requires') ? atom.requires : undefined,
      rawConflicts: own(atom, 'conflicts') ? atom.conflicts : undefined,
    });
  }
  if (rawAtoms.length !== atomsLength) {
    throw new Error('MRS atoms must not be sparse.');
  }

  const rawRequiredAtomIds = own(problem, 'requiredAtomIds')
    ? problem.requiredAtomIds
    : undefined;
  const requiredAtomIds: string[] = [];
  if (rawRequiredAtomIds !== undefined) {
    if (!safeIsArray(rawRequiredAtomIds)) {
      throw new Error('MRS requiredAtomIds must be an array.');
    }
    const reqLen = rawRequiredAtomIds.length;
    const seenRequired = new Set<string>();
    for (let i = 0; i < reqLen; i += 1) {
      if (!own(rawRequiredAtomIds, i)) {
        throw new Error('MRS requiredAtomIds must contain strings.');
      }
      const id = rawRequiredAtomIds[i];
      if (typeof id !== 'string') {
        throw new Error('MRS requiredAtomIds must contain strings.');
      }
      if (!ids.has(id)) throw new Error(`MRS required atom is missing: ${id}`);
      if (seenRequired.has(id)) {
        throw new Error(`Duplicate MRS required atom: ${id}`);
      }
      seenRequired.add(id);
      requiredAtomIds.push(id);
    }
    if (rawRequiredAtomIds.length !== reqLen) {
      throw new Error('MRS requiredAtomIds must contain strings.');
    }
  }

  const snappedAtoms: SnappedMRSAtom[] = [];
  for (const record of rawAtomRecords) {
    const snappedLists: { requires: string[]; conflicts: string[] } = {
      requires: [],
      conflicts: [],
    };
    for (const [label, list] of [
      ['requires', record.rawRequires],
      ['conflicts', record.rawConflicts],
    ] as const) {
      if (list === undefined) continue;
      if (!safeIsArray(list)) {
        throw new Error(`MRS atom ${label} must be an array.`);
      }
      const listLen = list.length;
      const seenRelations = new Set<string>();
      for (let i = 0; i < listLen; i += 1) {
        if (!own(list, i)) {
          throw new Error(`MRS atom ${label} must contain strings.`);
        }
        const relation = list[i];
        if (typeof relation !== 'string') {
          throw new Error(`MRS atom ${label} must contain strings.`);
        }
        if (!ids.has(relation)) {
          throw new Error(`MRS atom relation is missing: ${relation}`);
        }
        if (seenRelations.has(relation)) {
          throw new Error(`Duplicate MRS atom ${label} entry: ${relation}`);
        }
        seenRelations.add(relation);
        snappedLists[label].push(relation);
      }
      if (list.length !== listLen) {
        throw new Error(`MRS atom ${label} must contain strings.`);
      }
    }
    snappedAtoms.push({
      id: record.id,
      tokenCost: record.tokenCost,
      contribution: record.contribution,
      requires: snappedLists.requires,
      conflicts: snappedLists.conflicts,
    });
  }

  const rawInteractions = own(problem, 'interactions')
    ? problem.interactions
    : undefined;
  const interactions: SnappedMRSInteraction[] = [];
  if (rawInteractions !== undefined) {
    if (!safeIsArray(rawInteractions)) {
      throw new Error('MRS interactions must be an array.');
    }
    const interLen = rawInteractions.length;
    const seenPairs = new Set<string>();
    for (let i = 0; i < interLen; i += 1) {
      if (!own(rawInteractions, i)) throw new Error('Invalid MRS interaction.');
      const interaction = rawInteractions[i];
      if (!isPlainRecord(interaction) || !own(interaction, 'atomIds')) {
        throw new Error('Invalid MRS interaction.');
      }
      const pair = interaction.atomIds;
      const contrib = own(interaction, 'contribution')
        ? interaction.contribution
        : undefined;
      if (
        !safeIsArray(pair) ||
        pair.length !== 2 ||
        !own(pair, 0) ||
        !own(pair, 1)
      ) {
        throw new Error('Invalid MRS interaction.');
      }
      const leftId = pair[0];
      const rightId = pair[1];
      if (
        pair.length !== 2 ||
        typeof leftId !== 'string' ||
        typeof rightId !== 'string' ||
        leftId === rightId ||
        !ids.has(leftId) ||
        !ids.has(rightId) ||
        typeof contrib !== 'number' ||
        !Number.isFinite(contrib)
      ) {
        throw new Error('Invalid MRS interaction.');
      }
      const [first, second] =
        compareBytes(leftId, rightId) <= 0
          ? [leftId, rightId]
          : [rightId, leftId];
      const pairKey = `${first.length}:${first}|${second.length}:${second}`;
      if (seenPairs.has(pairKey)) {
        throw new Error('Duplicate MRS interaction pair.');
      }
      seenPairs.add(pairKey);
      interactions.push({ atomIds: [leftId, rightId], contribution: contrib });
    }
    if (rawInteractions.length !== interLen) {
      throw new Error('Invalid MRS interaction.');
    }
  }

  const maxTokenCost = own(problem, 'maxTokenCost')
    ? problem.maxTokenCost
    : undefined;
  if (
    maxTokenCost !== undefined &&
    (typeof maxTokenCost !== 'number' ||
      !Number.isFinite(maxTokenCost) ||
      maxTokenCost < 0 ||
      Object.is(maxTokenCost, -0))
  ) {
    throw new Error('MRS maxTokenCost must be non-negative and finite.');
  }

  return {
    atoms: snappedAtoms,
    requiredAtomIds,
    intercept,
    successThreshold,
    interactions,
    maxTokenCost,
    maxSearchAtoms,
  };
}

const FLOAT64_VIEW = new DataView(new ArrayBuffer(8));

function bitLength(value: bigint): number {
  let length = 0;
  let current = value;
  while (current > 0n) {
    if (current >= 0x100000000n) {
      current >>= 32n;
      length += 32;
    } else {
      length += 32 - Math.clz32(Number(current));
      break;
    }
  }
  return length;
}

/**
 * Sum IEEE-754 binary64 numbers exactly before rounding once to the nearest
 * representable number, preventing intermediate overflow/cancellation to
 * Infinity or NaN.
 */
function exactSum(values: number[]): number {
  let total = 0n;
  let infSign = 0;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!Number.isFinite(value)) {
      if (Number.isNaN(value)) return Number.NaN;
      const sign = value > 0 ? 1 : -1;
      if (infSign !== 0 && infSign !== sign) return Number.NaN;
      infSign = sign;
      continue;
    }
    if (value === 0) continue;
    FLOAT64_VIEW.setFloat64(0, value, false);
    const bits = FLOAT64_VIEW.getBigUint64(0, false);
    const biasedExp = Number((bits >> 52n) & 0x7ffn);
    const frac = bits & 0xfffffffffffffn;
    const mantissa = biasedExp === 0 ? frac : 0x10000000000000n | frac;
    const shift = biasedExp === 0 ? 0 : biasedExp - 1;
    const term = mantissa << BigInt(shift);
    total = bits >> 63n !== 0n ? total - term : total + term;
  }
  if (infSign !== 0) return infSign > 0 ? Infinity : -Infinity;
  if (total === 0n) return 0;
  const negative = total < 0n;
  const abs = negative ? -total : total;
  const length = bitLength(abs);
  if (length <= 53) {
    const value = Number(abs) * 2 ** -1074;
    return negative ? -value : value;
  }
  let drop = length - 53;
  const dropBig = BigInt(drop);
  let significand = abs >> dropBig;
  const remainder = abs & ((1n << dropBig) - 1n);
  const half = 1n << BigInt(drop - 1);
  if (remainder > half || (remainder === half && (significand & 1n) === 1n)) {
    significand += 1n;
  }
  if (significand === 0x20000000000000n) {
    significand >>= 1n;
    drop += 1;
  }
  const biasedExp = drop + 1;
  if (biasedExp >= 2047) return negative ? -Infinity : Infinity;
  const packed =
    (negative ? 0x8000000000000000n : 0n) |
    (BigInt(biasedExp) << 52n) |
    (significand & 0xfffffffffffffn);
  FLOAT64_VIEW.setBigUint64(0, packed, false);
  return FLOAT64_VIEW.getFloat64(0, false);
}

function sigmoid(value: number): number {
  return value >= 0
    ? 1 / (1 + Math.exp(-value))
    : Math.exp(value) / (1 + Math.exp(value));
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
