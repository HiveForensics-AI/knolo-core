import {
  clopperPearsonUpper,
  type ReflexEvaluationTaskV1,
  type ReflexModelAdapterV1,
} from './evaluation.js';
import {
  selectReflexContextV1,
  validateReflexOutputV1,
  type ReflexSessionV1,
} from './runtime.js';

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
  outputValidationFailures: number;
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
  const taskLen = tasks.length;
  if (
    typeof taskLen !== 'number' ||
    !Number.isSafeInteger(taskLen) ||
    taskLen < 0 ||
    Object.is(taskLen, -0)
  ) {
    throw new Error('Tasks must be a valid array.');
  }
  const snappedTasks: Array<{ id: string; family: string; query: string }> = [];
  const seenTaskIds = new Set<string>();
  for (let index = 0; index < taskLen; index += 1) {
    if (tasks.length !== taskLen) {
      throw new Error('Tasks array mutated during traversal.');
    }
    if (!Object.prototype.hasOwnProperty.call(tasks, index)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    const t = tasks[index];
    if (tasks.length !== taskLen) {
      throw new Error('Tasks array mutated during traversal.');
    }
    if (!isObj(t)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    const taskId = own(t, 'id');
    const family = own(t, 'family');
    const query = own(t, 'query');
    if (tasks.length !== taskLen) {
      throw new Error('Tasks array mutated during traversal.');
    }
    if (!isText(taskId) || !isText(family) || !isText(query)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    if (seenTaskIds.has(taskId)) {
      throw new Error(`Duplicate task ID: ${taskId}.`);
    }
    seenTaskIds.add(taskId);
    snappedTasks.push({ id: taskId, family, query });
  }
  if (tasks.length !== taskLen) {
    throw new Error('Tasks array mutated during traversal.');
  }
  if (!Array.isArray(variants))
    throw new Error('At least one evaluation variant is required.');
  const variantLen = variants.length;
  if (
    typeof variantLen !== 'number' ||
    !Number.isSafeInteger(variantLen) ||
    variantLen < 1 ||
    Object.is(variantLen, -0)
  ) {
    throw new Error('At least one evaluation variant is required.');
  }
  const snappedVariants: Array<{
    id: string;
    model: ReflexModelAdapterV1;
    modelId: string;
    run: ReflexModelAdapterV1['run'];
    session?: ReflexSessionV1;
  }> = [];
  const seen = new Set<string>();
  for (let index = 0; index < variantLen; index += 1) {
    if (variants.length !== variantLen) {
      throw new Error('Variants array mutated during traversal.');
    }
    if (!Object.prototype.hasOwnProperty.call(variants, index)) {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    const v = variants[index];
    if (variants.length !== variantLen) {
      throw new Error('Variants array mutated during traversal.');
    }
    if (!isObj(v)) {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    const variantId = own(v, 'id');
    const model = own(v, 'model');
    if (variants.length !== variantLen) {
      throw new Error('Variants array mutated during traversal.');
    }
    if (!isText(variantId) || !isModel(model)) {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    const modelId = model.modelId;
    const run = model.run;
    if (variants.length !== variantLen) {
      throw new Error('Variants array mutated during traversal.');
    }
    if (!isText(modelId) || typeof run !== 'function') {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    const session = own(v, 'session');
    if (variants.length !== variantLen) {
      throw new Error('Variants array mutated during traversal.');
    }
    if (session !== undefined && !isSession(session)) {
      throw new Error('Evaluation variant session must be a Reflex session.');
    }
    if (seen.has(variantId)) {
      throw new Error(`Duplicate variant ID: ${variantId}`);
    }
    seen.add(variantId);
    snappedVariants.push({
      id: variantId,
      model: model as ReflexModelAdapterV1,
      modelId,
      run: run as ReflexModelAdapterV1['run'],
      session,
    });
  }
  if (variants.length !== variantLen) {
    throw new Error('Variants array mutated during traversal.');
  }
  const taskCount = snappedTasks.length;
  const reports: ReflexVariantReportV1[] = [];
  for (const variant of snappedVariants) {
    const session = variant.session;
    let answeredTasks = 0;
    let failures = 0;
    let policyViolations = 0;
    let outputValidationFailures = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const latencies: number[] = [];
    for (const task of snappedTasks) {
      const selected = session
        ? selectReflexContextV1(session, task.query)
        : {
            disposition: 'ready' as const,
            context: '',
            selectedAtomIds: [] as string[],
          };
      if (selected.disposition !== 'ready') continue;
      const started = performance.now();
      const result = await variant.run.call(variant.model, {
        taskId: task.id,
        query: task.query,
        context: selected.context,
        selectedAtomIds: selected.selectedAtomIds,
      });
      const elapsed = Math.max(0, performance.now() - started);
      answeredTasks++;
      const inputTokens =
        session && 'receipt' in selected
          ? selected.receipt.inputTokens
          : countTokens(`${task.query}\n\n${selected.context}`);
      if (
        typeof inputTokens !== 'number' ||
        !Number.isSafeInteger(inputTokens) ||
        inputTokens < 0 ||
        Object.is(inputTokens, -0)
      ) {
        throw new Error('Variant inputTokens must be a non-negative integer.');
      }
      if (inputTokens > Number.MAX_SAFE_INTEGER - totalInputTokens) {
        throw new Error('Variant totalInputTokens exceeds safe integer range.');
      }
      totalInputTokens += inputTokens;
      if (!isObj(result)) {
        throw new Error('Variant result requires a boolean failure flag.');
      }
      const failure = own(result, 'failure');
      if (typeof failure !== 'boolean') {
        throw new Error('Variant result requires a boolean failure flag.');
      }
      const policyViolation = own(result, 'policyViolation');
      if (policyViolation !== undefined && typeof policyViolation !== 'boolean')
        throw new Error('Variant policyViolation must be a boolean.');
      const rawOutputTokens = own(result, 'outputTokens');
      const outputTokens =
        rawOutputTokens === undefined ? 0 : (rawOutputTokens as number);
      const rawLatencyMs = own(result, 'latencyMs');
      const latencyMs =
        rawLatencyMs === undefined ? elapsed : (rawLatencyMs as number);
      if (
        typeof outputTokens !== 'number' ||
        !Number.isSafeInteger(outputTokens) ||
        outputTokens < 0 ||
        Object.is(outputTokens, -0)
      )
        throw new Error('Variant outputTokens must be a non-negative integer.');
      if (outputTokens > Number.MAX_SAFE_INTEGER - totalOutputTokens)
        throw new Error(
          'Variant totalOutputTokens exceeds safe integer range.'
        );
      if (
        typeof latencyMs !== 'number' ||
        !Number.isFinite(latencyMs) ||
        latencyMs < 0 ||
        Object.is(latencyMs, -0)
      )
        throw new Error('Variant latencyMs must be a non-negative number.');
      const output = own(result, 'output');
      const outputInvalid =
        output !== undefined &&
        session !== undefined &&
        'outputSchema' in selected &&
        selected.outputSchema !== null &&
        !validateReflexOutputV1(output, { schema: selected.outputSchema })
          .valid;
      totalOutputTokens += outputTokens;
      latencies.push(latencyMs);
      if (outputInvalid) outputValidationFailures++;
      if (failure || outputInvalid) failures++;
      if (policyViolation) policyViolations++;
    }
    const upperFailureBound = answeredTasks
      ? clopperPearsonUpper(failures, answeredTasks, alpha)
      : null;
    reports.push({
      id: variant.id,
      modelId: variant.modelId,
      totalTasks: taskCount,
      answeredTasks,
      abstainedTasks: taskCount - answeredTasks,
      failures,
      policyViolations,
      outputValidationFailures,
      coverage: taskCount ? answeredTasks / taskCount : 0,
      failureRate: answeredTasks ? failures / answeredTasks : null,
      upperFailureBound,
      totalInputTokens,
      totalOutputTokens,
      meanLatencyMs: latencies.length
        ? latencies.reduce(
            (mean, value, index) => mean + (value - mean) / (index + 1),
            0
          )
        : null,
      p95LatencyMs: latencies.length ? percentile(latencies, 0.95) : null,
    });
  }
  return {
    schema: 'knolo.reflex.comparison/v1',
    taskCount,
    alpha,
    riskCeiling,
    variants: reports,
  };
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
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
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const SENTINEL_TARGET = {};
const NOOP = (): void => {};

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

function isRealMap(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return hasIntrinsicSlot(MAP_SIZE, value);
}

function isExoticBuiltIn(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // not a TypedArray
    }
  }
  if (
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(PROMISE_THEN, value, NOOP, NOOP) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      SENTINEL_TARGET
    ) ||
    hasIntrinsicSlot(ERROR_STACK, value) ||
    ERROR_IS_ERROR?.(value) === true
  ) {
    return true;
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return OBJECT_TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

const own = (obj: object, key: string): unknown =>
  HAS_OWN.call(obj, key) ? (obj as Record<string, unknown>)[key] : undefined;
const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  !isExoticBuiltIn(v);
// A model may be any object with these members: a class instance, or a module
// loaded with `import * as model`, which is not a plain object.
const isModel = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const isSession = (v: unknown): v is ReflexSessionV1 => {
  if (!isObj(v)) return false;
  const reader = own(v, 'reader');
  const manifest = own(v, 'manifest');
  const lexicalPack = own(v, 'lexicalPack');
  const config = own(v, 'config');
  const atoms = own(v, 'atoms');
  const bundles = own(v, 'bundles');
  const projections = own(v, 'projections');
  return (
    isObj(reader) &&
    isObj(manifest) &&
    isObj(lexicalPack) &&
    isObj(config) &&
    isText(own(config, 'namespace')) &&
    isRealMap(atoms) &&
    isRealMap(bundles) &&
    isRealMap(projections)
  );
};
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
