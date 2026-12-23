import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  computeReflexSelectionPolicyDigestV1,
  selectReflexContextV1,
  type ReflexSessionV1,
  validateReflexOutputV1,
} from './runtime.js';

export const REFLEX_PROFILE_SCALE_V1 = 1_000_000;

export type ReflexEvaluationTaskV1 = {
  id: string;
  family: string;
  query: string;
  expectedIntent?: string;
  expectation?: ReflexTaskExpectationV1;
};

export type ReflexTaskExpectationV1 = {
  mode: 'answer' | 'clarify' | 'abstain';
  requiredTerms?: string[];
  forbiddenTerms?: string[];
};

export type ReflexModelAdapterV1 = {
  modelId: string;
  revision: string;
  run: (input: {
    taskId?: string;
    query: string;
    context: string;
    selectedAtomIds: string[];
    instruction?: string;
  }) => Promise<{
    failure: boolean;
    policyViolation?: boolean;
    output?: unknown;
    outputTokens?: number;
    latencyMs?: number;
  }>;
};

export type ReflexModelProfileV1 = {
  schema: 'knolo.reflex.profile/v1';
  modelId: string;
  revision: string;
  tokenizerId: string;
  renderer: string;
  behaviorRoot: string;
  policyId: string;
  policyDigest: string;
  selectionPolicyDigest: string;
  datasetSplitDigest: string | null;
  metricScale: typeof REFLEX_PROFILE_SCALE_V1;
  metrics: {
    totalTasks: number;
    answeredTasks: number;
    failures: number;
    policyViolations: number;
    outputValidationFailures: number;
    coveragePpm: number;
    failureRatePpm: number | null;
    upperFailureBoundPpm: number | null;
    totalInputTokens: number;
    totalOutputTokens: number;
    meanLatencyMicros: number | null;
    p95LatencyMicros: number | null;
  };
  qualityByFamily: Record<
    string,
    {
      total: number;
      answered: number;
      failures: number;
      coveragePpm: number;
      failureRatePpm: number | null;
      upperFailureBoundPpm: number | null;
    }
  >;
  contextBudget: {
    maxInputTokens: number;
    meanInputTokensMicros: number | null;
  };
  profileDigest: string;
};

export type ReflexEvaluationConfig = {
  alpha?: number;
  riskCeiling?: number;
  policyId?: string;
  minCoverage?: number;
  minFamilyCoverage?: Record<string, number>;
  datasetSplitDigest?: string;
};

export type ReflexEvaluationReportV1 = {
  schema: 'knolo.reflex.evaluation/v1';
  profile: ReflexModelProfileV1;
  totalTasks: number;
  answeredTasks: number;
  abstainedTasks: number;
  failures: number;
  policyViolations: number;
  outputValidationFailures: number;
  selectionPolicyDigest: string;
  coverage: number;
  failureRate: number | null;
  upperFailureBound: number | null;
  status: 'certified' | 'uncertified';
  alpha: number;
  riskCeiling: number;
  minCoverage: number;
  minFamilyCoverage: Record<string, number>;
  totalInputTokens: number;
  totalOutputTokens: number;
  meanLatencyMs: number | null;
  p95LatencyMs: number | null;
  byFamily: Record<
    string,
    { total: number; answered: number; failures: number; coverage: number }
  >;
};

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

const SLOT_PROBES: ReadonlyArray<(value: object) => unknown> = [
  ...(REGEXP_SOURCE_GET ? [(v: object) => REGEXP_SOURCE_GET.call(v)] : []),
  ...(MAP_SIZE_GET ? [(v: object) => MAP_SIZE_GET.call(v)] : []),
  ...(SET_SIZE_GET ? [(v: object) => SET_SIZE_GET.call(v)] : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH_GET
    ? [(v: object) => ARRAY_BUFFER_BYTE_LENGTH_GET.call(v)]
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET
    ? [(v: object) => SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(v)]
    : []),
  (v) => DATE_VALUE_OF.call(v),
  (v) => WEAK_MAP_HAS.call(v, v),
  (v) => WEAK_SET_HAS.call(v, v),
  (v) => PROMISE_THEN.call(v, NOOP, NOOP),
  (v) => BOOLEAN_VALUE_OF.call(v),
  (v) => NUMBER_VALUE_OF.call(v),
  (v) => STRING_VALUE_OF.call(v),
  (v) => SYMBOL_VALUE_OF.call(v),
  ...(BIGINT_VALUE_OF ? [(v: object) => BIGINT_VALUE_OF.call(v)] : []),
  ...(WEAK_REF_DEREF ? [(v: object) => WEAK_REF_DEREF.call(v)] : []),
];

function isErrorInstance(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  try {
    if (OBJECT_TO_STRING.call(value) === '[object Error]') {
      return true;
    }
  } catch {
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function hasExoticBrand(value: object): boolean {
  if (
    Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) ||
    Symbol.toStringTag in value
  ) {
    return true;
  }
  if (isErrorInstance(value)) {
    return true;
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const probe of SLOT_PROBES) {
    try {
      probe(value);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return false;
    }
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export async function evaluateReflexPolicyV1(
  session: ReflexSessionV1,
  tasks: ReflexEvaluationTaskV1[],
  model: ReflexModelAdapterV1,
  config: ReflexEvaluationConfig = {}
): Promise<ReflexEvaluationReportV1> {
  if (!isPlainRecord(config))
    throw new Error('Evaluation config must be an object.');
  const alpha =
    own(config, 'alpha') && config.alpha !== undefined ? config.alpha : 0.05;
  const riskCeiling =
    own(config, 'riskCeiling') && config.riskCeiling !== undefined
      ? config.riskCeiling
      : 0.05;
  const minCoverage =
    own(config, 'minCoverage') && config.minCoverage !== undefined
      ? config.minCoverage
      : 1;
  const rawMinFamilyCoverage = own(config, 'minFamilyCoverage')
    ? config.minFamilyCoverage
    : undefined;
  if (
    rawMinFamilyCoverage !== undefined &&
    !isPlainRecord(rawMinFamilyCoverage)
  ) {
    throw new Error('Evaluation minFamilyCoverage must be an object.');
  }
  const minFamilyCoverage: Record<string, number> = Object.create(null);
  if (rawMinFamilyCoverage) {
    for (const [family, floor] of Object.entries(rawMinFamilyCoverage)) {
      if (
        typeof floor !== 'number' ||
        !(floor >= 0 && floor <= 1) ||
        Object.is(floor, -0)
      )
        throw new Error(
          `Evaluation minimum coverage for ${family} must be between 0 and 1.`
        );
      minFamilyCoverage[family] = floor;
    }
  }
  if (typeof alpha !== 'number' || !(alpha > 0 && alpha < 1))
    throw new Error('Evaluation alpha must be between 0 and 1.');
  if (typeof riskCeiling !== 'number' || !(riskCeiling > 0 && riskCeiling < 1))
    throw new Error('Evaluation risk ceiling must be between 0 and 1.');
  if (
    typeof minCoverage !== 'number' ||
    !(minCoverage >= 0 && minCoverage <= 1) ||
    Object.is(minCoverage, -0)
  )
    throw new Error('Evaluation minimum coverage must be between 0 and 1.');
  const datasetSplitDigest = own(config, 'datasetSplitDigest')
    ? config.datasetSplitDigest
    : undefined;
  if (
    datasetSplitDigest !== undefined &&
    (typeof datasetSplitDigest !== 'string' ||
      !/^sha256-[0-9a-f]{64}$/.test(datasetSplitDigest))
  )
    throw new Error('Evaluation datasetSplitDigest must be a SHA-256 digest.');
  const rawPolicyId = own(config, 'policyId') ? config.policyId : undefined;
  if (
    rawPolicyId !== undefined &&
    (typeof rawPolicyId !== 'string' || !rawPolicyId.trim())
  ) {
    throw new Error('Evaluation policyId must be a non-empty string.');
  }
  const policyId = rawPolicyId ?? 'reflex-finite-policy-v1';
  if (!Array.isArray(tasks)) {
    throw new Error('Evaluation tasks require IDs and families.');
  }
  for (let i = 0; i < tasks.length; i += 1) {
    if (!own(tasks, i)) {
      throw new Error('Evaluation tasks require IDs and families.');
    }
    const task = tasks[i];
    if (
      !isPlainRecord(task) ||
      !own(task, 'id') ||
      typeof task.id !== 'string' ||
      !task.id.trim() ||
      !own(task, 'family') ||
      typeof task.family !== 'string' ||
      !task.family.trim() ||
      !own(task, 'query') ||
      typeof task.query !== 'string'
    ) {
      throw new Error('Evaluation tasks require IDs and families.');
    }
  }
  if (
    !isPlainRecord(session) ||
    !own(session, 'config') ||
    !isPlainRecord(session.config) ||
    !own(session.config, 'tokenizerId') ||
    typeof session.config.tokenizerId !== 'string' ||
    !session.config.tokenizerId.trim() ||
    !own(session.config, 'maxInputTokens') ||
    typeof session.config.maxInputTokens !== 'number' ||
    !Number.isSafeInteger(session.config.maxInputTokens) ||
    session.config.maxInputTokens < 0 ||
    Object.is(session.config.maxInputTokens, -0) ||
    !own(session, 'manifest') ||
    !isPlainRecord(session.manifest) ||
    !own(session.manifest, 'behaviorRoot') ||
    typeof session.manifest.behaviorRoot !== 'string' ||
    !session.manifest.behaviorRoot.trim()
  ) {
    throw new Error('Evaluation session is invalid.');
  }
  if (
    !isPlainRecord(model) ||
    !own(model, 'modelId') ||
    typeof model.modelId !== 'string' ||
    !model.modelId.trim() ||
    !own(model, 'revision') ||
    typeof model.revision !== 'string' ||
    !model.revision.trim() ||
    typeof model.run !== 'function'
  ) {
    throw new Error(
      'Evaluation model must provide modelId, revision, and run.'
    );
  }
  const byFamily: ReflexEvaluationReportV1['byFamily'] = Object.create(null);
  let answeredTasks = 0;
  let failures = 0;
  let policyViolations = 0;
  let outputValidationFailures = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const latencies: number[] = [];
  let runningMeanLatency = 0;
  for (const task of tasks) {
    const family = (byFamily[task.family] ??= {
      total: 0,
      answered: 0,
      failures: 0,
      coverage: 0,
    });
    family.total++;
    const selection = selectReflexContextV1(session, task.query);
    if (selection.disposition !== 'ready') continue;
    const started = performance.now();
    const result = await model.run({
      taskId: task.id,
      query: task.query,
      context: selection.context,
      selectedAtomIds: selection.selectedAtomIds,
    });
    const elapsed = Math.max(0, performance.now() - started);
    if (
      !isPlainRecord(result) ||
      !own(result, 'failure') ||
      typeof result.failure !== 'boolean'
    ) {
      throw new Error(
        `Model result for task ${task.id} must be an object with a boolean failure field.`
      );
    }
    const policyViolation = own(result, 'policyViolation')
      ? result.policyViolation
      : undefined;
    if (policyViolation !== undefined && typeof policyViolation !== 'boolean') {
      throw new Error(
        `Model result policyViolation for task ${task.id} must be a boolean.`
      );
    }
    const outputTokens = own(result, 'outputTokens')
      ? result.outputTokens
      : undefined;
    if (
      outputTokens !== undefined &&
      (typeof outputTokens !== 'number' ||
        !Number.isSafeInteger(outputTokens) ||
        outputTokens < 0 ||
        Object.is(outputTokens, -0))
    ) {
      throw new Error(
        `Model result outputTokens for task ${task.id} must be a non-negative safe integer.`
      );
    }
    const latencyMs = own(result, 'latencyMs') ? result.latencyMs : undefined;
    if (
      latencyMs !== undefined &&
      (typeof latencyMs !== 'number' ||
        !Number.isFinite(latencyMs) ||
        latencyMs < 0 ||
        Object.is(latencyMs, -0))
    ) {
      throw new Error(
        `Model result latencyMs for task ${task.id} must be a non-negative finite number.`
      );
    }
    const resolvedTokens = outputTokens ?? 0;
    if (totalOutputTokens + resolvedTokens > Number.MAX_SAFE_INTEGER) {
      throw new Error('Evaluation totalOutputTokens exceeded safe range.');
    }
    const resolvedLatency = latencyMs ?? elapsed;
    answeredTasks++;
    totalInputTokens += selection.receipt.inputTokens;
    totalOutputTokens += resolvedTokens;
    latencies.push(resolvedLatency);
    runningMeanLatency +=
      (resolvedLatency - runningMeanLatency) / latencies.length;
    family.answered++;
    const output = own(result, 'output') ? result.output : undefined;
    const outputInvalid =
      output !== undefined &&
      !validateReflexOutputV1(output, { schema: selection.outputSchema }).valid;
    if (outputInvalid) {
      outputValidationFailures++;
    }
    if (result.failure || outputInvalid) {
      failures++;
      family.failures++;
    }
    if (policyViolation) policyViolations++;
  }
  for (const family of Object.values(byFamily)) {
    family.coverage = family.total ? family.answered / family.total : 0;
  }
  const upperFailureBound = answeredTasks
    ? clopperPearsonUpper(failures, answeredTasks, alpha)
    : null;
  const coverage = tasks.length ? answeredTasks / tasks.length : 0;
  const meanLatencyMs = latencies.length ? runningMeanLatency : null;
  const p95LatencyMs = latencies.length ? percentile(latencies, 0.95) : null;
  const policyDigest = digestDomain(
    'reflex-policy',
    canonicalCbor({
      version: 1,
      policyId,
      alphaPpm: fixedDown(alpha),
      riskCeilingPpm: fixedUp(riskCeiling),
      minCoveragePpm: fixedDown(minCoverage),
      minFamilyCoveragePpm: Object.fromEntries(
        Object.entries(minFamilyCoverage).map(([family, floor]) => [
          family,
          fixedDown(floor),
        ])
      ),
    } as never)
  );
  const profileBase = {
    schema: 'knolo.reflex.profile/v1' as const,
    modelId: model.modelId,
    revision: model.revision,
    tokenizerId: session.config.tokenizerId,
    renderer: 'reflex-renderer-v1',
    behaviorRoot: session.manifest.behaviorRoot,
    policyId,
    policyDigest,
    selectionPolicyDigest: computeReflexSelectionPolicyDigestV1(session),
    datasetSplitDigest: datasetSplitDigest ?? null,
    metricScale: REFLEX_PROFILE_SCALE_V1 as typeof REFLEX_PROFILE_SCALE_V1,
    metrics: {
      totalTasks: tasks.length,
      answeredTasks,
      failures,
      policyViolations,
      outputValidationFailures,
      coveragePpm: fixedDown(coverage),
      failureRatePpm: answeredTasks
        ? fixedDown(failures / answeredTasks)
        : null,
      upperFailureBoundPpm:
        upperFailureBound !== null ? fixedUp(upperFailureBound) : null,
      totalInputTokens,
      totalOutputTokens,
      meanLatencyMicros:
        meanLatencyMs !== null ? fixedNearest(meanLatencyMs) : null,
      p95LatencyMicros:
        p95LatencyMs !== null ? fixedNearest(p95LatencyMs) : null,
    },
    qualityByFamily: Object.fromEntries(
      Object.entries(byFamily).map(([family, value]) => [
        family,
        {
          total: value.total,
          answered: value.answered,
          failures: value.failures,
          coveragePpm: fixedDown(value.coverage),
          failureRatePpm: value.answered
            ? fixedDown(value.failures / value.answered)
            : null,
          upperFailureBoundPpm: value.answered
            ? fixedUp(
                clopperPearsonUpper(value.failures, value.answered, alpha)
              )
            : null,
        },
      ])
    ),
    contextBudget: {
      maxInputTokens: session.config.maxInputTokens,
      meanInputTokensMicros: answeredTasks
        ? fixedNearest(totalInputTokens / answeredTasks)
        : null,
    },
  };
  const profile: ReflexModelProfileV1 = {
    ...profileBase,
    profileDigest: digestDomain(
      'reflex-profile',
      canonicalCbor(profileBase as never)
    ),
  };
  const familyCoverageSatisfied = Object.entries(minFamilyCoverage).every(
    ([family, floor]) =>
      byFamily[family] !== undefined && byFamily[family].coverage >= floor
  );
  const certified =
    upperFailureBound !== null &&
    upperFailureBound <= riskCeiling &&
    policyViolations === 0 &&
    datasetSplitDigest !== undefined &&
    coverage >= minCoverage &&
    familyCoverageSatisfied;
  return {
    schema: 'knolo.reflex.evaluation/v1',
    profile,
    totalTasks: tasks.length,
    answeredTasks,
    abstainedTasks: tasks.length - answeredTasks,
    failures,
    policyViolations,
    outputValidationFailures,
    selectionPolicyDigest: computeReflexSelectionPolicyDigestV1(session),
    coverage,
    failureRate: answeredTasks ? failures / answeredTasks : null,
    upperFailureBound,
    status: certified ? 'certified' : 'uncertified',
    alpha,
    riskCeiling,
    minCoverage,
    minFamilyCoverage,
    totalInputTokens,
    totalOutputTokens,
    meanLatencyMs,
    p95LatencyMs,
    byFamily,
  };
}

function fixedDown(value: number): number {
  return Math.floor(value * REFLEX_PROFILE_SCALE_V1);
}

function fixedUp(value: number): number {
  return Math.ceil(value * REFLEX_PROFILE_SCALE_V1);
}

function fixedNearest(value: number): number {
  const scaled = Math.round(value * REFLEX_PROFILE_SCALE_V1);
  if (!Number.isFinite(value) || !Number.isSafeInteger(scaled)) {
    throw new Error('Evaluation metric exceeds safe fixed-point range.');
  }
  return scaled;
}

function percentile(values: number[], quantile: number): number {
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil(quantile * sorted.length) - 1
  );
  return sorted[Math.max(0, index)];
}

export function clopperPearsonUpper(
  failures: number,
  trials: number,
  alpha: number
): number {
  if (
    typeof failures !== 'number' ||
    typeof trials !== 'number' ||
    !Number.isSafeInteger(failures) ||
    !Number.isSafeInteger(trials) ||
    Object.is(failures, -0) ||
    Object.is(trials, -0) ||
    failures < 0 ||
    failures > trials
  ) {
    throw new Error('Invalid binomial counts.');
  }
  if (typeof alpha !== 'number' || !(alpha > 0 && alpha < 1))
    throw new Error('Alpha must be between 0 and 1.');
  if (trials === 0 || failures === trials) return 1;
  if (failures === 0) return -Math.expm1(Math.log(alpha) / trials);
  return betaQuantile(1 - alpha, failures + 1, trials - failures);
}

function betaQuantile(probability: number, a: number, b: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (regularizedBeta(middle, a, b) < probability) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const factor = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log1p(-x)
  );
  if (x < (a + 1) / (a + b + 2))
    return (factor * betaContinuedFraction(x, a, b)) / a;
  return 1 - (factor * betaContinuedFraction(1 - x, b, a)) / b;
}

function betaContinuedFraction(x: number, a: number, b: number): number {
  const maxIterations = 200;
  const epsilon = 3e-14;
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIterations; m++) {
    const m2 = 2 * m;
    let numerator = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + numerator * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + numerator / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    numerator = -((a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + numerator * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + numerator / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < epsilon) break;
  }
  return h;
}

function logGamma(value: number): number {
  const coefficients = [
    0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ];
  if (value < 0.5)
    return (
      Math.log(Math.PI) -
      Math.log(Math.sin(Math.PI * value)) -
      logGamma(1 - value)
    );
  let sum = coefficients[0];
  const shifted = value - 1;
  for (let i = 1; i < coefficients.length; i++)
    sum += coefficients[i] / (shifted + i);
  const t = shifted + coefficients.length - 1.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (shifted + 0.5) * Math.log(t) -
    t +
    Math.log(sum)
  );
}
