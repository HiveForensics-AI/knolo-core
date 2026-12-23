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

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function isDenseArrayMatching(
  value: unknown,
  predicate: (item: unknown) => boolean
): value is unknown[] {
  try {
    if (!ARRAY_IS_ARRAY(value)) return false;
    for (let i = 0; i < value.length; i += 1) {
      if (!HAS_OWN.call(value, i) || !predicate(value[i])) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function validateReflexManifestV1(
  value: unknown
): asserts value is ReflexManifestV1 {
  if (
    !isRecord(value) ||
    ownProp(value, 'schema') !== REFLEX_SCHEMA_VERSIONS.manifest
  ) {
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
  const behaviorRoot = ownProp(value, 'behaviorRoot');
  if (typeof behaviorRoot !== 'string' || !DIGEST_PATTERN.test(behaviorRoot)) {
    throw new Error('Invalid Reflex behavior root.');
  }
  for (const key of required.slice(1)) {
    const ids = ownProp(value, key);
    if (
      !isDenseArrayMatching(
        ids,
        (id) => typeof id === 'string' && DIGEST_PATTERN.test(id)
      )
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
  if (
    !isRecord(value) ||
    ownProp(value, 'schema') !== REFLEX_SCHEMA_VERSIONS.atom
  ) {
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
  const atomType = ownProp(value, 'type');
  if (
    typeof atomType !== 'string' ||
    ![
      'intent',
      'fact',
      'rule',
      'procedure',
      'constraint',
      'schema',
      'exemplar',
      'counterexample',
    ].includes(atomType)
  ) {
    throw new Error('Invalid Reflex atom type.');
  }
  const atomKey = ownProp(value, 'key');
  if (typeof atomKey !== 'string' || !atomKey.trim()) {
    throw new Error('Invalid Reflex atom key.');
  }
  const scope = ownProp(value, 'scope');
  const namespace = isRecord(scope) ? ownProp(scope, 'namespace') : undefined;
  if (!isRecord(scope) || typeof namespace !== 'string' || !namespace.trim()) {
    throw new Error('Invalid Reflex atom scope.');
  }
  assertKnownFields(
    scope,
    new Set(['namespace', 'productVersion', 'locale', 'requiredInputs']),
    'atom scope'
  );
  for (const key of ['productVersion', 'locale']) {
    const field = ownProp(scope, key);
    if (field !== undefined && (typeof field !== 'string' || !field.trim()))
      throw new Error(`Invalid Reflex atom scope ${key}.`);
  }
  const requiredInputs = ownProp(scope, 'requiredInputs');
  if (requiredInputs !== undefined) {
    if (
      !isDenseArrayMatching(
        requiredInputs,
        (input) => typeof input === 'string' && Boolean(input.trim())
      )
    )
      throw new Error('Invalid Reflex atom requiredInputs.');
    if (new Set(requiredInputs).size !== requiredInputs.length)
      throw new Error('Duplicate Reflex atom requiredInputs.');
  }
  assertRelationArray(ownProp(value, 'requires'), 'atom requires');
  assertRelationArray(ownProp(value, 'conflicts'), 'atom conflicts');
  assertDigestArray(ownProp(value, 'sourceIds'), 'atom sourceIds');
  if (!isRecord(ownProp(value, 'body')))
    throw new Error('Invalid Reflex atom body.');
}

export function validateReflexBundleV1(
  value: unknown
): asserts value is ReflexBundleV1 {
  if (
    !isRecord(value) ||
    ownProp(value, 'schema') !== REFLEX_SCHEMA_VERSIONS.bundle
  ) {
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
    const field = ownProp(value, key);
    if (typeof field !== 'string' || !field.trim()) {
      throw new Error(`Invalid Reflex bundle ${key}.`);
    }
  }
  const renderer = ownProp(value, 'renderer');
  if (renderer !== REFLEX_RENDERER_V1)
    throw new Error(`Unsupported Reflex renderer: ${String(renderer)}.`);
  const ownRequired = ownProp(value, 'requiredAtomIds');
  const ownLegacy = ownProp(value, 'atomIds');
  const requiredAtomIds = ownRequired ?? ownLegacy;
  if (requiredAtomIds === undefined)
    throw new Error('Reflex bundle requiredAtomIds are required.');
  assertDigestArray(requiredAtomIds, 'bundle requiredAtomIds');
  if (ownRequired !== undefined && ownLegacy !== undefined) {
    assertDigestArray(ownRequired, 'bundle requiredAtomIds');
    assertDigestArray(ownLegacy, 'bundle atomIds');
    if (!sameStringArray(ownRequired, ownLegacy))
      throw new Error('Reflex bundle required atom aliases disagree.');
  }
  const triggerAtomIds = ownProp(value, 'triggerAtomIds');
  if (triggerAtomIds !== undefined)
    assertDigestArray(triggerAtomIds, 'bundle triggerAtomIds');
  const triggerMode = ownProp(value, 'triggerMode');
  if (
    triggerMode !== undefined &&
    triggerMode !== 'any' &&
    triggerMode !== 'all'
  )
    throw new Error('Invalid Reflex bundle triggerMode.');
  if (ownLegacy !== undefined && ownRequired === undefined)
    assertDigestArray(ownLegacy, 'bundle atomIds');
  const optionalAtomIds = ownProp(value, 'optionalAtomIds');
  if (optionalAtomIds !== undefined)
    assertDigestArray(optionalAtomIds, 'bundle optionalAtomIds');
  if (optionalAtomIds?.some((id) => requiredAtomIds.includes(id)))
    throw new Error('Reflex bundle optional atoms overlap required atoms.');
  const outputSchema = ownProp(value, 'outputSchema');
  if (!isRecord(outputSchema))
    throw new Error('Invalid Reflex bundle output schema.');
  validateReflexOutputSchemaV1(outputSchema);
}

/** Validate the deliberately small, fail-closed output-schema subset. */
export function validateReflexOutputSchemaV1(
  schema: Record<string, unknown>
): void {
  if (!isRecord(schema)) {
    throw new Error('Invalid Reflex output schema.');
  }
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
  const schemaType = ownProp(schema, 'type');
  if (schemaType !== undefined) {
    const types = new Set([
      'object',
      'array',
      'string',
      'number',
      'integer',
      'boolean',
      'null',
    ]);
    if (typeof schemaType !== 'string' || !types.has(schemaType))
      throw new Error('Invalid Reflex output schema type.');
  }
  const required = ownProp(schema, 'required');
  if (required !== undefined) {
    if (!isDenseArrayMatching(required, (field) => typeof field === 'string'))
      throw new Error('Invalid Reflex output schema required fields.');
  }
  const properties = ownProp(schema, 'properties');
  if (properties !== undefined) {
    if (!isRecord(properties))
      throw new Error('Invalid Reflex output schema properties.');
    for (const child of Object.values(properties)) {
      if (!isRecord(child))
        throw new Error('Invalid Reflex output property schema.');
      validateReflexOutputSchemaV1(child);
    }
  }
  const additionalProperties = ownProp(schema, 'additionalProperties');
  if (
    additionalProperties !== undefined &&
    typeof additionalProperties !== 'boolean'
  )
    throw new Error('Invalid Reflex output additionalProperties flag.');
  const items = ownProp(schema, 'items');
  if (items !== undefined) {
    if (!isRecord(items))
      throw new Error('Invalid Reflex output array item schema.');
    validateReflexOutputSchemaV1(items);
  }
  const enumValues = ownProp(schema, 'enum');
  if (enumValues !== undefined && !isDenseArrayMatching(enumValues, () => true))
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
    !isDenseArrayMatching(
      value,
      (id) => typeof id === 'string' && DIGEST_PATTERN.test(id)
    )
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
    !isDenseArrayMatching(
      value,
      (id) =>
        typeof id === 'string' &&
        (DIGEST_PATTERN.test(id) || LOGICAL_KEY_PATTERN.test(id))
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
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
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
