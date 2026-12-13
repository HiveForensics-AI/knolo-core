import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  computeReflexSelectionPolicyDigestV1,
  selectReflexContextV1,
  type ReflexSessionV1,
  validateReflexOutputV1,
} from './runtime.js';

export const REFLEX_PROFILE_SCALE_V1 = 1_000_000;
const MAX_LATENCY_MS = Math.floor(
  Number.MAX_SAFE_INTEGER / REFLEX_PROFILE_SCALE_V1
);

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

export async function evaluateReflexPolicyV1(
  session: ReflexSessionV1,
  tasks: ReflexEvaluationTaskV1[],
  model: ReflexModelAdapterV1,
  config: ReflexEvaluationConfig = {}
): Promise<ReflexEvaluationReportV1> {
  const sessionMeta = snapshotValidSession(session);
  if (!sessionMeta) throw new Error('Invalid Reflex session.');
  if (!isRecord(config))
    throw new Error('Evaluation config must be an object.');
  if (!isRecord(model)) {
    throw new Error(
      'Evaluation model adapter requires modelId, revision, and run.'
    );
  }
  const modelId = model.modelId;
  const revision = model.revision;
  const runModel = model.run;
  if (
    typeof modelId !== 'string' ||
    !modelId.trim() ||
    typeof revision !== 'string' ||
    !revision.trim() ||
    typeof runModel !== 'function'
  ) {
    throw new Error(
      'Evaluation model adapter requires modelId, revision, and run.'
    );
  }
  assertWellFormedString(
    modelId,
    'Evaluation modelId must be well-formed UTF-16.'
  );
  assertWellFormedString(
    revision,
    'Evaluation revision must be well-formed UTF-16.'
  );
  const rawMinFamilyCoverage = config.minFamilyCoverage;
  if (rawMinFamilyCoverage !== undefined && !isRecord(rawMinFamilyCoverage)) {
    throw new Error('Evaluation minFamilyCoverage must be an object.');
  }
  const rawAlpha = config.alpha;
  const alpha = rawAlpha !== undefined ? rawAlpha : 0.05;
  const rawRiskCeiling = config.riskCeiling;
  const riskCeiling = rawRiskCeiling !== undefined ? rawRiskCeiling : 0.05;
  const rawMinCoverageInput = config.minCoverage;
  const rawMinCoverage =
    rawMinCoverageInput !== undefined ? rawMinCoverageInput : 1;
  if (typeof alpha !== 'number' || !(alpha > 0 && alpha < 1))
    throw new Error('Evaluation alpha must be between 0 and 1.');
  if (typeof riskCeiling !== 'number' || !(riskCeiling > 0 && riskCeiling < 1))
    throw new Error('Evaluation risk ceiling must be between 0 and 1.');
  if (
    typeof rawMinCoverage !== 'number' ||
    !(rawMinCoverage >= 0 && rawMinCoverage <= 1)
  )
    throw new Error('Evaluation minimum coverage must be between 0 and 1.');
  const minCoverage = normalizeZero(rawMinCoverage);
  const minFamilyEntries: Array<[string, number]> = [];
  for (const [family, floor] of Object.entries(rawMinFamilyCoverage ?? {})) {
    assertWellFormedString(
      family,
      'Evaluation minFamilyCoverage family must be well-formed UTF-16.'
    );
    if (typeof floor !== 'number' || !(floor >= 0 && floor <= 1))
      throw new Error(
        `Evaluation minimum coverage for ${family} must be between 0 and 1.`
      );
    minFamilyEntries.push([family, normalizeZero(floor)]);
  }
  const minFamilyCoverage: Record<string, number> =
    Object.fromEntries(minFamilyEntries);
  const rawPolicyId = config.policyId;
  if (rawPolicyId !== undefined) {
    if (typeof rawPolicyId !== 'string' || !rawPolicyId.trim()) {
      throw new Error('Evaluation policyId must be a non-empty string.');
    }
    assertWellFormedString(
      rawPolicyId,
      'Evaluation policyId must be well-formed UTF-16.'
    );
  }
  const datasetSplitDigest = config.datasetSplitDigest;
  if (
    datasetSplitDigest !== undefined &&
    (typeof datasetSplitDigest !== 'string' ||
      !/^sha256-[0-9a-f]{64}$/.test(datasetSplitDigest))
  )
    throw new Error('Evaluation datasetSplitDigest must be a SHA-256 digest.');
  if (!isArraySafe(tasks)) {
    throw new Error('Evaluation tasks require IDs, families, and queries.');
  }
  const taskCount = tasks.length;
  const validatedTasks: Array<{ id: string; family: string; query: string }> =
    [];
  for (let index = 0; index < taskCount; index++) {
    const task = hasOwn(tasks, String(index)) ? tasks[index] : undefined;
    if (!isRecord(task)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    const id = task.id;
    const family = task.family;
    const query = task.query;
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof family !== 'string' ||
      !family.trim() ||
      typeof query !== 'string' ||
      !query.trim()
    ) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    assertWellFormedString(
      id,
      'Evaluation task id must be well-formed UTF-16.'
    );
    assertWellFormedString(
      family,
      'Evaluation task family must be well-formed UTF-16.'
    );
    assertWellFormedString(
      query,
      'Evaluation task query must be well-formed UTF-16.'
    );
    validatedTasks.push({ id, family, query });
  }
  const selectionPolicyDigest = computeReflexSelectionPolicyDigestV1(session);
  const familyStats = new Map<
    string,
    { total: number; answered: number; failures: number; coverage: number }
  >();
  let answeredTasks = 0;
  let failures = 0;
  let policyViolations = 0;
  let outputValidationFailures = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const latencies: number[] = [];
  for (const task of validatedTasks) {
    let family = familyStats.get(task.family);
    if (!family) {
      family = {
        total: 0,
        answered: 0,
        failures: 0,
        coverage: 0,
      };
      familyStats.set(task.family, family);
    }
    family.total++;
    const selection = selectReflexContextV1(session, task.query);
    if (selection.disposition !== 'ready') continue;
    const started = performance.now();
    const result = await runModel.call(model, {
      taskId: task.id,
      query: task.query,
      context: selection.context,
      selectedAtomIds: selection.selectedAtomIds,
    });
    const elapsed = Math.min(
      MAX_LATENCY_MS,
      Math.max(0, performance.now() - started)
    );
    if (!isRecord(result)) {
      throw new Error(
        `Evaluation model result requires a boolean failure for task: ${task.id}`
      );
    }
    const failure = result.failure;
    const policyViolation = result.policyViolation;
    const rawOutputTokens = result.outputTokens;
    const rawLatencyMs = result.latencyMs;
    const output = result.output;
    if (typeof failure !== 'boolean') {
      throw new Error(
        `Evaluation model result requires a boolean failure for task: ${task.id}`
      );
    }
    if (policyViolation !== undefined && typeof policyViolation !== 'boolean') {
      throw new Error(
        `Evaluation model policyViolation must be boolean for task: ${task.id}`
      );
    }
    if (
      rawOutputTokens !== undefined &&
      (typeof rawOutputTokens !== 'number' ||
        !Number.isSafeInteger(rawOutputTokens) ||
        rawOutputTokens < 0)
    ) {
      throw new Error(
        `Evaluation model outputTokens must be a non-negative safe integer for task: ${task.id}`
      );
    }
    if (
      rawLatencyMs !== undefined &&
      (typeof rawLatencyMs !== 'number' ||
        !Number.isFinite(rawLatencyMs) ||
        rawLatencyMs < 0 ||
        rawLatencyMs > MAX_LATENCY_MS)
    ) {
      throw new Error(
        `Evaluation model latencyMs must be a non-negative finite number within microsecond safe-integer bounds for task: ${task.id}`
      );
    }
    const outputTokens =
      rawOutputTokens === undefined ? 0 : normalizeZero(rawOutputTokens);
    const latency =
      rawLatencyMs === undefined ? elapsed : normalizeZero(rawLatencyMs);
    if (
      totalInputTokens >
      Number.MAX_SAFE_INTEGER - selection.receipt.inputTokens
    ) {
      throw new Error(
        'Evaluation totalInputTokens exceeds safe integer range.'
      );
    }
    if (totalOutputTokens > Number.MAX_SAFE_INTEGER - outputTokens) {
      throw new Error(
        'Evaluation totalOutputTokens exceeds safe integer range.'
      );
    }
    answeredTasks++;
    totalInputTokens += selection.receipt.inputTokens;
    totalOutputTokens += outputTokens;
    latencies.push(latency);
    family.answered++;
    const outputInvalid =
      output !== undefined &&
      !validateReflexOutputV1(output, { schema: selection.outputSchema }).valid;
    if (outputInvalid) {
      outputValidationFailures++;
    }
    if (failure || outputInvalid) {
      failures++;
      family.failures++;
    }
    if (policyViolation) policyViolations++;
  }
  for (const family of familyStats.values()) {
    family.coverage = family.total ? family.answered / family.total : 0;
  }
  const byFamily: ReflexEvaluationReportV1['byFamily'] = Object.fromEntries(
    familyStats.entries()
  );
  const upperFailureBound = answeredTasks
    ? clopperPearsonUpper(failures, answeredTasks, alpha)
    : null;
  const totalTasks = validatedTasks.length;
  const coverage = totalTasks ? answeredTasks / totalTasks : 0;
  const meanLatencyMs = latencies.length ? mean(latencies) : null;
  const p95LatencyMs = latencies.length ? percentile(latencies, 0.95) : null;
  const policyId = rawPolicyId ?? 'reflex-finite-policy-v1';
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
    modelId,
    revision,
    tokenizerId: sessionMeta.tokenizerId,
    renderer: 'reflex-renderer-v1',
    behaviorRoot: sessionMeta.behaviorRoot,
    policyId,
    policyDigest,
    selectionPolicyDigest,
    datasetSplitDigest: datasetSplitDigest ?? null,
    metricScale: REFLEX_PROFILE_SCALE_V1 as typeof REFLEX_PROFILE_SCALE_V1,
    metrics: {
      totalTasks,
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
      [...familyStats.entries()].map(([family, value]) => [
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
      maxInputTokens: sessionMeta.maxInputTokens,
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
    ([family, floor]) => {
      const stats = familyStats.get(family);
      return stats !== undefined && stats.coverage >= floor;
    }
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
    totalTasks,
    answeredTasks,
    abstainedTasks: totalTasks - answeredTasks,
    failures,
    policyViolations,
    outputValidationFailures,
    selectionPolicyDigest,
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
  const scaled = Math.floor(value * REFLEX_PROFILE_SCALE_V1);
  if (!Number.isSafeInteger(scaled))
    throw new Error('Evaluation metric exceeds safe integer range.');
  return normalizeZero(scaled);
}

function fixedUp(value: number): number {
  const scaled = Math.ceil(value * REFLEX_PROFILE_SCALE_V1);
  if (!Number.isSafeInteger(scaled))
    throw new Error('Evaluation metric exceeds safe integer range.');
  return normalizeZero(scaled);
}

function fixedNearest(value: number): number {
  const scaled = Math.round(value * REFLEX_PROFILE_SCALE_V1);
  if (!Number.isSafeInteger(scaled))
    throw new Error('Evaluation metric exceeds safe integer range.');
  return normalizeZero(scaled);
}

function mean(values: number[]): number {
  let current = 0;
  for (let index = 0; index < values.length; index++) {
    current += (values[index] - current) / (index + 1);
  }
  return normalizeZero(current);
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
    failures < 0 ||
    failures > trials
  ) {
    throw new Error('Invalid binomial counts.');
  }
  if (typeof alpha !== 'number' || !(alpha > 0 && alpha < 1))
    throw new Error('Alpha must be between 0 and 1.');
  if (trials === 0 || failures === trials) return 1;
  if (failures === 0) return -Math.expm1(Math.log(alpha) / trials);
  if (failures === trials - 1) return Math.exp(Math.log1p(-alpha) / trials);
  const a = failures + 1;
  const b = trials - failures;
  if (alpha <= 0.5) {
    // Solve complementary Beta tail I_{1-p}(b, a) = alpha directly to avoid 1 - alpha cancellation.
    if (regularizedBeta(0.5, 0.5, b, a) > alpha) {
      const { low } = bisectInterval(
        0,
        0.5,
        (q) => regularizedBeta(q, 1 - q, b, a) < alpha
      );
      return 1 - low;
    }
    const { high } = bisectInterval(
      0,
      0.5,
      (p) => regularizedBeta(1 - p, p, b, a) > alpha
    );
    return high;
  }
  const target = 1 - alpha;
  if (regularizedBeta(0.5, 0.5, a, b) < target) {
    const { low } = bisectInterval(
      0,
      0.5,
      (q) => regularizedBeta(1 - q, q, a, b) > target
    );
    return 1 - low;
  }
  const { high } = bisectInterval(
    0,
    0.5,
    (p) => regularizedBeta(p, 1 - p, a, b) < target
  );
  return high;
}

function snapshotValidSession(value: unknown): {
  behaviorRoot: string;
  tokenizerId: string;
  maxInputTokens: number;
} | null {
  try {
    if (
      !isRecord(value) ||
      !hasOwn(value, 'lexicalPack') ||
      !hasOwn(value, 'manifest') ||
      !hasOwn(value, 'reader') ||
      !hasOwn(value, 'config')
    ) {
      return null;
    }
    const lexicalPack = value.lexicalPack;
    const manifest = value.manifest;
    const reader = value.reader;
    const sessionConfig = value.config;
    if (
      lexicalPack === null ||
      typeof lexicalPack !== 'object' ||
      !isRecord(manifest) ||
      !isRecord(reader) ||
      !isRecord(sessionConfig)
    ) {
      return null;
    }
    const behaviorRoot = manifest.behaviorRoot;
    const stateRoot = reader.stateRoot;
    const commitDigest = reader.commitDigest;
    const namespace = sessionConfig.namespace;
    const tokenizerId = sessionConfig.tokenizerId;
    const topK = sessionConfig.topK;
    const maxContextAtoms = sessionConfig.maxContextAtoms;
    const rawMaxInputTokens = sessionConfig.maxInputTokens;
    if (
      typeof behaviorRoot !== 'string' ||
      !isWellFormedString(behaviorRoot) ||
      typeof stateRoot !== 'string' ||
      typeof commitDigest !== 'string' ||
      typeof namespace !== 'string' ||
      !namespace.trim() ||
      !isWellFormedString(namespace) ||
      typeof tokenizerId !== 'string' ||
      !tokenizerId.trim() ||
      !isWellFormedString(tokenizerId) ||
      typeof topK !== 'number' ||
      !Number.isSafeInteger(topK) ||
      topK < 1 ||
      typeof maxContextAtoms !== 'number' ||
      !Number.isSafeInteger(maxContextAtoms) ||
      maxContextAtoms < 0 ||
      typeof rawMaxInputTokens !== 'number' ||
      !Number.isSafeInteger(rawMaxInputTokens) ||
      rawMaxInputTokens < 0 ||
      !(value.atoms instanceof Map) ||
      !(value.bundles instanceof Map) ||
      !(value.projections instanceof Map)
    ) {
      return null;
    }
    return {
      behaviorRoot,
      tokenizerId,
      maxInputTokens: normalizeZero(rawMaxInputTokens),
    };
  } catch {
    return null;
  }
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function isWellFormedString(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= value.length) return false;
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function assertWellFormedString(value: string, message: string): void {
  if (!isWellFormedString(value)) throw new Error(message);
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

function bisectInterval(
  low: number,
  high: number,
  shouldRaiseLow: (middle: number) => boolean
): { low: number; high: number } {
  for (let i = 0; i < 160; i++) {
    const middle = low + (high - low) / 2;
    if (middle === low || middle === high) break;
    if (shouldRaiseLow(middle)) low = middle;
    else high = middle;
  }
  return { low, high };
}

function regularizedBeta(x: number, y: number, a: number, b: number): number {
  if (x <= 0 || y >= 1) return 0;
  if (x >= 1 || y <= 0) return 1;
  const n = a + b;
  const diff = a * y - b * x;
  const dev =
    devianceTerm(a, x * n, diff, x, y, b) +
    devianceTerm(b, y * n, -diff, y, x, a);
  if (Math.min(a, b) >= 1e7) {
    const sigmaN = Math.sqrt((a / n) * b);
    const z = -diff / sigmaN;
    if (Math.abs(z) < 0.75) {
      const w = (z < 0 ? -1 : 1) * Math.sqrt(2 * Math.max(0, dev));
      const phi = Math.exp(-dev) / Math.sqrt(2 * Math.PI);
      const normalCdf = 0.5 * (1 + erfSmall(w / Math.SQRT2));
      const correction =
        Math.abs(w) < 1e-4 ? (b - a) / (3 * n * sigmaN) : 1 / w - 1 / z;
      return Math.min(1, Math.max(0, normalCdf + phi * correction));
    }
  }
  const logFactor =
    stirlingCorrection(n) -
    stirlingCorrection(a) -
    stirlingCorrection(b) +
    0.5 * Math.log(((a / n) * b) / (2 * Math.PI)) -
    dev;
  const useDirect = diff + y - x > 0;
  if (logFactor < -780) return useDirect ? 0 : 1;
  const cf = useDirect
    ? betaContinuedFraction(x, y, a, b)
    : betaContinuedFraction(y, x, b, a);
  const tail = Math.exp(logFactor + Math.log(cf / (useDirect ? a : b)));
  if (useDirect) return Math.min(1, Math.max(0, tail));
  return Math.min(1, Math.max(0, 1 - tail));
}

function betaContinuedFraction(
  x: number,
  y: number,
  a: number,
  b: number
): number {
  const maxIterations = 10_000;
  const epsilon = 3e-14;
  const lambda = a * y - b * x;
  let aPrev2 = 1;
  let bPrev2 = 1;
  let aPrev1 = 1;
  let bPrev1 = (lambda + 1) / (a + 1);
  let prevRatio = aPrev1 / bPrev1;
  for (let m = 1; m <= maxIterations; m++) {
    const m2 = 2 * m;
    const aOdd = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    if (aOdd === 0) return prevRatio;
    const aEven = aPrev1 + aOdd * aPrev2;
    const bEven = bPrev1 + aOdd * bPrev2;
    const onePlusAEven =
      ((a + m) * (lambda + m2 + 1 + m * y) + m * (m + 1)) /
      ((a + m2) * (a + m2 + 1));
    const aNext = onePlusAEven * aPrev1 + aOdd * aPrev2;
    const bNext = onePlusAEven * bPrev1 + aOdd * bPrev2;
    const scale = Math.max(Math.abs(aNext), Math.abs(bNext), 1e-300);
    aPrev2 = aEven / scale;
    bPrev2 = bEven / scale;
    aPrev1 = aNext / scale;
    bPrev1 = bNext / scale;
    const ratio = aPrev1 / bPrev1;
    if (Math.abs(ratio - prevRatio) <= epsilon * Math.abs(ratio)) return ratio;
    prevRatio = ratio;
  }
  return prevRatio;
}

function stirlingCorrection(z: number): number {
  if (z >= 12) {
    const inv = 1 / z;
    const inv2 = inv * inv;
    return (
      inv *
      (1 / 12 +
        inv2 *
          (-1 / 360 +
            inv2 *
              (1 / 1260 +
                inv2 *
                  (-1 / 1680 + inv2 * (1 / 1188 - (691 / 360360) * inv2)))))
    );
  }
  return (
    logGamma(z) - (z - 0.5) * Math.log(z) + z - 0.5 * Math.log(2 * Math.PI)
  );
}

function devianceTerm(
  k: number,
  mu: number,
  diff: number,
  prob: number,
  compProb: number,
  other: number
): number {
  if (Math.abs(diff) < 0.1 * (k + mu)) {
    let sum = (diff * diff) / (k + mu);
    const v = diff / (k + mu);
    let term = 2 * k * v;
    const v2 = v * v;
    for (let j = 1; j < 1000; j++) {
      term *= v2;
      const next = sum + term / (2 * j + 1);
      if (next === sum) return next;
      sum = next;
    }
    return sum;
  }
  const logProb = prob > 0.5 ? Math.log1p(-compProb) : Math.log(prob);
  return k * (-Math.log1p(other / k) - logProb) - diff;
}

function erfSmall(u: number): number {
  let term = u;
  let sum = u;
  const u2 = -u * u;
  for (let k = 1; k < 40; k++) {
    term *= u2 / k;
    const next = sum + term / (2 * k + 1);
    if (next === sum) break;
    sum = next;
  }
  return (2 / Math.sqrt(Math.PI)) * sum;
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
