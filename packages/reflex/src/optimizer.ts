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

type PreparedReflexMRSSearch =
  | {
      status: 'search_limit';
      reason: string;
    }
  | {
      status: 'ready';
      atomIds: string[];
      subsetCount: number;
      infeasible: boolean;
      forcedIncludeMask: number;
      fixedMask: number;
      constrainedBits: Int32Array;
      constrainedRequires: Int32Array;
      constrainedConflicts: Int32Array;
      useFastTokenCost: boolean;
      atomTokenCosts: Float64Array;
      tokenCostMinShift: number;
      atomTokenCostScaled: bigint[];
      maxTokenCost: number | undefined;
      logitMinShift: number;
      interceptScaled: bigint;
      atomContribScaled: bigint[];
      interactionPairMasks: Int32Array;
      interactionContribScaled: bigint[];
      successThreshold: number;
    };

function prepareReflexMRSSearch(
  problem: ReflexMRSProblemV1
): PreparedReflexMRSSearch {
  validateReflexMRSProblemV1(problem);
  const atoms = problem.atoms
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  const maxSearchAtoms =
    own(problem, 'maxSearchAtoms') && problem.maxSearchAtoms !== undefined
      ? problem.maxSearchAtoms
      : 20;
  if (atoms.length > maxSearchAtoms) {
    return {
      status: 'search_limit',
      reason: `Candidate pool has ${atoms.length} atoms; exact search limit is ${maxSearchAtoms}.`,
    };
  }

  const atomCount = atoms.length;
  const subsetCount = 2 ** atomCount;
  const atomIds = new Array<string>(atomCount);
  const indexById = new Map<string, number>();
  for (let i = 0; i < atomCount; i += 1) {
    atomIds[i] = atoms[i].id;
    indexById.set(atoms[i].id, i);
  }

  let requiredMask = 0;
  const requiredAtomIds = own(problem, 'requiredAtomIds')
    ? (problem.requiredAtomIds ?? [])
    : [];
  for (let i = 0; i < requiredAtomIds.length; i += 1) {
    requiredMask |= 1 << indexById.get(requiredAtomIds[i])!;
  }

  const requiresMasks = new Int32Array(atomCount);
  const conflictsMasks = new Int32Array(atomCount);
  for (let i = 0; i < atomCount; i += 1) {
    const atom = atoms[i];
    const requires = own(atom, 'requires') ? (atom.requires ?? []) : [];
    let reqMask = 0;
    for (let j = 0; j < requires.length; j += 1) {
      reqMask |= 1 << indexById.get(requires[j])!;
    }
    requiresMasks[i] = reqMask;

    const conflicts = own(atom, 'conflicts') ? (atom.conflicts ?? []) : [];
    let confMask = 0;
    for (let j = 0; j < conflicts.length; j += 1) {
      confMask |= 1 << indexById.get(conflicts[j])!;
    }
    conflictsMasks[i] = confMask;
  }

  // Propagate forced inclusions (transitive requires of requiredAtomIds) and
  // forced exclusions (atoms that conflict with themselves or forced atoms, or
  // require an excluded atom) without changing subset enumeration order.
  let forcedIncludeMask = requiredMask;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < atomCount; i += 1) {
      if ((forcedIncludeMask & (1 << i)) !== 0) {
        const next = forcedIncludeMask | requiresMasks[i];
        if (next !== forcedIncludeMask) {
          forcedIncludeMask = next;
          changed = true;
        }
      }
    }
  }

  let forcedExcludeMask = 0;
  for (let i = 0; i < atomCount; i += 1) {
    const bit = 1 << i;
    if ((conflictsMasks[i] & (bit | forcedIncludeMask)) !== 0) {
      forcedExcludeMask |= bit;
    }
    if ((forcedIncludeMask & bit) !== 0) {
      forcedExcludeMask |= conflictsMasks[i];
    }
  }
  changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < atomCount; i += 1) {
      const bit = 1 << i;
      if (
        (forcedExcludeMask & bit) === 0 &&
        (requiresMasks[i] & forcedExcludeMask) !== 0
      ) {
        forcedExcludeMask |= bit;
        changed = true;
      }
    }
  }

  const infeasible = (forcedIncludeMask & forcedExcludeMask) !== 0;
  const fixedMask = forcedIncludeMask | forcedExcludeMask;

  // Keep only non-redundant relation checks for free atoms.
  const constrainedBitsList: number[] = [];
  const constrainedRequiresList: number[] = [];
  const constrainedConflictsList: number[] = [];
  for (let i = 0; i < atomCount; i += 1) {
    const bit = 1 << i;
    if ((fixedMask & bit) !== 0) continue;
    const reqMask = requiresMasks[i] & ~forcedIncludeMask;
    const confMask = conflictsMasks[i] & ~forcedExcludeMask;
    if (reqMask !== 0 || confMask !== 0) {
      constrainedBitsList.push(bit);
      constrainedRequiresList.push(reqMask);
      constrainedConflictsList.push(confMask);
    }
  }

  const atomTokenCosts = new Float64Array(atomCount);
  let useFastTokenCost = true;
  let safeTokenTotal = 0;
  let tokenCostMinShift = Number.POSITIVE_INFINITY;
  for (let i = 0; i < atomCount; i += 1) {
    const cost = atoms[i].tokenCost;
    atomTokenCosts[i] = cost;
    if (
      useFastTokenCost &&
      (!Number.isSafeInteger(cost) ||
        safeTokenTotal > Number.MAX_SAFE_INTEGER - cost)
    ) {
      useFastTokenCost = false;
    } else if (useFastTokenCost) {
      safeTokenTotal += cost;
    }
    if (cost !== 0) {
      const shift = finiteExactShift(cost);
      if (shift < tokenCostMinShift) tokenCostMinShift = shift;
    }
  }
  if (!Number.isFinite(tokenCostMinShift)) tokenCostMinShift = 0;
  const atomTokenCostScaled = new Array<bigint>(atomCount);
  if (!useFastTokenCost) {
    for (let i = 0; i < atomCount; i += 1) {
      atomTokenCostScaled[i] = finiteToScaledBigInt(
        atomTokenCosts[i],
        tokenCostMinShift
      );
    }
  }

  const interactions = own(problem, 'interactions')
    ? (problem.interactions ?? [])
    : [];
  const interactionCount = interactions.length;
  const interactionPairMasks = new Int32Array(interactionCount);

  let logitMinShift =
    problem.intercept !== 0
      ? finiteExactShift(problem.intercept)
      : Number.POSITIVE_INFINITY;
  for (let i = 0; i < atomCount; i += 1) {
    const c = atoms[i].contribution;
    if (c !== 0) {
      const shift = finiteExactShift(c);
      if (shift < logitMinShift) logitMinShift = shift;
    }
  }
  for (let k = 0; k < interactionCount; k += 1) {
    const interaction = interactions[k];
    interactionPairMasks[k] =
      (1 << indexById.get(interaction.atomIds[0])!) |
      (1 << indexById.get(interaction.atomIds[1])!);
    if (interaction.contribution !== 0) {
      const shift = finiteExactShift(interaction.contribution);
      if (shift < logitMinShift) logitMinShift = shift;
    }
  }
  if (!Number.isFinite(logitMinShift)) logitMinShift = 0;

  const interceptScaled = finiteToScaledBigInt(
    problem.intercept,
    logitMinShift
  );
  const atomContribScaled = new Array<bigint>(atomCount);
  for (let i = 0; i < atomCount; i += 1) {
    atomContribScaled[i] = finiteToScaledBigInt(
      atoms[i].contribution,
      logitMinShift
    );
  }
  const interactionContribScaled = new Array<bigint>(interactionCount);
  for (let k = 0; k < interactionCount; k += 1) {
    interactionContribScaled[k] = finiteToScaledBigInt(
      interactions[k].contribution,
      logitMinShift
    );
  }

  const maxTokenCost = own(problem, 'maxTokenCost')
    ? problem.maxTokenCost
    : undefined;

  return {
    status: 'ready',
    atomIds,
    subsetCount,
    infeasible,
    forcedIncludeMask,
    fixedMask,
    constrainedBits: Int32Array.from(constrainedBitsList),
    constrainedRequires: Int32Array.from(constrainedRequiresList),
    constrainedConflicts: Int32Array.from(constrainedConflictsList),
    useFastTokenCost,
    atomTokenCosts,
    tokenCostMinShift,
    atomTokenCostScaled,
    maxTokenCost,
    logitMinShift,
    interceptScaled,
    atomContribScaled,
    interactionPairMasks,
    interactionContribScaled,
    successThreshold: problem.successThreshold,
  };
}

function maskSatisfiesRelations(
  mask: number,
  constrainedBits: Int32Array,
  constrainedRequires: Int32Array,
  constrainedConflicts: Int32Array
): boolean {
  for (let k = 0; k < constrainedBits.length; k += 1) {
    if ((mask & constrainedBits[k]) === 0) continue;
    const req = constrainedRequires[k];
    if ((mask & req) !== req) return false;
    if ((mask & constrainedConflicts[k]) !== 0) return false;
  }
  return true;
}

function computeMaskTokenCost(
  mask: number,
  useFastTokenCost: boolean,
  atomTokenCosts: Float64Array,
  tokenCostMinShift: number,
  atomTokenCostScaled: bigint[]
): number {
  if (useFastTokenCost) {
    let total = 0;
    let rem = mask;
    while (rem !== 0) {
      const bit = rem & -rem;
      total += atomTokenCosts[31 - Math.clz32(bit)];
      rem ^= bit;
    }
    return total;
  }
  let total = 0n;
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    total += atomTokenCostScaled[31 - Math.clz32(bit)];
    rem ^= bit;
  }
  return exactScaledBigIntToFloat64(total, tokenCostMinShift);
}

function computeMaskPopcount(mask: number): number {
  let count = 0;
  let rem = mask;
  while (rem !== 0) {
    rem &= rem - 1;
    count += 1;
  }
  return count;
}

function computeMaskPredictedSuccess(
  mask: number,
  interceptScaled: bigint,
  atomContribScaled: bigint[],
  interactionPairMasks: Int32Array,
  interactionContribScaled: bigint[],
  logitMinShift: number
): number {
  let total = interceptScaled;
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    total += atomContribScaled[31 - Math.clz32(bit)];
    rem ^= bit;
  }
  for (let k = 0; k < interactionPairMasks.length; k += 1) {
    const pairMask = interactionPairMasks[k];
    if ((mask & pairMask) === pairMask) {
      total += interactionContribScaled[k];
    }
  }
  return sigmoid(exactScaledBigIntToFloat64(total, logitMinShift));
}

function maskToAtomIds(mask: number, atomIds: string[]): string[] {
  const out: string[] = [];
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    out.push(atomIds[31 - Math.clz32(bit)]);
    rem ^= bit;
  }
  return out;
}

function isMaskLexSmaller(candidateMask: number, currentMask: number): boolean {
  const diff = candidateMask ^ currentMask;
  if (diff === 0) return false;
  const lowestDiffBit = diff & -diff;
  return (candidateMask & lowestDiffBit) !== 0;
}

/**
 * Solve the finite surrogate MRS problem exactly by exhaustive enumeration.
 * `optimal` means every subset in the declared candidate pool was searched;
 * it is not a claim about real-model quality or global behavior outside that
 * pool. Larger research problems should use a separately verified solver.
 */
export function optimizeMinimumReflexSetV1(
  problem: ReflexMRSProblemV1
): ReflexMRSResultV1 {
  const prepared = prepareReflexMRSSearch(problem);
  if (prepared.status === 'search_limit') {
    return {
      schema: 'knolo.reflex.mrs-result/v1',
      status: 'search_limit',
      selectedAtomIds: [],
      tokenCost: null,
      predictedSuccess: null,
      threshold: problem.successThreshold,
      enumeratedSubsets: 0,
      reason: prepared.reason,
    };
  }

  let bestMask = -1;
  let bestCost = Number.POSITIVE_INFINITY;
  let bestPopcount = Number.POSITIVE_INFINITY;
  let bestPredictedSuccess = 0;

  if (!prepared.infeasible) {
    const {
      subsetCount,
      forcedIncludeMask,
      fixedMask,
      constrainedBits,
      constrainedRequires,
      constrainedConflicts,
      useFastTokenCost,
      atomTokenCosts,
      tokenCostMinShift,
      atomTokenCostScaled,
      maxTokenCost,
      logitMinShift,
      interceptScaled,
      atomContribScaled,
      interactionPairMasks,
      interactionContribScaled,
      successThreshold,
    } = prepared;
    const freeBitsMask = ~fixedMask;

    for (
      let mask = forcedIncludeMask;
      mask < subsetCount;
      mask = (((mask | fixedMask) + 1) & freeBitsMask) | forcedIncludeMask
    ) {
      if (
        !maskSatisfiesRelations(
          mask,
          constrainedBits,
          constrainedRequires,
          constrainedConflicts
        )
      ) {
        continue;
      }
      const tokenCost = computeMaskTokenCost(
        mask,
        useFastTokenCost,
        atomTokenCosts,
        tokenCostMinShift,
        atomTokenCostScaled
      );
      if (maxTokenCost !== undefined && tokenCost > maxTokenCost) continue;
      const popcount = computeMaskPopcount(mask);
      if (bestMask !== -1) {
        if (tokenCost > bestCost) continue;
        if (tokenCost === bestCost) {
          if (popcount > bestPopcount) continue;
          if (popcount === bestPopcount && !isMaskLexSmaller(mask, bestMask)) {
            continue;
          }
        }
      }
      const predictedSuccess = computeMaskPredictedSuccess(
        mask,
        interceptScaled,
        atomContribScaled,
        interactionPairMasks,
        interactionContribScaled,
        logitMinShift
      );
      if (
        !Number.isFinite(predictedSuccess) ||
        predictedSuccess + Number.EPSILON < successThreshold
      ) {
        continue;
      }
      bestMask = mask;
      bestCost = tokenCost;
      bestPopcount = popcount;
      bestPredictedSuccess = predictedSuccess;
    }
  }

  return bestMask !== -1
    ? {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'optimal',
        selectedAtomIds: maskToAtomIds(bestMask, prepared.atomIds),
        tokenCost: bestCost,
        predictedSuccess: bestPredictedSuccess,
        threshold: prepared.successThreshold,
        enumeratedSubsets: prepared.subsetCount,
      }
    : {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'infeasible',
        selectedAtomIds: [],
        tokenCost: null,
        predictedSuccess: null,
        threshold: prepared.successThreshold,
        enumeratedSubsets: prepared.subsetCount,
        reason: 'No feasible subset in the declared candidate pool.',
      };
}

/** Enumerate every feasible subset in the declared finite candidate pool. */
export function enumerateReflexMRSSubsetsV1(
  problem: ReflexMRSProblemV1
): ReflexMRSEnumerationV1 {
  const prepared = prepareReflexMRSSearch(problem);
  if (prepared.status === 'search_limit') {
    return {
      status: 'search_limit',
      subsets: [],
      enumeratedSubsets: 0,
      reason: prepared.reason,
    };
  }

  const subsets: ReflexMRSSubsetV1[] = [];
  if (!prepared.infeasible) {
    const {
      atomIds,
      subsetCount,
      forcedIncludeMask,
      fixedMask,
      constrainedBits,
      constrainedRequires,
      constrainedConflicts,
      useFastTokenCost,
      atomTokenCosts,
      tokenCostMinShift,
      atomTokenCostScaled,
      maxTokenCost,
      logitMinShift,
      interceptScaled,
      atomContribScaled,
      interactionPairMasks,
      interactionContribScaled,
      successThreshold,
    } = prepared;
    const freeBitsMask = ~fixedMask;

    for (
      let mask = forcedIncludeMask;
      mask < subsetCount;
      mask = (((mask | fixedMask) + 1) & freeBitsMask) | forcedIncludeMask
    ) {
      if (
        !maskSatisfiesRelations(
          mask,
          constrainedBits,
          constrainedRequires,
          constrainedConflicts
        )
      ) {
        continue;
      }
      const tokenCost = computeMaskTokenCost(
        mask,
        useFastTokenCost,
        atomTokenCosts,
        tokenCostMinShift,
        atomTokenCostScaled
      );
      if (maxTokenCost !== undefined && tokenCost > maxTokenCost) continue;
      const predictedSuccess = computeMaskPredictedSuccess(
        mask,
        interceptScaled,
        atomContribScaled,
        interactionPairMasks,
        interactionContribScaled,
        logitMinShift
      );
      if (
        !Number.isFinite(predictedSuccess) ||
        predictedSuccess + Number.EPSILON < successThreshold
      ) {
        continue;
      }
      subsets.push({
        selectedAtomIds: maskToAtomIds(mask, atomIds),
        tokenCost,
        predictedSuccess,
      });
    }
  }
  return {
    status: 'complete',
    subsets,
    enumeratedSubsets: prepared.subsetCount,
  };
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function validateReflexMRSProblemV1(problem: ReflexMRSProblemV1): void {
  if (
    !problem ||
    typeof problem !== 'object' ||
    Array.isArray(problem) ||
    !own(problem, 'atoms') ||
    !Array.isArray(problem.atoms)
  )
    throw new Error('MRS atoms are required.');
  if (
    !own(problem, 'intercept') ||
    typeof problem.intercept !== 'number' ||
    !Number.isFinite(problem.intercept)
  )
    throw new Error('MRS intercept must be finite.');
  if (
    !own(problem, 'successThreshold') ||
    typeof problem.successThreshold !== 'number' ||
    !Number.isFinite(problem.successThreshold) ||
    !(problem.successThreshold > 0 && problem.successThreshold < 1)
  )
    throw new Error('MRS success threshold must be between 0 and 1.');
  if (
    own(problem, 'maxSearchAtoms') &&
    problem.maxSearchAtoms !== undefined &&
    (typeof problem.maxSearchAtoms !== 'number' ||
      !Number.isInteger(problem.maxSearchAtoms) ||
      Object.is(problem.maxSearchAtoms, -0) ||
      problem.maxSearchAtoms < 0 ||
      problem.maxSearchAtoms > 30)
  )
    throw new Error('MRS maxSearchAtoms must be an integer between 0 and 30.');
  const ids = new Set<string>();
  for (let i = 0; i < problem.atoms.length; i += 1) {
    if (!own(problem.atoms, i))
      throw new Error('MRS atoms must not be sparse.');
    const atom = problem.atoms[i];
    if (!atom || typeof atom !== 'object' || Array.isArray(atom))
      throw new Error('MRS atom must be an object.');
    if (
      !own(atom, 'id') ||
      typeof atom.id !== 'string' ||
      !atom.id.trim() ||
      ids.has(atom.id)
    )
      throw new Error('MRS atom IDs must be unique.');
    if (
      !own(atom, 'tokenCost') ||
      typeof atom.tokenCost !== 'number' ||
      !Number.isFinite(atom.tokenCost) ||
      atom.tokenCost < 0 ||
      Object.is(atom.tokenCost, -0)
    )
      throw new Error(`Invalid token cost for MRS atom: ${atom.id}`);
    if (
      !own(atom, 'contribution') ||
      typeof atom.contribution !== 'number' ||
      !Number.isFinite(atom.contribution)
    )
      throw new Error(`Invalid contribution for MRS atom: ${atom.id}`);
    ids.add(atom.id);
  }
  const requiredAtomIds = own(problem, 'requiredAtomIds')
    ? problem.requiredAtomIds
    : undefined;
  if (requiredAtomIds !== undefined) {
    if (!Array.isArray(requiredAtomIds))
      throw new Error('MRS requiredAtomIds must be an array.');
    const seenRequired = new Set<string>();
    for (let i = 0; i < requiredAtomIds.length; i += 1) {
      if (!own(requiredAtomIds, i) || typeof requiredAtomIds[i] !== 'string')
        throw new Error('MRS requiredAtomIds must contain strings.');
      const id = requiredAtomIds[i];
      if (!ids.has(id)) throw new Error(`MRS required atom is missing: ${id}`);
      if (seenRequired.has(id))
        throw new Error(`Duplicate MRS required atom: ${id}`);
      seenRequired.add(id);
    }
  }
  for (const atom of problem.atoms) {
    for (const [label, list] of [
      ['requires', own(atom, 'requires') ? atom.requires : undefined],
      ['conflicts', own(atom, 'conflicts') ? atom.conflicts : undefined],
    ] as const) {
      if (list === undefined) continue;
      if (!Array.isArray(list))
        throw new Error(`MRS atom ${label} must be an array.`);
      const seenRelations = new Set<string>();
      for (let i = 0; i < list.length; i += 1) {
        if (!own(list, i) || typeof list[i] !== 'string')
          throw new Error(`MRS atom ${label} must contain strings.`);
        const relation = list[i];
        if (!ids.has(relation))
          throw new Error(`MRS atom relation is missing: ${relation}`);
        if (seenRelations.has(relation))
          throw new Error(`Duplicate MRS atom ${label} entry: ${relation}`);
        seenRelations.add(relation);
      }
    }
  }
  const interactions = own(problem, 'interactions')
    ? problem.interactions
    : undefined;
  if (interactions !== undefined) {
    if (!Array.isArray(interactions))
      throw new Error('MRS interactions must be an array.');
    const seenPairs = new Set<string>();
    for (let i = 0; i < interactions.length; i += 1) {
      if (!own(interactions, i)) throw new Error('Invalid MRS interaction.');
      const interaction = interactions[i];
      if (
        !interaction ||
        typeof interaction !== 'object' ||
        Array.isArray(interaction) ||
        !own(interaction, 'atomIds') ||
        !Array.isArray(interaction.atomIds) ||
        interaction.atomIds.length !== 2 ||
        !own(interaction.atomIds, 0) ||
        !own(interaction.atomIds, 1) ||
        typeof interaction.atomIds[0] !== 'string' ||
        typeof interaction.atomIds[1] !== 'string' ||
        interaction.atomIds[0] === interaction.atomIds[1] ||
        !ids.has(interaction.atomIds[0]) ||
        !ids.has(interaction.atomIds[1]) ||
        !own(interaction, 'contribution') ||
        typeof interaction.contribution !== 'number' ||
        !Number.isFinite(interaction.contribution)
      )
        throw new Error('Invalid MRS interaction.');
      const [first, second] =
        compareBytes(interaction.atomIds[0], interaction.atomIds[1]) <= 0
          ? [interaction.atomIds[0], interaction.atomIds[1]]
          : [interaction.atomIds[1], interaction.atomIds[0]];
      const pairKey = `${first.length}:${first}|${second.length}:${second}`;
      if (seenPairs.has(pairKey))
        throw new Error('Duplicate MRS interaction pair.');
      seenPairs.add(pairKey);
    }
  }
  if (
    own(problem, 'maxTokenCost') &&
    problem.maxTokenCost !== undefined &&
    (typeof problem.maxTokenCost !== 'number' ||
      !Number.isFinite(problem.maxTokenCost) ||
      problem.maxTokenCost < 0 ||
      Object.is(problem.maxTokenCost, -0))
  )
    throw new Error('MRS maxTokenCost must be non-negative and finite.');
}

const FLOAT64_VIEW = new DataView(new ArrayBuffer(8));
const UTF8_ENCODER = new TextEncoder();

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

function finiteExactShift(value: number): number {
  FLOAT64_VIEW.setFloat64(0, value, false);
  const bits = FLOAT64_VIEW.getBigUint64(0, false);
  const biasedExp = Number((bits >> 52n) & 0x7ffn);
  return biasedExp === 0 ? 0 : biasedExp - 1;
}

function finiteToScaledBigInt(value: number, baseShift: number): bigint {
  if (value === 0) return 0n;
  FLOAT64_VIEW.setFloat64(0, value, false);
  const bits = FLOAT64_VIEW.getBigUint64(0, false);
  const biasedExp = Number((bits >> 52n) & 0x7ffn);
  const frac = bits & 0xfffffffffffffn;
  const mantissa = biasedExp === 0 ? frac : 0x10000000000000n | frac;
  const shift = biasedExp === 0 ? 0 : biasedExp - 1;
  const term = mantissa << BigInt(shift - baseShift);
  return bits >> 63n !== 0n ? -term : term;
}

/**
 * Round an exact shifted binary64 sum once to the nearest representable
 * IEEE-754 binary64 number, matching full-precision summation without
 * intermediate overflow or cancellation to Infinity/NaN.
 */
function exactScaledBigIntToFloat64(total: bigint, baseShift: number): number {
  if (total === 0n) return 0;
  const negative = total < 0n;
  const absScaled = negative ? -total : total;
  const scaledLength = bitLength(absScaled);
  const length = scaledLength + baseShift;
  if (length <= 53) {
    const value = Number(absScaled << BigInt(baseShift)) * 2 ** -1074;
    return negative ? -value : value;
  }
  let drop = length - 53;
  let significand: bigint;
  if (scaledLength <= 53) {
    significand = absScaled << BigInt(53 - scaledLength);
  } else {
    const dropScaled = scaledLength - 53;
    const dropBig = BigInt(dropScaled);
    significand = absScaled >> dropBig;
    const remainder = absScaled & ((1n << dropBig) - 1n);
    const half = 1n << BigInt(dropScaled - 1);
    if (remainder > half || (remainder === half && (significand & 1n) === 1n)) {
      significand += 1n;
    }
    if (significand === 0x20000000000000n) {
      significand >>= 1n;
      drop += 1;
    }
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
  const minLen = Math.min(left.length, right.length);
  for (let index = 0; index < minLen; index += 1) {
    const leftCode = left.charCodeAt(index);
    const rightCode = right.charCodeAt(index);
    if (leftCode >= 0x80 || rightCode >= 0x80) {
      const leftBytes = UTF8_ENCODER.encode(left);
      const rightBytes = UTF8_ENCODER.encode(right);
      const length = Math.min(leftBytes.length, rightBytes.length);
      for (let byteIndex = 0; byteIndex < length; byteIndex += 1) {
        if (leftBytes[byteIndex] !== rightBytes[byteIndex]) {
          return leftBytes[byteIndex] - rightBytes[byteIndex];
        }
      }
      return leftBytes.length - rightBytes.length;
    }
    if (leftCode !== rightCode) return leftCode - rightCode;
  }
  return left.length - right.length;
}
