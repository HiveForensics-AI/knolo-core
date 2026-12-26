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
    if (
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== 'string' || !DIGEST_PATTERN.test(id))
    ) {
      throw new Error(`Invalid Reflex manifest IDs: ${key}.`);
    }
    if (new Set(ids).size !== ids.length) {
      throw new Error(`Duplicate Reflex manifest ID: ${key}.`);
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

const MAX_OUTPUT_SCHEMA_DEPTH = 64;
const OUTPUT_SCHEMA_ALLOWED_KEYS = new Set([
  'type',
  'required',
  'properties',
  'additionalProperties',
  'items',
  'enum',
  'const',
]);
const OUTPUT_SCHEMA_TYPES = new Set([
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
]);

function assertFiniteJsonValue(
  value: unknown,
  label: string,
  ancestors: Set<object>,
  depth: number
): void {
  if (depth > MAX_OUTPUT_SCHEMA_DEPTH) {
    throw new Error(`Reflex output ${label} exceeds maximum nesting depth.`);
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid Reflex output ${label}.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    if (ancestors.has(value)) {
      throw new Error(`Reflex output ${label} cannot be circular.`);
    }
    ancestors.add(value);
    try {
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new Error(`Invalid Reflex output ${label}.`);
        }
        assertFiniteJsonValue(value[i], label, ancestors, depth + 1);
      }
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  if (isRecord(value)) {
    if (ancestors.has(value)) {
      throw new Error(`Reflex output ${label} cannot be circular.`);
    }
    ancestors.add(value);
    try {
      for (const key of Object.keys(value)) {
        assertFiniteJsonValue(value[key], label, ancestors, depth + 1);
      }
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  throw new Error(`Invalid Reflex output ${label}.`);
}

function validateOutputSchemaNode(
  schema: unknown,
  ancestors: Set<object>,
  depth: number
): void {
  if (!isRecord(schema)) {
    throw new Error('Invalid Reflex output schema.');
  }
  if (ancestors.has(schema)) {
    throw new Error('Reflex output schema cannot be circular.');
  }
  if (depth > MAX_OUTPUT_SCHEMA_DEPTH) {
    throw new Error('Reflex output schema exceeds maximum nesting depth.');
  }
  ancestors.add(schema);
  try {
    for (const key of Object.keys(schema)) {
      if (!OUTPUT_SCHEMA_ALLOWED_KEYS.has(key))
        throw new Error(`Unsupported Reflex output schema keyword: ${key}.`);
    }
    const schemaType = Object.prototype.hasOwnProperty.call(schema, 'type')
      ? schema.type
      : undefined;
    if (schemaType !== undefined) {
      if (
        typeof schemaType !== 'string' ||
        !OUTPUT_SCHEMA_TYPES.has(schemaType)
      )
        throw new Error('Invalid Reflex output schema type.');
    }
    const required = Object.prototype.hasOwnProperty.call(schema, 'required')
      ? schema.required
      : undefined;
    if (required !== undefined) {
      if (!Array.isArray(required))
        throw new Error('Invalid Reflex output schema required fields.');
      const seenRequired = new Set<string>();
      for (let i = 0; i < required.length; i += 1) {
        if (
          !Object.prototype.hasOwnProperty.call(required, i) ||
          typeof required[i] !== 'string'
        ) {
          throw new Error('Invalid Reflex output schema required fields.');
        }
        if (seenRequired.has(required[i])) {
          throw new Error('Duplicate Reflex output schema required field.');
        }
        seenRequired.add(required[i]);
      }
    }
    const properties = Object.prototype.hasOwnProperty.call(
      schema,
      'properties'
    )
      ? schema.properties
      : undefined;
    if (properties !== undefined) {
      if (!isRecord(properties))
        throw new Error('Invalid Reflex output schema properties.');
      for (const child of Object.values(properties)) {
        if (!isRecord(child))
          throw new Error('Invalid Reflex output property schema.');
        validateOutputSchemaNode(child, ancestors, depth + 1);
      }
    }
    const additionalProperties = Object.prototype.hasOwnProperty.call(
      schema,
      'additionalProperties'
    )
      ? schema.additionalProperties
      : undefined;
    if (
      additionalProperties !== undefined &&
      typeof additionalProperties !== 'boolean'
    )
      throw new Error('Invalid Reflex output additionalProperties flag.');
    const items = Object.prototype.hasOwnProperty.call(schema, 'items')
      ? schema.items
      : undefined;
    if (items !== undefined) {
      if (!isRecord(items))
        throw new Error('Invalid Reflex output array item schema.');
      validateOutputSchemaNode(items, ancestors, depth + 1);
    }
    const enumValues = Object.prototype.hasOwnProperty.call(schema, 'enum')
      ? schema.enum
      : undefined;
    if (enumValues !== undefined) {
      if (!Array.isArray(enumValues) || enumValues.length === 0)
        throw new Error('Invalid Reflex output enum.');
      for (let i = 0; i < enumValues.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(enumValues, i)) {
          throw new Error('Invalid Reflex output enum.');
        }
        assertFiniteJsonValue(enumValues[i], 'enum', new Set(), depth + 1);
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(schema, 'const') &&
      schema.const !== undefined
    ) {
      assertFiniteJsonValue(schema.const, 'const', new Set(), depth + 1);
    }
  } finally {
    ancestors.delete(schema);
  }
}

/** Validate the deliberately small, fail-closed output-schema subset. */
export function validateReflexOutputSchemaV1(
  schema: Record<string, unknown>
): void {
  validateOutputSchemaNode(schema, new Set(), 0);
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
  if (
    !Array.isArray(value) ||
    value.some(
      (id) =>
        typeof id !== 'string' ||
        (!DIGEST_PATTERN.test(id) && !LOGICAL_KEY_PATTERN.test(id))
    )
  ) {
    throw new Error(`Invalid Reflex ${label}.`);
  }
  if (new Set(value).size !== value.length)
    throw new Error(`Duplicate Reflex ${label}.`);
}

function sameStringArray(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

const LOGICAL_KEY_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9][A-Za-z0-9_-]*)+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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
