export const REFLEX_SCHEMA_VERSIONS = {
  manifest: 'knolo.reflex.manifest/v1',
  atom: 'knolo.reflex.atom/v1',
  bundle: 'knolo.reflex.bundle/v1',
} as const;

export const REFLEX_RENDERER_V1 = 'reflex-renderer-v1' as const;

export type ReflexManifestV1 = {
  schema: typeof REFLEX_SCHEMA_VERSIONS.manifest;
  behaviorRoot: string;
  atomIds: string[];
  bundleIds: string[];
  projectionIds: string[];
  sourceIds: string[];
  profileIds: string[];
  evaluationIds: string[];
};

export type ReflexAtomType =
  | 'intent'
  | 'fact'
  | 'rule'
  | 'procedure'
  | 'constraint'
  | 'schema'
  | 'exemplar'
  | 'counterexample';

export type ReflexAtomV1 = {
  schema: typeof REFLEX_SCHEMA_VERSIONS.atom;
  type: ReflexAtomType;
  key: string;
  scope: {
    namespace: string;
    productVersion?: string;
    locale?: string;
    requiredInputs?: string[];
  };
  /**
   * Logical atom keys are preferred. Digest references remain accepted for
   * reading early 0.1 images, but are not needed for new content-addressed
   * relation graphs.
   */
  requires: string[];
  conflicts: string[];
  sourceIds: string[];
  body: Record<string, unknown>;
};

export type ReflexBundleV1 = {
  schema: typeof REFLEX_SCHEMA_VERSIONS.bundle;
  key: string;
  namespace: string;
  /** Atoms that must be delivered when this bundle is selected. */
  requiredAtomIds?: string[];
  /** Atoms used only to activate the bundle from lexical retrieval. */
  triggerAtomIds?: string[];
  /** Deprecated 0.1 spelling for requiredAtomIds. */
  atomIds?: string[];
  /** Whether every trigger or any trigger activates the bundle. */
  triggerMode?: 'any' | 'all';
  optionalAtomIds?: string[];
  outputSchema: Record<string, unknown>;
  renderer: typeof REFLEX_RENDERER_V1;
};

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;

export function validateReflexManifestV1(
  value: unknown
): asserts value is ReflexManifestV1 {
  if (!isRecord(value) || value.schema !== REFLEX_SCHEMA_VERSIONS.manifest) {
    throw new Error('Invalid Reflex manifest schema.');
  }
  const required = [
    'behaviorRoot',
    'atomIds',
    'bundleIds',
    'projectionIds',
    'sourceIds',
    'profileIds',
    'evaluationIds',
  ];
  const allowed = new Set(['schema', ...required]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key))
      throw new Error(`Unknown Reflex manifest field: ${key}`);
  }
  if (
    typeof value.behaviorRoot !== 'string' ||
    !DIGEST_PATTERN.test(value.behaviorRoot)
  ) {
    throw new Error('Invalid Reflex behavior root.');
  }
  for (const key of required.slice(1)) {
    const ids = value[key];
    if (!Array.isArray(ids)) {
      throw new Error(`Invalid Reflex manifest IDs: ${key}.`);
    }
    const seen = new Set<string>();
    for (let i = 0; i < ids.length; i += 1) {
      if (
        !Object.prototype.hasOwnProperty.call(ids, i) ||
        typeof ids[i] !== 'string' ||
        !DIGEST_PATTERN.test(ids[i])
      ) {
        throw new Error(`Invalid Reflex manifest IDs: ${key}.`);
      }
      if (seen.has(ids[i])) {
        throw new Error(`Duplicate Reflex manifest ID: ${key}.`);
      }
      seen.add(ids[i]);
    }
  }
}

export function validateReflexAtomV1(
  value: unknown
): asserts value is ReflexAtomV1 {
  if (!isRecord(value) || value.schema !== REFLEX_SCHEMA_VERSIONS.atom) {
    throw new Error('Invalid Reflex atom schema.');
  }
  assertKnownFields(
    value,
    new Set([
      'schema',
      'type',
      'key',
      'scope',
      'requires',
      'conflicts',
      'sourceIds',
      'body',
    ]),
    'atom'
  );
  if (
    typeof value.type !== 'string' ||
    ![
      'intent',
      'fact',
      'rule',
      'procedure',
      'constraint',
      'schema',
      'exemplar',
      'counterexample',
    ].includes(value.type)
  ) {
    throw new Error('Invalid Reflex atom type.');
  }
  if (typeof value.key !== 'string' || !value.key.trim()) {
    throw new Error('Invalid Reflex atom key.');
  }
  if (
    !isRecord(value.scope) ||
    typeof value.scope.namespace !== 'string' ||
    !value.scope.namespace.trim()
  ) {
    throw new Error('Invalid Reflex atom scope.');
  }
  assertKnownFields(
    value.scope,
    new Set(['namespace', 'productVersion', 'locale', 'requiredInputs']),
    'atom scope'
  );
  for (const key of ['productVersion', 'locale']) {
    if (
      value.scope[key] !== undefined &&
      (typeof value.scope[key] !== 'string' || !value.scope[key].trim())
    )
      throw new Error(`Invalid Reflex atom scope ${key}.`);
  }
  if (value.scope.requiredInputs !== undefined) {
    if (
      !Array.isArray(value.scope.requiredInputs) ||
      value.scope.requiredInputs.some(
        (input) => typeof input !== 'string' || !input.trim()
      )
    )
      throw new Error('Invalid Reflex atom requiredInputs.');
    if (
      new Set(value.scope.requiredInputs).size !==
      value.scope.requiredInputs.length
    )
      throw new Error('Duplicate Reflex atom requiredInputs.');
  }
  assertRelationArray(value.requires, 'atom requires');
  assertRelationArray(value.conflicts, 'atom conflicts');
  assertDigestArray(value.sourceIds, 'atom sourceIds');
  if (!isRecord(value.body)) throw new Error('Invalid Reflex atom body.');
}

export function validateReflexBundleV1(
  value: unknown
): asserts value is ReflexBundleV1 {
  if (!isRecord(value) || value.schema !== REFLEX_SCHEMA_VERSIONS.bundle) {
    throw new Error('Invalid Reflex bundle schema.');
  }
  assertKnownFields(
    value,
    new Set([
      'schema',
      'key',
      'namespace',
      'requiredAtomIds',
      'triggerAtomIds',
      'atomIds',
      'triggerMode',
      'optionalAtomIds',
      'outputSchema',
      'renderer',
    ]),
    'bundle'
  );
  for (const key of ['key', 'namespace', 'renderer']) {
    if (typeof value[key] !== 'string' || !value[key].trim()) {
      throw new Error(`Invalid Reflex bundle ${key}.`);
    }
  }
  if (value.renderer !== REFLEX_RENDERER_V1)
    throw new Error(`Unsupported Reflex renderer: ${String(value.renderer)}.`);
  const requiredAtomIds = value.requiredAtomIds ?? value.atomIds;
  if (requiredAtomIds === undefined)
    throw new Error('Reflex bundle requiredAtomIds are required.');
  assertDigestArray(requiredAtomIds, 'bundle requiredAtomIds');
  if (value.requiredAtomIds !== undefined && value.atomIds !== undefined) {
    const canonicalRequiredAtomIds = value.requiredAtomIds;
    const legacyAtomIds = value.atomIds;
    assertDigestArray(canonicalRequiredAtomIds, 'bundle requiredAtomIds');
    assertDigestArray(legacyAtomIds, 'bundle atomIds');
    if (!sameStringArray(canonicalRequiredAtomIds, legacyAtomIds))
      throw new Error('Reflex bundle required atom aliases disagree.');
  }
  if (value.triggerAtomIds !== undefined)
    assertDigestArray(value.triggerAtomIds, 'bundle triggerAtomIds');
  if (
    value.triggerMode !== undefined &&
    value.triggerMode !== 'any' &&
    value.triggerMode !== 'all'
  )
    throw new Error('Invalid Reflex bundle triggerMode.');
  if (value.atomIds !== undefined && value.requiredAtomIds === undefined)
    assertDigestArray(value.atomIds, 'bundle atomIds');
  if (value.optionalAtomIds !== undefined)
    assertDigestArray(value.optionalAtomIds, 'bundle optionalAtomIds');
  if (value.optionalAtomIds?.some((id) => requiredAtomIds.includes(id)))
    throw new Error('Reflex bundle optional atoms overlap required atoms.');
  if (!isRecord(value.outputSchema))
    throw new Error('Invalid Reflex bundle output schema.');
  validateReflexOutputSchemaV1(value.outputSchema);
}

/** Validate the deliberately small, fail-closed output-schema subset. */
export function validateReflexOutputSchemaV1(
  schema: Record<string, unknown>
): void {
  const allowed = new Set([
    'type',
    'required',
    'properties',
    'additionalProperties',
    'items',
    'enum',
    'const',
  ]);
  for (const key of Object.keys(schema)) {
    if (!allowed.has(key))
      throw new Error(`Unsupported Reflex output schema keyword: ${key}.`);
  }
  if (schema.type !== undefined) {
    const types = new Set([
      'object',
      'array',
      'string',
      'number',
      'integer',
      'boolean',
      'null',
    ]);
    if (typeof schema.type !== 'string' || !types.has(schema.type))
      throw new Error('Invalid Reflex output schema type.');
  }
  if (schema.required !== undefined) {
    if (
      !Array.isArray(schema.required) ||
      schema.required.some((field) => typeof field !== 'string')
    )
      throw new Error('Invalid Reflex output schema required fields.');
  }
  if (schema.properties !== undefined) {
    if (!isRecord(schema.properties))
      throw new Error('Invalid Reflex output schema properties.');
    for (const child of Object.values(schema.properties)) {
      if (!isRecord(child))
        throw new Error('Invalid Reflex output property schema.');
      validateReflexOutputSchemaV1(child);
    }
  }
  if (
    schema.additionalProperties !== undefined &&
    typeof schema.additionalProperties !== 'boolean'
  )
    throw new Error('Invalid Reflex output additionalProperties flag.');
  if (schema.items !== undefined) {
    if (!isRecord(schema.items))
      throw new Error('Invalid Reflex output array item schema.');
    validateReflexOutputSchemaV1(schema.items);
  }
  if (schema.enum !== undefined && !Array.isArray(schema.enum))
    throw new Error('Invalid Reflex output enum.');
}

function assertKnownFields(
  value: Record<string, unknown>,
  allowed: Set<string>,
  label: string
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key))
      throw new Error(`Unknown Reflex ${label} field: ${key}`);
  }
}

function assertDigestArray(
  value: unknown,
  label: string
): asserts value is string[] {
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== 'string' || !DIGEST_PATTERN.test(id))
  ) {
    throw new Error(`Invalid Reflex ${label}.`);
  }
  if (new Set(value).size !== value.length)
    throw new Error(`Duplicate Reflex ${label}.`);
}

function assertRelationArray(
  value: unknown,
  label: string
): asserts value is string[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid Reflex ${label}.`);
  }
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new Error(`Invalid Reflex ${label}.`);
    }
    const id = value[i];
    if (
      typeof id !== 'string' ||
      (!DIGEST_PATTERN.test(id) && !LOGICAL_KEY_PATTERN.test(id))
    ) {
      throw new Error(`Invalid Reflex ${label}.`);
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate Reflex ${label}.`);
    }
    seen.add(id);
  }
}

function sameStringArray(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

const LOGICAL_KEY_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9][A-Za-z0-9_-]*)+$/;

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag))
    return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try {
      DATA_VIEW_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export { buildReflexImageV1, computeReflexBehaviorRootV1 } from './compiler.js';
export type {
  ReflexBuildInput,
  ReflexBundleBuildInput,
  ReflexBuildResult,
  ReflexSourceInput,
} from './compiler.js';
export {
  computeReflexExtractionRootV1,
  computeReflexTeacherRecordRootV1,
  distillReflexBehaviorV1,
  distillReflexFrozenExtractionsV1,
  validateReflexExtractionRecordV1,
  validateReflexTeacherRecordV1,
} from './distill.js';
export type {
  ReflexBehaviorExtractionV1,
  ReflexBehaviorExtractorV1,
  ReflexDistillationConfigV1,
  ReflexFrozenDistillationConfigV1,
  ReflexDistillationRejectV1,
  ReflexDistillationResultV1,
  ReflexExtractionRecordV1,
  ReflexTeacherProvenanceV1,
  ReflexTeacherRecordV1,
} from './distill.js';
export {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from './optimizer.js';
export type {
  ReflexMRSAtomV1,
  ReflexMRSEnumerationV1,
  ReflexMRSInteractionV1,
  ReflexMRSProblemV1,
  ReflexMRSResultV1,
  ReflexMRSSubsetV1,
} from './optimizer.js';
export {
  buildReflexMRSFrontierV1,
  computeReflexMRSFrontierEntryDigestV1,
  computeReflexMRSProblemDigestV1,
  lookupReflexMRSFrontierV1,
  validateReflexMRSFrontierV1,
} from './frontier.js';
export type {
  ReflexMRSFrontierEntryV1,
  ReflexMRSFrontierLookupOptionsV1,
  ReflexMRSFrontierV1,
} from './frontier.js';
export { calibrateReflexCapabilityV1 } from './calibration.js';
export type {
  ReflexAblationObservationV1,
  ReflexCalibrationConfigV1,
  ReflexCalibrationFeatureV1,
  ReflexCalibrationResultV1,
} from './calibration.js';
export {
  assignReflexBenchmarkSplitsV1,
  classifyReflexBenchmarkDatasetV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkDatasetV1,
  validateReflexBenchmarkSplitPlanV1,
} from './benchmark.js';
export type {
  ReflexBenchmarkDatasetClassV1,
  ReflexBenchmarkDatasetEnvelopeV1,
  ReflexBenchmarkDatasetKindV1,
  ReflexBenchmarkDatasetSourceV1,
  ReflexBenchmarkTaskTypeV1,
  ReflexBenchmarkDatasetValidationOptionsV1,
  ReflexBenchmarkSplitPlanV1,
  ReflexBenchmarkSplitV1,
  ReflexBenchmarkTaskV1,
} from './benchmark.js';
export {
  openReflexSessionV1,
  computeReflexSelectionPolicyDigestV1,
  selectReflexContextV1,
  validateReflexOutputV1,
  verifyReflexSelectionReceiptV1,
} from './runtime.js';
export type {
  ReflexOutputValidation,
  ReflexOutputSchemaV1,
  ReflexRuntimeConfig,
  ReflexRuntimeMRSConfigV1,
  ReflexSelectionDisposition,
  ReflexSelectionReceiptV1,
  ReflexSelectionResult,
  ReflexSessionV1,
} from './runtime.js';
export {
  clopperPearsonUpper,
  evaluateReflexPolicyV1,
  REFLEX_PROFILE_SCALE_V1,
} from './evaluation.js';
export type {
  ReflexEvaluationConfig,
  ReflexEvaluationReportV1,
  ReflexEvaluationTaskV1,
  ReflexTaskExpectationV1,
  ReflexModelAdapterV1,
  ReflexModelProfileV1,
} from './evaluation.js';
export { createOllamaReflexAdapterV1 } from './adapters/ollama.js';
export type { OllamaReflexAdapterOptions } from './adapters/ollama.js';
export { compareReflexVariantsV1 } from './baseline.js';
export type {
  ReflexComparisonReportV1,
  ReflexEvaluationVariantV1,
  ReflexVariantReportV1,
} from './baseline.js';
export { verifyReflexImageV1 } from './verify.js';
export { validateReflexLogicalGraphV1 } from './graph.js';
export type {
  ReflexVerificationLimits,
  ReflexVerificationResult,
} from './verify.js';
