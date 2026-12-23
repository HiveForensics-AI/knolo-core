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

const MAX_CALIBRATION_ARRAY_LEN = 100_000;

function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        continue;
      }
      return true;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isNonEmptyUtf8Text(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Boolean(value.trim()) &&
    !hasLoneSurrogate(value)
  );
}

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_HAS_OWN = Object.prototype.hasOwnProperty;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (v: unknown) => boolean }
).isError;
const BRAND_WEAK_PROBE = {};
const BRAND_NOOP = (): void => {};

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
          binding?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    const builtin = proc?.getBuiltinModule?.('node:util/types');
    if (builtin) return builtin;
    const binding = proc?.binding?.('util');
    if (binding) return binding;
  } catch {
    // Browser / React Native / non-Node host
  }
  return undefined;
})();

const BRAND_REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const BRAND_AB_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const BRAND_SAB_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BRAND_URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const BRAND_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const BRAND_FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

const BRAND_SLOT_METHODS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [Promise.prototype.then, [BRAND_NOOP, BRAND_NOOP]],
  ...(BRAND_WEAK_REF_DEREF
    ? ([[BRAND_WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(BRAND_FINALIZATION_UNREGISTER
    ? ([[BRAND_FINALIZATION_UNREGISTER, [BRAND_WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
];

const BRAND_IS_NATIVE_ERROR: ((v: unknown) => boolean) | undefined =
  BRAND_ERROR_IS_ERROR ??
  (NODE_UTIL_TYPES?.isNativeError
    ? (v: unknown) => Boolean(NODE_UTIL_TYPES.isNativeError?.(v))
    : undefined);

function hasErrorIntrinsicBrand(value: object): boolean {
  if (value instanceof Error) return true;
  if (BRAND_IS_NATIVE_ERROR) return BRAND_IS_NATIVE_ERROR(value);
  let cur: object | null = value;
  while (cur !== null && cur !== Object.prototype) {
    if (BRAND_REFLECT_APPLY(BRAND_HAS_OWN, cur, [Symbol.toStringTag])) {
      return true;
    }
    cur = BRAND_GET_PROTO(cur);
  }
  if (
    BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) === '[object Error]'
  ) {
    return true;
  }
  return false;
}

function hasExoticOrBuiltinBrand(value: object): boolean {
  if (
    value === RegExp.prototype ||
    value === Date.prototype ||
    value === Map.prototype ||
    value === Set.prototype ||
    value === WeakMap.prototype ||
    value === WeakSet.prototype ||
    value === Promise.prototype ||
    value === Error.prototype ||
    value === ArrayBuffer.prototype
  ) {
    return true;
  }
  if (hasErrorIntrinsicBrand(value)) return true;
  if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
  if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
  for (const [fn, args] of BRAND_SLOT_METHODS) {
    try {
      BRAND_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  for (const getter of [
    BRAND_REGEXP_SOURCE,
    BRAND_AB_LEN,
    BRAND_SAB_LEN,
    BRAND_URL_HREF,
  ]) {
    if (!getter) continue;
    try {
      BRAND_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  const rawTag = BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []);
  if (rawTag !== '[object Object]') return true;
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    Reflect.ownKeys(value);
    return !hasExoticOrBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new TypeError(
      `Calibration property "${key}" could not be inspected.`
    );
  }
  if (!desc) return undefined;
  if (hasOwn(desc, 'value')) return desc.value;
  if (typeof desc.get === 'function') {
    return Reflect.apply(desc.get, record, []);
  }
  return undefined;
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return null;
  }
  if (!isArr) return null;
  const arr = value as unknown[];
  const length = arr.length;
  if (
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_CALIBRATION_ARRAY_LEN
  ) {
    return null;
  }
  const out: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    if (arr.length !== length || !hasOwn(arr, i)) return null;
    const elem = ownValue(arr as unknown as Record<string, unknown>, String(i));
    if (arr.length !== length) return null;
    out.push(elem);
  }
  if (arr.length !== length) return null;
  return out;
}

function snapshotConfig(config: unknown): ReflexCalibrationConfigV1 {
  if (!isPlainRecord(config))
    throw new Error('Calibration config must be an object.');
  const modelId = ownValue(config, 'modelId');
  if (!isNonEmptyUtf8Text(modelId))
    throw new Error('Calibration modelId is required.');
  const modelRevision = ownValue(config, 'modelRevision');
  if (!isNonEmptyUtf8Text(modelRevision))
    throw new Error('Calibration modelRevision is required.');
  const family = ownValue(config, 'family');
  if (!isNonEmptyUtf8Text(family))
    throw new Error('Calibration family is required.');

  const rawCandidates = snapshotDenseArray(
    ownValue(config, 'candidateAtomIds')
  );
  if (
    !rawCandidates ||
    rawCandidates.length === 0 ||
    rawCandidates.some((atomId) => !isNonEmptyUtf8Text(atomId))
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
  if (!isNonEmptyUtf8Text(id))
    throw new Error('Ablation observation id is required.');
  const modelId = ownValue(observation, 'modelId');
  if (!isNonEmptyUtf8Text(modelId))
    throw new Error('Ablation observation modelId is required.');
  const modelRevision = ownValue(observation, 'modelRevision');
  if (!isNonEmptyUtf8Text(modelRevision))
    throw new Error('Ablation observation modelRevision is required.');
  const family = ownValue(observation, 'family');
  if (!isNonEmptyUtf8Text(family))
    throw new Error('Ablation observation family is required.');
  const queryId = ownValue(observation, 'queryId');
  if (!isNonEmptyUtf8Text(queryId))
    throw new Error('Ablation observation queryId is required.');

  const datasetSplit = ownValue(observation, 'datasetSplit');
  if (typeof datasetSplit !== 'string' || !MODEL_SPLITS.has(datasetSplit))
    throw new Error(`Invalid ablation observation split: ${id}`);

  const rawAtoms = snapshotDenseArray(ownValue(observation, 'atomIds'));
  if (
    !rawAtoms ||
    new Set(rawAtoms).size !== rawAtoms.length ||
    rawAtoms.some((atomId) => !isNonEmptyUtf8Text(atomId))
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
