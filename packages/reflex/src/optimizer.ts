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
  const enumeration = enumerateSnappedReflexMRSSubsetsV1(snapped);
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
  return enumerateSnappedReflexMRSSubsetsV1(
    snapshotReflexMRSProblemV1(problem)
  );
}

function enumerateSnappedReflexMRSSubsetsV1(
  problem: ReflexMRSProblemV1
): ReflexMRSEnumerationV1 {
  const atoms = problem.atoms
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  const maxSearchAtoms =
    problem.maxSearchAtoms !== undefined ? problem.maxSearchAtoms : 20;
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
  problem: ReflexMRSProblemV1,
  selected: ReflexMRSAtomV1[]
): ReflexMRSSubsetV1 | null {
  const selectedIds = new Set(selected.map((atom) => atom.id));
  const requiredAtomIds = own(problem, 'requiredAtomIds')
    ? (problem.requiredAtomIds ?? [])
    : [];
  if (requiredAtomIds.some((id) => !selectedIds.has(id))) return null;
  if (
    selected.some((atom) => {
      const requires = own(atom, 'requires') ? (atom.requires ?? []) : [];
      return requires.some((dependency) => !selectedIds.has(dependency));
    })
  )
    return null;
  if (
    selected.some((atom) => {
      const conflicts = own(atom, 'conflicts') ? (atom.conflicts ?? []) : [];
      return conflicts.some((conflict) => selectedIds.has(conflict));
    })
  )
    return null;
  const tokenCost = exactSum(selected.map((atom) => atom.tokenCost));
  const maxTokenCost = own(problem, 'maxTokenCost')
    ? problem.maxTokenCost
    : undefined;
  if (maxTokenCost !== undefined && tokenCost > maxTokenCost) return null;
  const interactions = own(problem, 'interactions')
    ? (problem.interactions ?? [])
    : [];
  const logitTerms = [problem.intercept];
  for (const atom of selected) logitTerms.push(atom.contribution);
  for (const interaction of interactions) {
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

function ownValue(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotDenseArray(
  value: unknown,
  nonArrayError: string,
  sparseError: string
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new Error(nonArrayError);
  }
  if (!isArr) throw new Error(nonArrayError);
  const arr = value as unknown[];
  const length = arr.length;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new Error(nonArrayError);
  }
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    if (!own(arr, index)) throw new Error(sparseError);
    out.push(arr[index]);
  }
  if (arr.length !== length) throw new Error(sparseError);
  return out;
}

function snapshotAtomRelationList(
  rawList: unknown,
  label: 'requires' | 'conflicts',
  ids: Set<string>
): string[] | undefined {
  if (rawList === undefined) return undefined;
  const snapped = snapshotDenseArray(
    rawList,
    `MRS atom ${label} must be an array.`,
    `MRS atom ${label} must contain strings.`
  );
  const seenRelations = new Set<string>();
  const result: string[] = [];
  for (let i = 0; i < snapped.length; i += 1) {
    const relation = snapped[i];
    if (typeof relation !== 'string')
      throw new Error(`MRS atom ${label} must contain strings.`);
    if (!ids.has(relation))
      throw new Error(`MRS atom relation is missing: ${relation}`);
    if (seenRelations.has(relation))
      throw new Error(`Duplicate MRS atom ${label} entry: ${relation}`);
    seenRelations.add(relation);
    result.push(relation);
  }
  return result;
}

export function validateReflexMRSProblemV1(problem: ReflexMRSProblemV1): void {
  snapshotReflexMRSProblemV1(problem);
}

function snapshotReflexMRSProblemV1(
  problem: ReflexMRSProblemV1
): ReflexMRSProblemV1 {
  if (!isObjectRecord(problem))
    throw new Error('MRS atoms are required.');
  const rawAtoms = snapshotDenseArray(
    ownValue(problem, 'atoms'),
    'MRS atoms are required.',
    'MRS atoms must not be sparse.'
  );
  const intercept = ownValue(problem, 'intercept');
  if (typeof intercept !== 'number' || !Number.isFinite(intercept))
    throw new Error('MRS intercept must be finite.');
  const successThreshold = ownValue(problem, 'successThreshold');
  if (
    typeof successThreshold !== 'number' ||
    !Number.isFinite(successThreshold) ||
    !(successThreshold > 0 && successThreshold < 1)
  )
    throw new Error('MRS success threshold must be between 0 and 1.');
  const maxSearchAtoms = ownValue(problem, 'maxSearchAtoms');
  if (
    maxSearchAtoms !== undefined &&
    (typeof maxSearchAtoms !== 'number' ||
      !Number.isInteger(maxSearchAtoms) ||
      Object.is(maxSearchAtoms, -0) ||
      maxSearchAtoms < 0 ||
      maxSearchAtoms > 30)
  )
    throw new Error('MRS maxSearchAtoms must be an integer between 0 and 30.');

  const ids = new Set<string>();
  const atomEntries: Array<{
    rawAtom: object;
    id: string;
    tokenCost: number;
    contribution: number;
  }> = [];
  for (let i = 0; i < rawAtoms.length; i += 1) {
    const rawAtom = rawAtoms[i];
    if (!isObjectRecord(rawAtom))
      throw new Error('MRS atom must be an object.');
    const id = ownValue(rawAtom, 'id');
    if (typeof id !== 'string' || !id.trim() || ids.has(id))
      throw new Error('MRS atom IDs must be unique.');
    const tokenCost = ownValue(rawAtom, 'tokenCost');
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0)
    )
      throw new Error(`Invalid token cost for MRS atom: ${id}`);
    const contribution = ownValue(rawAtom, 'contribution');
    if (typeof contribution !== 'number' || !Number.isFinite(contribution))
      throw new Error(`Invalid contribution for MRS atom: ${id}`);
    ids.add(id);
    atomEntries.push({ rawAtom, id, tokenCost, contribution });
  }

  const rawRequiredAtomIds = ownValue(problem, 'requiredAtomIds');
  let requiredAtomIds: string[] | undefined;
  if (rawRequiredAtomIds !== undefined) {
    const snappedRequired = snapshotDenseArray(
      rawRequiredAtomIds,
      'MRS requiredAtomIds must be an array.',
      'MRS requiredAtomIds must contain strings.'
    );
    const seenRequired = new Set<string>();
    requiredAtomIds = [];
    for (let i = 0; i < snappedRequired.length; i += 1) {
      const id = snappedRequired[i];
      if (typeof id !== 'string')
        throw new Error('MRS requiredAtomIds must contain strings.');
      if (!ids.has(id)) throw new Error(`MRS required atom is missing: ${id}`);
      if (seenRequired.has(id))
        throw new Error(`Duplicate MRS required atom: ${id}`);
      seenRequired.add(id);
      requiredAtomIds.push(id);
    }
  }

  const atoms: ReflexMRSAtomV1[] = [];
  for (const entry of atomEntries) {
    const requires = snapshotAtomRelationList(
      ownValue(entry.rawAtom, 'requires'),
      'requires',
      ids
    );
    const conflicts = snapshotAtomRelationList(
      ownValue(entry.rawAtom, 'conflicts'),
      'conflicts',
      ids
    );
    atoms.push({
      id: entry.id,
      tokenCost: entry.tokenCost,
      contribution: entry.contribution,
      ...(requires !== undefined ? { requires } : {}),
      ...(conflicts !== undefined ? { conflicts } : {}),
    });
  }

  const rawInteractionsValue = ownValue(problem, 'interactions');
  let interactions: ReflexMRSInteractionV1[] | undefined;
  if (rawInteractionsValue !== undefined) {
    const rawInteractions = snapshotDenseArray(
      rawInteractionsValue,
      'MRS interactions must be an array.',
      'Invalid MRS interaction.'
    );
    const seenPairs = new Set<string>();
    interactions = [];
    for (let i = 0; i < rawInteractions.length; i += 1) {
      const interaction = rawInteractions[i];
      if (!isObjectRecord(interaction))
        throw new Error('Invalid MRS interaction.');
      const atomIds = snapshotDenseArray(
        ownValue(interaction, 'atomIds'),
        'Invalid MRS interaction.',
        'Invalid MRS interaction.'
      );
      if (atomIds.length !== 2) throw new Error('Invalid MRS interaction.');
      const firstId = atomIds[0];
      const secondId = atomIds[1];
      const contribution = ownValue(interaction, 'contribution');
      if (
        typeof firstId !== 'string' ||
        typeof secondId !== 'string' ||
        firstId === secondId ||
        !ids.has(firstId) ||
        !ids.has(secondId) ||
        typeof contribution !== 'number' ||
        !Number.isFinite(contribution)
      )
        throw new Error('Invalid MRS interaction.');
      const [first, second] =
        compareBytes(firstId, secondId) <= 0
          ? [firstId, secondId]
          : [secondId, firstId];
      const pairKey = `${first.length}:${first}|${second.length}:${second}`;
      if (seenPairs.has(pairKey))
        throw new Error('Duplicate MRS interaction pair.');
      seenPairs.add(pairKey);
      interactions.push({
        atomIds: [firstId, secondId],
        contribution,
      });
    }
  }

  const maxTokenCost = ownValue(problem, 'maxTokenCost');
  if (
    maxTokenCost !== undefined &&
    (typeof maxTokenCost !== 'number' ||
      !Number.isFinite(maxTokenCost) ||
      maxTokenCost < 0 ||
      Object.is(maxTokenCost, -0))
  )
    throw new Error('MRS maxTokenCost must be non-negative and finite.');

  return {
    atoms,
    intercept,
    successThreshold,
    ...(requiredAtomIds !== undefined ? { requiredAtomIds } : {}),
    ...(interactions !== undefined ? { interactions } : {}),
    ...(maxTokenCost !== undefined ? { maxTokenCost } : {}),
    ...(maxSearchAtoms !== undefined ? { maxSearchAtoms } : {}),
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
