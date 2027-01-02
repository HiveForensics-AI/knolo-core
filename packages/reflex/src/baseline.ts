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
  let alphaOption: unknown;
  let riskOption: unknown;
  try {
    alphaOption = own(options, 'alpha');
    riskOption = own(options, 'riskCeiling');
  } catch {
    throw new Error('Comparison options must be an object.');
  }
  const alpha = (alphaOption === undefined ? 0.05 : alphaOption) as number;
  const riskCeiling = (riskOption === undefined ? 0.05 : riskOption) as number;
  if (
    typeof alpha !== 'number' ||
    !Number.isFinite(alpha) ||
    Object.is(alpha, -0) ||
    alpha <= 0 ||
    alpha >= 1
  )
    throw new Error('Comparison alpha must be between 0 and 1.');
  if (
    typeof riskCeiling !== 'number' ||
    !Number.isFinite(riskCeiling) ||
    Object.is(riskCeiling, -0) ||
    riskCeiling <= 0 ||
    riskCeiling >= 1
  )
    throw new Error('Comparison risk ceiling must be between 0 and 1.');
  if (!isArraySafe(tasks)) throw new Error('Tasks must be an array.');
  const expectedTasksLen = safeArrayLength(tasks);
  if (expectedTasksLen === null) throw new Error('Tasks must be an array.');
  const snappedTasks: Array<{ id: string; family: string; query: string }> = [];
  const seenTaskIds = new Set<string>();
  for (let index = 0; index < expectedTasksLen; index += 1) {
    let t: unknown;
    try {
      if (
        tasks.length !== expectedTasksLen ||
        !BRAND_REFLECT_APPLY(BRAND_HAS_OWN, tasks, [index])
      ) {
        throw new Error('Evaluation tasks require IDs, families, and queries.');
      }
      t = tasks[index];
      if (tasks.length !== expectedTasksLen) {
        throw new Error('Evaluation tasks require IDs, families, and queries.');
      }
    } catch {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    if (!isObj(t)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    let taskId: unknown;
    let family: unknown;
    let query: unknown;
    try {
      taskId = own(t, 'id');
      family = own(t, 'family');
      query = own(t, 'query');
    } catch {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    if (!isText(taskId) || !isText(family) || !isText(query)) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    if (seenTaskIds.has(taskId)) {
      throw new Error(`Duplicate task ID: ${taskId}.`);
    }
    if (safeArrayLength(tasks) !== expectedTasksLen) {
      throw new Error('Evaluation tasks require IDs, families, and queries.');
    }
    seenTaskIds.add(taskId);
    snappedTasks.push({ id: taskId, family, query });
  }
  if (!isArraySafe(variants))
    throw new Error('At least one evaluation variant is required.');
  const expectedVariantsLen = safeArrayLength(variants);
  if (expectedVariantsLen === null || expectedVariantsLen === 0)
    throw new Error('At least one evaluation variant is required.');
  const snappedVariants: Array<{
    id: string;
    model: ReflexModelAdapterV1;
    modelId: string;
    run: ReflexModelAdapterV1['run'];
    session?: ReflexSessionV1;
  }> = [];
  const seen = new Set<string>();
  for (let index = 0; index < expectedVariantsLen; index += 1) {
    let v: unknown;
    try {
      if (
        variants.length !== expectedVariantsLen ||
        !BRAND_REFLECT_APPLY(BRAND_HAS_OWN, variants, [index])
      ) {
        throw new Error(
          'Evaluation variants require IDs and model identities.'
        );
      }
      v = variants[index];
      if (variants.length !== expectedVariantsLen) {
        throw new Error(
          'Evaluation variants require IDs and model identities.'
        );
      }
    } catch {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    if (!isObj(v)) {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    let variantId: unknown;
    let model: unknown;
    try {
      variantId = own(v, 'id');
      model = own(v, 'model');
    } catch {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    if (!isText(variantId) || !isObjectLike(model)) {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    let modelId: unknown;
    let run: unknown;
    try {
      modelId = model.modelId;
      run = model.run;
    } catch {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    if (!isText(modelId) || typeof run !== 'function') {
      throw new Error('Evaluation variants require IDs and model identities.');
    }
    let session: unknown;
    try {
      session = own(v, 'session');
    } catch {
      throw new Error('Evaluation variant session must be a Reflex session.');
    }
    if (session !== undefined && !isSession(session)) {
      throw new Error('Evaluation variant session must be a Reflex session.');
    }
    if (seen.has(variantId)) {
      throw new Error(`Duplicate variant ID: ${variantId}`);
    }
    if (safeArrayLength(variants) !== expectedVariantsLen) {
      throw new Error('Evaluation variants require IDs and model identities.');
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
        selectedAtomIds: [...selected.selectedAtomIds],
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
      let failure: unknown;
      try {
        failure = own(result, 'failure');
      } catch {
        throw new Error('Variant result requires a boolean failure flag.');
      }
      if (typeof failure !== 'boolean') {
        throw new Error('Variant result requires a boolean failure flag.');
      }
      let policyViolation: unknown;
      try {
        policyViolation = own(result, 'policyViolation');
      } catch {
        throw new Error('Variant policyViolation must be a boolean.');
      }
      if (policyViolation !== undefined && typeof policyViolation !== 'boolean')
        throw new Error('Variant policyViolation must be a boolean.');
      let rawOutputTokens: unknown;
      try {
        rawOutputTokens = own(result, 'outputTokens');
      } catch {
        throw new Error('Variant outputTokens must be a non-negative integer.');
      }
      const outputTokens =
        rawOutputTokens === undefined ? 0 : (rawOutputTokens as number);
      let rawLatencyMs: unknown;
      try {
        rawLatencyMs = own(result, 'latencyMs');
      } catch {
        throw new Error('Variant latencyMs must be a non-negative number.');
      }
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

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_HAS_OWN = Object.prototype.hasOwnProperty;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_WEAK_PROBE = {};
const BRAND_NOOP = (): void => {};

const own = (obj: object, key: string): unknown =>
  BRAND_REFLECT_APPLY(BRAND_HAS_OWN, obj, [key])
    ? (obj as Record<string, unknown>)[key]
    : undefined;

const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;

const isArraySafe = (v: unknown): v is unknown[] => {
  try {
    return Array.isArray(v);
  } catch {
    return false;
  }
};

const safeArrayLength = (arr: unknown[]): number | null => {
  try {
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    return len;
  } catch {
    return null;
  }
};

const isObjectLike = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object') return false;
  try {
    return !Array.isArray(v);
  } catch {
    return false;
  }
};

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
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
  NODE_UTIL_TYPES?.isNativeError
    ? (v: unknown) => Boolean(NODE_UTIL_TYPES.isNativeError?.(v))
    : undefined;

function hasErrorIntrinsicBrand(value: object): boolean {
  if (value instanceof Error) return true;
  if (BRAND_IS_NATIVE_ERROR && BRAND_IS_NATIVE_ERROR(value)) return true;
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
  if (NODE_UTIL_TYPES?.isPromise?.(value)) return true;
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

const isObj = (v: unknown): v is Record<string, unknown> => {
  if (!isObjectLike(v)) return false;
  try {
    if (ArrayBuffer.isView(v)) return false;
    Reflect.ownKeys(v);
    return !hasExoticOrBuiltinBrand(v);
  } catch {
    return false;
  }
};

const isMapLike = (v: unknown): v is Map<unknown, unknown> => {
  if (!v || typeof v !== 'object') return false;
  if (MAP_SIZE_GETTER) {
    try {
      return typeof MAP_SIZE_GETTER.call(v) === 'number';
    } catch {
      return false;
    }
  }
  return v instanceof Map;
};

const isSession = (v: unknown): v is ReflexSessionV1 => {
  if (!isObjectLike(v)) return false;
  try {
    const reader = own(v, 'reader');
    const manifest = own(v, 'manifest');
    const lexicalPack = own(v, 'lexicalPack');
    const config = own(v, 'config');
    const atoms = own(v, 'atoms');
    const bundles = own(v, 'bundles');
    const projections = own(v, 'projections');
    return (
      isObjectLike(reader) &&
      isObjectLike(manifest) &&
      isObjectLike(lexicalPack) &&
      isObjectLike(config) &&
      isText(own(config, 'namespace')) &&
      isMapLike(atoms) &&
      isMapLike(bundles) &&
      isMapLike(projections)
    );
  } catch {
    return false;
  }
};

const hasLoneSurrogate = (s: string): boolean => {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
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
};
const isText = (s: unknown): s is string =>
  typeof s === 'string' && !!s.trim() && !hasLoneSurrogate(s);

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
