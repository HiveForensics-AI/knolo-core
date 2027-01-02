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
      !safeIsArray(ids) ||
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
      !safeIsArray(value.scope.requiredInputs) ||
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

function safeOwnKeys(value: object, message: string): string[] {
  try {
    return Object.keys(value);
  } catch {
    throw new Error(message);
  }
}

function safeReadOwn(
  value: object,
  key: PropertyKey,
  message: string
): { present: boolean; value: unknown } {
  try {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      return { present: false, value: undefined };
    }
    return {
      present: true,
      value: (value as Record<PropertyKey, unknown>)[key],
    };
  } catch {
    throw new Error(message);
  }
}

function safeArrayLength(value: unknown[], message: string): number {
  let len: unknown;
  try {
    len = value.length;
  } catch {
    throw new Error(message);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error(message);
  }
  return len;
}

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
  const invalidMsg = `Invalid Reflex output ${label}.`;
  if (safeIsArray(value)) {
    if (ancestors.has(value)) {
      throw new Error(`Reflex output ${label} cannot be circular.`);
    }
    ancestors.add(value);
    try {
      const len = safeArrayLength(value, invalidMsg);
      for (let i = 0; i < len; i += 1) {
        const elem = safeReadOwn(value, i, invalidMsg);
        if (!elem.present) {
          throw new Error(invalidMsg);
        }
        assertFiniteJsonValue(elem.value, label, ancestors, depth + 1);
      }
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  if (isPlainJsonObject(value)) {
    if (ancestors.has(value)) {
      throw new Error(`Reflex output ${label} cannot be circular.`);
    }
    ancestors.add(value);
    try {
      const keys = safeOwnKeys(value, invalidMsg);
      for (const key of keys) {
        const entry = safeReadOwn(value, key, invalidMsg);
        if (!entry.present) {
          throw new Error(invalidMsg);
        }
        assertFiniteJsonValue(entry.value, label, ancestors, depth + 1);
      }
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  throw new Error(invalidMsg);
}

function validateOutputSchemaNode(
  schema: unknown,
  ancestors: Set<object>,
  depth: number
): void {
  if (!isPlainJsonObject(schema)) {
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
    const keys = safeOwnKeys(schema, 'Invalid Reflex output schema.');
    for (const key of keys) {
      if (!OUTPUT_SCHEMA_ALLOWED_KEYS.has(key))
        throw new Error(`Unsupported Reflex output schema keyword: ${key}.`);
    }
    const typeEntry = safeReadOwn(
      schema,
      'type',
      'Invalid Reflex output schema.'
    );
    const schemaType = typeEntry.present ? typeEntry.value : undefined;
    if (schemaType !== undefined) {
      if (
        typeof schemaType !== 'string' ||
        !OUTPUT_SCHEMA_TYPES.has(schemaType)
      )
        throw new Error('Invalid Reflex output schema type.');
    }
    const requiredEntry = safeReadOwn(
      schema,
      'required',
      'Invalid Reflex output schema required fields.'
    );
    const required = requiredEntry.present ? requiredEntry.value : undefined;
    if (required !== undefined) {
      if (!safeIsArray(required))
        throw new Error('Invalid Reflex output schema required fields.');
      const reqLen = safeArrayLength(
        required,
        'Invalid Reflex output schema required fields.'
      );
      const seenRequired = new Set<string>();
      for (let i = 0; i < reqLen; i += 1) {
        const fieldEntry = safeReadOwn(
          required,
          i,
          'Invalid Reflex output schema required fields.'
        );
        if (!fieldEntry.present || typeof fieldEntry.value !== 'string') {
          throw new Error('Invalid Reflex output schema required fields.');
        }
        if (seenRequired.has(fieldEntry.value)) {
          throw new Error('Duplicate Reflex output schema required field.');
        }
        seenRequired.add(fieldEntry.value);
      }
    }
    const propertiesEntry = safeReadOwn(
      schema,
      'properties',
      'Invalid Reflex output schema properties.'
    );
    const properties = propertiesEntry.present
      ? propertiesEntry.value
      : undefined;
    if (properties !== undefined) {
      if (!isPlainJsonObject(properties))
        throw new Error('Invalid Reflex output schema properties.');
      const propKeys = safeOwnKeys(
        properties,
        'Invalid Reflex output schema properties.'
      );
      for (const propKey of propKeys) {
        const childEntry = safeReadOwn(
          properties,
          propKey,
          'Invalid Reflex output schema properties.'
        );
        if (!childEntry.present || !isPlainJsonObject(childEntry.value))
          throw new Error('Invalid Reflex output property schema.');
        validateOutputSchemaNode(childEntry.value, ancestors, depth + 1);
      }
    }
    const additionalEntry = safeReadOwn(
      schema,
      'additionalProperties',
      'Invalid Reflex output additionalProperties flag.'
    );
    const additionalProperties = additionalEntry.present
      ? additionalEntry.value
      : undefined;
    if (
      additionalProperties !== undefined &&
      typeof additionalProperties !== 'boolean'
    )
      throw new Error('Invalid Reflex output additionalProperties flag.');
    const itemsEntry = safeReadOwn(
      schema,
      'items',
      'Invalid Reflex output array item schema.'
    );
    const items = itemsEntry.present ? itemsEntry.value : undefined;
    if (items !== undefined) {
      if (!isPlainJsonObject(items))
        throw new Error('Invalid Reflex output array item schema.');
      validateOutputSchemaNode(items, ancestors, depth + 1);
    }
    const enumEntry = safeReadOwn(
      schema,
      'enum',
      'Invalid Reflex output enum.'
    );
    const enumValues = enumEntry.present ? enumEntry.value : undefined;
    if (enumValues !== undefined) {
      if (!safeIsArray(enumValues))
        throw new Error('Invalid Reflex output enum.');
      const enumLen = safeArrayLength(
        enumValues,
        'Invalid Reflex output enum.'
      );
      if (enumLen === 0) throw new Error('Invalid Reflex output enum.');
      for (let i = 0; i < enumLen; i += 1) {
        const itemEntry = safeReadOwn(
          enumValues,
          i,
          'Invalid Reflex output enum.'
        );
        if (!itemEntry.present) {
          throw new Error('Invalid Reflex output enum.');
        }
        assertFiniteJsonValue(itemEntry.value, 'enum', new Set(), depth + 1);
      }
    }
    const constEntry = safeReadOwn(
      schema,
      'const',
      'Invalid Reflex output const.'
    );
    if (constEntry.present) {
      assertFiniteJsonValue(constEntry.value, 'const', new Set(), depth + 1);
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
    !safeIsArray(value) ||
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
    !safeIsArray(value) ||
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

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

const EXOTIC_BRAND_PROBE: object = {};
const EXOTIC_BRAND_NOOP = (): void => {};
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_BRAND_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_BRAND_PROBE]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_BRAND_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasExoticBuiltInBrand(value: object): boolean {
  if (ArrayBuffer.isView(value) || value instanceof Error) return true;
  try {
    if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
      return true;
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    const derived = Reflect.apply(Promise.prototype.then, value, [
      EXOTIC_BRAND_NOOP,
      EXOTIC_BRAND_NOOP,
    ]) as Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(EXOTIC_BRAND_NOOP);
    }
    return true;
  } catch {
    // Not a Promise.
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      Reflect.apply(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot.
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      Reflect.apply(getter, value, []);
      return true;
    } catch {
      // Not this built-in slot.
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (Reflect.apply(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      // Not a TypedArray.
    }
  }
  return false;
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBuiltInBrand(value);
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return true;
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
