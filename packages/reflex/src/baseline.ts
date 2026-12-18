import {
  clopperPearsonUpper,
  type ReflexEvaluationTaskV1,
  type ReflexModelAdapterV1,
} from './evaluation.js';
import { selectReflexContextV1, type ReflexSessionV1 } from './runtime.js';

export type ReflexEvaluationVariantV1 = {
  id: string;
  session?: ReflexSessionV1;
  model: ReflexModelAdapterV1;
};

export type ReflexVariantReportV1 = {
  id: string;
  modelId: string;
  totalTasks: number;
  answeredTasks: number;
  abstainedTasks: number;
  failures: number;
  policyViolations: number;
  coverage: number;
  failureRate: number | null;
  upperFailureBound: number | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  meanLatencyMs: number | null;
  p95LatencyMs: number | null;
};

export type ReflexComparisonReportV1 = {
  schema: 'knolo.reflex.comparison/v1';
  taskCount: number;
  alpha: number;
  riskCeiling: number;
  variants: ReflexVariantReportV1[];
};

export async function compareReflexVariantsV1(
  tasks: ReflexEvaluationTaskV1[],
  variants: ReflexEvaluationVariantV1[],
  options: { alpha?: number; riskCeiling?: number } = {}
): Promise<ReflexComparisonReportV1> {
  if (!isObj(options)) throw new Error('Comparison options must be an object.');
  // Only own options count: values inherited through the prototype chain
  // must not silently override the comparison defaults.
  const ownOption = (key: string): unknown =>
    Object.prototype.hasOwnProperty.call(options, key)
      ? (options as Record<string, unknown>)[key]
      : undefined;
  const alphaOption = ownOption('alpha');
  const riskOption = ownOption('riskCeiling');
  const alpha = (alphaOption === undefined ? 0.05 : alphaOption) as number;
  const riskCeiling = (riskOption === undefined ? 0.05 : riskOption) as number;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1)
    throw new Error('Comparison alpha must be between 0 and 1.');
  if (!Number.isFinite(riskCeiling) || riskCeiling <= 0 || riskCeiling >= 1)
    throw new Error('Comparison risk ceiling must be between 0 and 1.');
  if (!Array.isArray(tasks)) throw new Error('Tasks must be an array.');
  const seenTaskIds = new Set<string>();
  for (const t of tasks) {
    if (!isObj(t) || !isText(t.id) || !isText(t.family) || !isText(t.query))
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    if (seenTaskIds.has(t.id)) throw new Error(`Duplicate task ID: ${t.id}.`);
    seenTaskIds.add(t.id);
  }
  if (!Array.isArray(variants) || !variants.length)
    throw new Error('At least one evaluation variant is required.');
  const seen = new Set<string>();
  for (const v of variants) {
    if (!isObj(v) || !isText(v.id) || !isObj(v.model))
      throw new Error('Evaluation variants require IDs and model identities.');
    if (!isText(v.model.modelId) || typeof v.model.run !== 'function')
      throw new Error('Evaluation variants require IDs and model identities.');
    if (v.session !== undefined && !isSession(v.session))
      throw new Error('Evaluation variant session must be a Reflex session.');
    if (seen.has(v.id)) throw new Error(`Duplicate variant ID: ${v.id}`);
    seen.add(v.id);
  }
  const reports: ReflexVariantReportV1[] = [];
  for (const variant of variants) {
    let answeredTasks = 0;
    let failures = 0;
    let policyViolations = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const latencies: number[] = [];
    for (const task of tasks) {
      const selected = variant.session
        ? selectReflexContextV1(variant.session, task.query)
        : {
            disposition: 'ready' as const,
            context: '',
            selectedAtomIds: [] as string[],
          };
      if (selected.disposition !== 'ready') continue;
      const started = performance.now();
      const result = await variant.model.run({
        taskId: task.id,
        query: task.query,
        context: selected.context,
        selectedAtomIds: selected.selectedAtomIds,
      });
      const elapsed = performance.now() - started;
      answeredTasks++;
      totalInputTokens +=
        variant.session && 'receipt' in selected
          ? selected.receipt.inputTokens
          : countTokens(`${task.query}\n\n${selected.context}`);
      if (!isObj(result) || typeof result.failure !== 'boolean')
        throw new Error('Variant result requires a boolean failure flag.');
      if (
        result.policyViolation !== undefined &&
        typeof result.policyViolation !== 'boolean'
      )
        throw new Error('Variant policyViolation must be a boolean.');
      const { outputTokens = 0, latencyMs = elapsed } = result;
      if (
        !Number.isSafeInteger(outputTokens) ||
        outputTokens < 0 ||
        Object.is(outputTokens, -0)
      )
        throw new Error('Variant outputTokens must be a non-negative integer.');
      if (
        !Number.isFinite(latencyMs) ||
        latencyMs < 0 ||
        Object.is(latencyMs, -0)
      )
        throw new Error('Variant latencyMs must be a non-negative number.');
      totalOutputTokens += outputTokens;
      latencies.push(latencyMs);
      if (result.failure) failures++;
      if (result.policyViolation) policyViolations++;
    }
    const upperFailureBound = answeredTasks
      ? clopperPearsonUpper(failures, answeredTasks, alpha)
      : null;
    reports.push({
      id: variant.id,
      modelId: variant.model.modelId,
      totalTasks: tasks.length,
      answeredTasks,
      abstainedTasks: tasks.length - answeredTasks,
      failures,
      policyViolations,
      coverage: tasks.length ? answeredTasks / tasks.length : 0,
      failureRate: answeredTasks ? failures / answeredTasks : null,
      upperFailureBound,
      totalInputTokens,
      totalOutputTokens,
      meanLatencyMs: latencies.length
        ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
        : null,
      p95LatencyMs: latencies.length ? percentile(latencies, 0.95) : null,
    });
  }
  return {
    schema: 'knolo.reflex.comparison/v1',
    taskCount: tasks.length,
    alpha,
    riskCeiling,
    variants: reports,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const isSession = (v: unknown): v is ReflexSessionV1 =>
  isObj(v) && 'lexicalPack' in v && 'manifest' in v && 'reader' in v;
const isText = (s: unknown): s is string => typeof s === 'string' && !!s.trim();

function countTokens(text: string): number {
  return text.trim() ? text.trim().split(/\s+/u).length : 0;
}

function percentile(values: number[], quantile: number): number {
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil(quantile * sorted.length) - 1
  );
  return sorted[Math.max(0, index)];
}
