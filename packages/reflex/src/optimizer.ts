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
  const enumeration = enumerateReflexMRSSubsetsV1(problem);
  if (enumeration.status === 'search_limit') {
    return {
      schema: 'knolo.reflex.mrs-result/v1',
      status: 'search_limit',
      selectedAtomIds: [],
      tokenCost: null,
      predictedSuccess: null,
      threshold: problem.successThreshold,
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
        threshold: problem.successThreshold,
        enumeratedSubsets: enumeration.enumeratedSubsets,
      }
    : {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'infeasible',
        selectedAtomIds: [],
        tokenCost: null,
        predictedSuccess: null,
        threshold: problem.successThreshold,
        enumeratedSubsets: enumeration.enumeratedSubsets,
        reason: 'No feasible subset in the declared candidate pool.',
      };
}

/** Enumerate every feasible subset in the declared finite candidate pool. */
export function enumerateReflexMRSSubsetsV1(
  problem: ReflexMRSProblemV1
): ReflexMRSEnumerationV1 {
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

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  ) {
    return false;
  }
  return true;
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

export function validateReflexMRSProblemV1(problem: ReflexMRSProblemV1): void {
  const rawAtoms = isRecordObject(problem)
    ? ownField(problem, 'atoms')
    : undefined;
  if (!isRecordObject(problem) || !Array.isArray(rawAtoms))
    throw new Error('MRS atoms are required.');
  const intercept = ownField(problem, 'intercept');
  if (typeof intercept !== 'number' || !Number.isFinite(intercept))
    throw new Error('MRS intercept must be finite.');
  const successThreshold = ownField(problem, 'successThreshold');
  if (
    typeof successThreshold !== 'number' ||
    !Number.isFinite(successThreshold) ||
    !(successThreshold > 0 && successThreshold < 1)
  )
    throw new Error('MRS success threshold must be between 0 and 1.');
  const maxSearchAtoms = ownField(problem, 'maxSearchAtoms');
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
  const atomsLen = rawAtoms.length;
  for (let i = 0; i < atomsLen; i += 1) {
    if (!own(rawAtoms, i)) throw new Error('MRS atoms must not be sparse.');
    const atom = rawAtoms[i];
    if (!isRecordObject(atom)) throw new Error('MRS atom must be an object.');
    const atomId = ownField(atom, 'id');
    if (typeof atomId !== 'string' || !atomId.trim() || ids.has(atomId))
      throw new Error('MRS atom IDs must be unique.');
    const tokenCost = ownField(atom, 'tokenCost');
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0)
    )
      throw new Error(`Invalid token cost for MRS atom: ${atomId}`);
    const contribution = ownField(atom, 'contribution');
    if (typeof contribution !== 'number' || !Number.isFinite(contribution))
      throw new Error(`Invalid contribution for MRS atom: ${atomId}`);
    ids.add(atomId);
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
