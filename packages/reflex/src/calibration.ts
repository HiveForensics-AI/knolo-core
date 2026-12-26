import { canonicalCbor, digestDomain } from '@knolo/core';

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const MODEL_SPLITS = new Set(['calibration', 'development', 'test']);

export type ReflexAblationObservationV1 = {
  schema: 'knolo.reflex.ablation-observation/v1';
  id: string;
  modelId: string;
  modelRevision: string;
  family: string;
  queryId: string;
  datasetSplit: 'calibration' | 'development' | 'test';
  atomIds: string[];
  success: boolean;
  policyViolation?: boolean;
  schemaValid?: boolean;
  inputTokens?: number;
  outputTokens?: number;
  ttftMs?: number;
  latencyMs?: number;
  memoryBytes?: number;
  energyJoules?: number;
};

export type ReflexCalibrationConfigV1 = {
  modelId: string;
  modelRevision: string;
  family: string;
  candidateAtomIds: string[];
  interactionAtomPairs?: Array<[string, string]>;
  datasetSplitDigest: string;
  l2?: number;
  maxIterations?: number;
  convergenceTolerance?: number;
  minObservations?: number;
};

export type ReflexCalibrationFeatureV1 = {
  name: string;
  kind: 'intercept' | 'atom' | 'interaction';
  atomIds: string[];
  coefficient: number;
  standardError: number;
};

export type ReflexCalibrationResultV1 = {
  schema: 'knolo.reflex.calibration/v1';
  modelId: string;
  modelRevision: string;
  family: string;
  datasetSplitDigest: string;
  candidateAtomIds: string[];
  observations: number;
  successes: number;
  iterations: number;
  converged: boolean;
  features: ReflexCalibrationFeatureV1[];
  coefficientDigest: string;
  calibrationDigest: string;
};

/**
 * Fit a finite logistic surrogate from frozen ablation observations. This is
 * an empirical selection aid, not a causal or global model-quality claim.
 */
export function calibrateReflexCapabilityV1(
  observations: ReflexAblationObservationV1[],
  config: ReflexCalibrationConfigV1
): ReflexCalibrationResultV1 {
  const cfg = snapshotConfig(config);
  const rawObservations = snapshotDenseArray(observations);
  if (!rawObservations || rawObservations.length === 0)
    throw new Error('Reflex calibration observations are required.');
  const candidateSet = new Set(cfg.candidateAtomIds);
  const ids = new Set<string>();
  const snappedObservations: ReflexAblationObservationV1[] = [];
  for (let i = 0; i < rawObservations.length; i += 1) {
    const observation = snapshotObservation(rawObservations[i]);
    if (ids.has(observation.id))
      throw new Error(`Duplicate calibration observation: ${observation.id}`);
    ids.add(observation.id);
    if (
      observation.modelId !== cfg.modelId ||
      observation.modelRevision !== cfg.modelRevision ||
      observation.family !== cfg.family
    )
      throw new Error(
        `Calibration observation scope mismatch: ${observation.id}`
      );
    if (observation.datasetSplit !== 'calibration')
      throw new Error(
        `Calibration requires calibration observations: ${observation.id}`
      );
    if (observation.atomIds.some((atomId) => !candidateSet.has(atomId)))
      throw new Error(
        `Calibration observation has an unknown atom: ${observation.id}`
      );
    snappedObservations.push(observation);
  }
  const sorted = snappedObservations
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  if (new Set(sorted.map((observation) => observation.success)).size < 2)
    throw new Error(
      'Calibration requires both successful and failed observations.'
    );
  const pairs = normalizePairs(cfg);
  const features = buildFeatures(cfg.candidateAtomIds, pairs);
  const minObservations =
    cfg.minObservations ?? Math.max(8, features.length + 1);
  if (sorted.length < minObservations)
    throw new Error(
      `Calibration requires at least ${minObservations} observations; received ${sorted.length}.`
    );
  const matrix = sorted.map((observation) =>
    featureVector(observation, cfg.candidateAtomIds, pairs)
  );
  const labels = sorted.map((observation) => (observation.success ? 1 : 0));
  const fit = fitLogistic(matrix, labels, cfg);
  const resultFeatures = features.map((feature, index) => ({
    ...feature,
    coefficient: fit.weights[index],
    standardError: fit.standardErrors[index],
  }));
  const sortedCandidateAtomIds = cfg.candidateAtomIds
    .slice()
    .sort(compareBytes);
  const coefficientDigest = digestDomain(
    'reflex-calibration-coefficients',
    canonicalCbor(
      resultFeatures.map((feature) => ({
        name: feature.name,
        kind: feature.kind,
        atomIds: feature.atomIds,
        coefficient: numberToken(feature.coefficient),
        standardError: numberToken(feature.standardError),
      })) as never
    )
  );
  const calibrationDigest = digestDomain(
    'reflex-calibration',
    canonicalCbor({
      version: 1,
      modelId: cfg.modelId,
      modelRevision: cfg.modelRevision,
      family: cfg.family,
      datasetSplitDigest: cfg.datasetSplitDigest,
      observationIds: sorted.map((observation) => observation.id),
      candidateAtomIds: sortedCandidateAtomIds,
      interactionAtomPairs: pairs,
      l2: numberToken(cfg.l2 ?? 0.01),
      coefficientDigest,
    } as never)
  );
  return {
    schema: 'knolo.reflex.calibration/v1',
    modelId: cfg.modelId,
    modelRevision: cfg.modelRevision,
    family: cfg.family,
    datasetSplitDigest: cfg.datasetSplitDigest,
    candidateAtomIds: sortedCandidateAtomIds,
    observations: sorted.length,
    successes: labels.reduce<number>((sum, value) => sum + value, 0),
    iterations: fit.iterations,
    converged: fit.converged,
    features: resultFeatures,
    coefficientDigest,
    calibrationDigest,
  };
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const WEAK_PROBE_BRAND: object = {};
const ERROR_IS_ERROR_BRAND = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_VALUE_OF_BRAND = Date.prototype.valueOf;
const MAP_HAS_BRAND = Map.prototype.has;
const SET_HAS_BRAND = Set.prototype.has;
const WEAK_MAP_HAS_BRAND = WeakMap.prototype.has;
const WEAK_SET_HAS_BRAND = WeakSet.prototype.has;
const WEAK_REF_DEREF_BRAND =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER_BRAND =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN_BRAND = Promise.prototype.then;
const REGEXP_SOURCE_BRAND = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_BRAND = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF_BRAND = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF_BRAND = Number.prototype.valueOf;
const STRING_VALUE_OF_BRAND = String.prototype.valueOf;
const SYMBOL_VALUE_OF_BRAND = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF_BRAND =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (
    typeof ERROR_IS_ERROR_BRAND === 'function' &&
    ERROR_IS_ERROR_BRAND(value)
  ) {
    return true;
  }
  if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
    return true;
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_BRAND) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  const calls: Array<[Function | undefined, unknown[]]> = [
    [DATE_VALUE_OF_BRAND, []],
    [MAP_HAS_BRAND, [undefined]],
    [SET_HAS_BRAND, [undefined]],
    [WEAK_MAP_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_SET_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_REF_DEREF_BRAND, []],
    [FINALIZATION_REGISTRY_UNREGISTER_BRAND, [WEAK_PROBE_BRAND]],
    [PROMISE_THEN_BRAND, [NOOP_BRAND, NOOP_BRAND]],
    [REGEXP_SOURCE_BRAND, []],
    [ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [DATA_VIEW_BYTE_LENGTH_BRAND, []],
    [BOOLEAN_VALUE_OF_BRAND, []],
    [NUMBER_VALUE_OF_BRAND, []],
    [STRING_VALUE_OF_BRAND, []],
    [SYMBOL_VALUE_OF_BRAND, []],
    [BIGINT_VALUE_OF_BRAND, []],
  ];
  for (const [fn, args] of calls) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) return null;
  const length = value.length;
  const out = new Array<unknown>(length);
  for (let i = 0; i < length; i += 1) {
    if (!hasOwn(value, i)) return null;
    out[i] = value[i];
  }
  if (value.length !== length) return null;
  return out;
}

function snapshotConfig(config: unknown): ReflexCalibrationConfigV1 {
  if (!isPlainRecord(config))
    throw new Error('Calibration config must be an object.');
  const modelId = ownValue(config, 'modelId');
  if (typeof modelId !== 'string' || !modelId.trim())
    throw new Error('Calibration modelId is required.');
  const modelRevision = ownValue(config, 'modelRevision');
  if (typeof modelRevision !== 'string' || !modelRevision.trim())
    throw new Error('Calibration modelRevision is required.');
  const family = ownValue(config, 'family');
  if (typeof family !== 'string' || !family.trim())
    throw new Error('Calibration family is required.');

  const rawCandidates = snapshotDenseArray(
    ownValue(config, 'candidateAtomIds')
  );
  if (
    !rawCandidates ||
    rawCandidates.length === 0 ||
    rawCandidates.some((atomId) => typeof atomId !== 'string' || !atomId.trim())
  )
    throw new Error('Calibration candidateAtomIds are required.');
  const candidateAtomIds = rawCandidates as string[];
  if (new Set(candidateAtomIds).size !== candidateAtomIds.length)
    throw new Error('Calibration candidateAtomIds must be unique.');

  const datasetSplitDigest = ownValue(config, 'datasetSplitDigest');
  if (
    typeof datasetSplitDigest !== 'string' ||
    !DIGEST_PATTERN.test(datasetSplitDigest)
  )
    throw new Error('Calibration datasetSplitDigest must be a digest.');
  if (candidateAtomIds.length > 20)
    throw new Error('Calibration candidateAtomIds are capped at 20.');

  const rawPairsValue = ownValue(config, 'interactionAtomPairs');
  let interactionAtomPairs: Array<[string, string]> | undefined;
  if (rawPairsValue !== undefined) {
    const rawPairs = snapshotDenseArray(rawPairsValue);
    if (!rawPairs)
      throw new Error(
        'Calibration interactionAtomPairs must be atom ID pairs.'
      );
    interactionAtomPairs = rawPairs.map((rawPair) => {
      const pair = snapshotDenseArray(rawPair);
      if (
        !pair ||
        pair.length !== 2 ||
        typeof pair[0] !== 'string' ||
        typeof pair[1] !== 'string'
      )
        throw new Error(
          'Calibration interactionAtomPairs must be atom ID pairs.'
        );
      return [pair[0], pair[1]] as [string, string];
    });
  }

  const l2 = ownValue(config, 'l2');
  if (
    l2 !== undefined &&
    (typeof l2 !== 'number' ||
      !Number.isFinite(l2) ||
      l2 < 0 ||
      Object.is(l2, -0))
  )
    throw new Error('Calibration l2 must be non-negative and finite.');

  const maxIterations = ownValue(config, 'maxIterations');
  if (
    maxIterations !== undefined &&
    (typeof maxIterations !== 'number' ||
      !Number.isSafeInteger(maxIterations) ||
      maxIterations <= 0)
  )
    throw new Error(
      'Calibration maxIterations must be a positive safe integer.'
    );

  const minObservations = ownValue(config, 'minObservations');
  if (
    minObservations !== undefined &&
    (typeof minObservations !== 'number' ||
      !Number.isSafeInteger(minObservations) ||
      minObservations <= 0)
  )
    throw new Error(
      'Calibration minObservations must be a positive safe integer.'
    );

  const convergenceTolerance = ownValue(config, 'convergenceTolerance');
  if (
    convergenceTolerance !== undefined &&
    (typeof convergenceTolerance !== 'number' ||
      !Number.isFinite(convergenceTolerance) ||
      convergenceTolerance <= 0)
  )
    throw new Error('Calibration convergenceTolerance must be positive.');

  return {
    modelId,
    modelRevision,
    family,
    candidateAtomIds,
    datasetSplitDigest,
    ...(interactionAtomPairs === undefined ? {} : { interactionAtomPairs }),
    ...(l2 === undefined ? {} : { l2 }),
    ...(maxIterations === undefined ? {} : { maxIterations }),
    ...(minObservations === undefined ? {} : { minObservations }),
    ...(convergenceTolerance === undefined ? {} : { convergenceTolerance }),
  };
}

function snapshotObservation(
  observation: unknown
): ReflexAblationObservationV1 {
  if (
    !isPlainRecord(observation) ||
    ownValue(observation, 'schema') !== 'knolo.reflex.ablation-observation/v1'
  )
    throw new Error('Invalid Reflex ablation observation schema.');
  const id = ownValue(observation, 'id');
  if (typeof id !== 'string' || !id.trim())
    throw new Error('Ablation observation id is required.');
  const modelId = ownValue(observation, 'modelId');
  if (typeof modelId !== 'string' || !modelId.trim())
    throw new Error('Ablation observation modelId is required.');
  const modelRevision = ownValue(observation, 'modelRevision');
  if (typeof modelRevision !== 'string' || !modelRevision.trim())
    throw new Error('Ablation observation modelRevision is required.');
  const family = ownValue(observation, 'family');
  if (typeof family !== 'string' || !family.trim())
    throw new Error('Ablation observation family is required.');
  const queryId = ownValue(observation, 'queryId');
  if (typeof queryId !== 'string' || !queryId.trim())
    throw new Error('Ablation observation queryId is required.');

  const datasetSplit = ownValue(observation, 'datasetSplit');
  if (typeof datasetSplit !== 'string' || !MODEL_SPLITS.has(datasetSplit))
    throw new Error(`Invalid ablation observation split: ${id}`);

  const rawAtoms = snapshotDenseArray(ownValue(observation, 'atomIds'));
  if (
    !rawAtoms ||
    new Set(rawAtoms).size !== rawAtoms.length ||
    rawAtoms.some((atomId) => typeof atomId !== 'string' || !atomId.trim())
  )
    throw new Error(`Invalid ablation atom IDs: ${id}`);
  const atomIds = rawAtoms as string[];

  const success = ownValue(observation, 'success');
  if (typeof success !== 'boolean')
    throw new Error(`Ablation observation success is required: ${id}`);

  const snapped: ReflexAblationObservationV1 = {
    schema: 'knolo.reflex.ablation-observation/v1',
    id,
    modelId,
    modelRevision,
    family,
    queryId,
    datasetSplit: datasetSplit as ReflexAblationObservationV1['datasetSplit'],
    atomIds,
    success,
  };

  for (const field of ['policyViolation', 'schemaValid'] as const) {
    const flag = ownValue(observation, field);
    if (flag !== undefined) {
      if (typeof flag !== 'boolean')
        throw new Error(`Invalid ablation flag ${field}: ${id}`);
      snapped[field] = flag;
    }
  }
  for (const field of [
    'inputTokens',
    'outputTokens',
    'ttftMs',
    'latencyMs',
    'memoryBytes',
    'energyJoules',
  ] as const) {
    const value = ownValue(observation, field);
    if (value !== undefined) {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0 ||
        Object.is(value, -0)
      )
        throw new Error(`Invalid ablation metric ${field}: ${id}`);
      snapped[field] = value;
    }
  }
  return snapped;
}

function normalizePairs(
  config: ReflexCalibrationConfigV1
): Array<[string, string]> {
  const candidates = new Set(config.candidateAtomIds);
  const pairs = (config.interactionAtomPairs ?? []).map(([left, right]) => {
    if (left === right || !candidates.has(left) || !candidates.has(right))
      throw new Error('Calibration interaction references an unknown atom.');
    return [left, right].sort(compareBytes) as [string, string];
  });
  const unique = new Map(pairs.map((pair) => [JSON.stringify(pair), pair]));
  return [...unique.values()].sort(
    (left, right) =>
      compareBytes(left[0], right[0]) || compareBytes(left[1], right[1])
  );
}

function buildFeatures(
  atomIds: string[],
  pairs: Array<[string, string]>
): Array<Omit<ReflexCalibrationFeatureV1, 'coefficient' | 'standardError'>> {
  const sorted = atomIds.slice().sort(compareBytes);
  return [
    { name: 'intercept', kind: 'intercept', atomIds: [] },
    ...sorted.map((atomId) => ({
      name: `atom:${atomId}`,
      kind: 'atom' as const,
      atomIds: [atomId],
    })),
    ...pairs.map(([left, right]) => ({
      name: `interaction:${left}+${right}`,
      kind: 'interaction' as const,
      atomIds: [left, right],
    })),
  ];
}

function featureVector(
  observation: ReflexAblationObservationV1,
  atomIds: string[],
  pairs: Array<[string, string]>
): number[] {
  const selected = new Set(observation.atomIds);
  const sorted = atomIds.slice().sort(compareBytes);
  return [
    1,
    ...sorted.map((atomId) => (selected.has(atomId) ? 1 : 0)),
    ...pairs.map(([left, right]) =>
      selected.has(left) && selected.has(right) ? 1 : 0
    ),
  ];
}

const SINGULAR_HESSIAN_ERROR =
  'Calibration Hessian is singular or ill-conditioned; increase l2 or remove collinear/unobserved atoms.';

function buildHessianAndGradient(
  matrix: number[][],
  labels: number[],
  weights: number[],
  l2: number
): { hessian: number[][]; gradient: number[] } {
  const dimension = weights.length;
  const gradient = new Array(dimension).fill(0) as number[];
  const hessian = Array.from(
    { length: dimension },
    () => new Array(dimension).fill(0) as number[]
  );
  for (let row = 0; row < matrix.length; row++) {
    const probability = sigmoid(dot(matrix[row], weights));
    const variance = Math.max(probability * (1 - probability), 1e-8);
    const residual = probability - labels[row];
    for (let i = 0; i < dimension; i++) {
      gradient[i] += matrix[row][i] * residual;
      for (let j = 0; j < dimension; j++)
        hessian[i][j] += matrix[row][i] * variance * matrix[row][j];
    }
  }
  for (let i = 1; i < dimension; i++) {
    gradient[i] += l2 * weights[i];
    hessian[i][i] += l2;
  }
  return { hessian, gradient };
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function fitLogistic(
  matrix: number[][],
  labels: number[],
  config: ReflexCalibrationConfigV1
): {
  weights: number[];
  standardErrors: number[];
  iterations: number;
  converged: boolean;
} {
  const dimension = matrix[0].length;
  const weights = new Array(dimension).fill(0) as number[];
  const l2 = config.l2 ?? 0.01;
  const maxIterations = config.maxIterations ?? 100;
  const tolerance = config.convergenceTolerance ?? 1e-7;
  let converged = false;
  let iterations = 0;
  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    const { hessian, gradient } = buildHessianAndGradient(
      matrix,
      labels,
      weights,
      l2
    );
    const step = solveLinearSystem(hessian, gradient);
    let maxStep = 0;
    for (let i = 0; i < dimension; i++) {
      const next = weights[i] - step[i];
      if (!Number.isFinite(next)) throw new Error(SINGULAR_HESSIAN_ERROR);
      weights[i] = normalizeZero(next);
      maxStep = Math.max(maxStep, Math.abs(step[i]));
    }
    if (maxStep <= tolerance) {
      converged = true;
      break;
    }
  }
  const { hessian } = buildHessianAndGradient(matrix, labels, weights, l2);
  const inverse = invertMatrix(hessian);
  const standardErrors = inverse.map((row, index) => {
    const diagonal = row[index];
    if (!Number.isFinite(diagonal) || diagonal < -1e-12) {
      throw new Error(SINGULAR_HESSIAN_ERROR);
    }
    const se = Math.sqrt(Math.max(diagonal, 0));
    if (!Number.isFinite(se)) throw new Error(SINGULAR_HESSIAN_ERROR);
    return normalizeZero(se);
  });
  const normalizedWeights = weights.map((weight) => {
    if (!Number.isFinite(weight)) throw new Error(SINGULAR_HESSIAN_ERROR);
    return normalizeZero(weight);
  });
  return {
    weights: normalizedWeights,
    standardErrors,
    iterations,
    converged,
  };
}

function solveLinearSystem(matrix: number[][], vector: number[]): number[] {
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < vector.length; column++) {
    let pivot = column;
    for (let row = column + 1; row < vector.length; row++) {
      if (
        !Number.isFinite(augmented[row][column]) ||
        Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])
      ) {
        pivot = row;
      }
    }
    if (
      !Number.isFinite(augmented[pivot][column]) ||
      Math.abs(augmented[pivot][column]) < 1e-12
    ) {
      throw new Error(SINGULAR_HESSIAN_ERROR);
    }
    [augmented[column], augmented[pivot]] = [
      augmented[pivot],
      augmented[column],
    ];
    const divisor = augmented[column][column];
    for (let j = column; j <= vector.length; j++)
      augmented[column][j] /= divisor;
    for (let row = 0; row < vector.length; row++) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let j = column; j <= vector.length; j++)
        augmented[row][j] -= factor * augmented[column][j];
    }
  }
  return augmented.map((row) => {
    const value = row[vector.length];
    if (!Number.isFinite(value)) throw new Error(SINGULAR_HESSIAN_ERROR);
    return value;
  });
}

function invertMatrix(matrix: number[][]): number[][] {
  const size = matrix.length;
  const augmented = matrix.map((row, index) => [
    ...row,
    ...Array.from({ length: size }, (_, column) => (column === index ? 1 : 0)),
  ]);
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (
        !Number.isFinite(augmented[row][column]) ||
        Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])
      ) {
        pivot = row;
      }
    }
    if (
      !Number.isFinite(augmented[pivot][column]) ||
      Math.abs(augmented[pivot][column]) < 1e-12
    ) {
      throw new Error(SINGULAR_HESSIAN_ERROR);
    }
    [augmented[column], augmented[pivot]] = [
      augmented[pivot],
      augmented[column],
    ];
    const divisor = augmented[column][column];
    for (let j = 0; j < size * 2; j++) augmented[column][j] /= divisor;
    for (let row = 0; row < size; row++) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let j = 0; j < size * 2; j++)
        augmented[row][j] -= factor * augmented[column][j];
    }
  }
  return augmented.map((row) => {
    const invRow = row.slice(size);
    if (invRow.some((value) => !Number.isFinite(value))) {
      throw new Error(SINGULAR_HESSIAN_ERROR);
    }
    return invRow;
  });
}

function sigmoid(value: number): number {
  return value >= 0
    ? 1 / (1 + Math.exp(-value))
    : Math.exp(value) / (1 + Math.exp(value));
}

function dot(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * right[index], 0);
}

function numberToken(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error('Calibration numeric value must be finite.');
  }
  return normalizeZero(value).toPrecision(17);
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
