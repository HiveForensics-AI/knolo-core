import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  REFLEX_RENDERER_V1,
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  validateReflexAtomV1,
} from './index.js';
import { type ReflexBundleBuildInput } from './compiler.js';

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const MAX_CLONE_DEPTH = 64;
const DATASET_SPLITS = new Set(['train', 'calibration', 'development', 'test']);
const TEACHER_RECORD_KEYS = new Set([
  'schema',
  'id',
  'family',
  'query',
  'teacherOutput',
  'sourceIds',
  'accepted',
  'provenance',
  'recordRoot',
]);
const PROVENANCE_KEYS = new Set([
  'teacherModelId',
  'teacherRevision',
  'promptContractDigest',
  'extractorId',
  'extractorRevision',
  'extractionContractDigest',
  'judgeId',
  'judgeRevision',
  'datasetSplit',
]);
const EXTRACTION_RECORD_KEYS = new Set([
  'schema',
  'recordId',
  'family',
  'query',
  'teacherOutput',
  'sourceIds',
  'accepted',
  'clusterId',
  'provenance',
  'teacherRecordRoot',
  'extraction',
  'extractionRoot',
]);
const EXTRACTION_KEYS = new Set([
  'atoms',
  'triggerAtomKeys',
  'behaviorSignature',
]);
const DISTILL_CONFIG_KEYS = new Set([
  'namespace',
  'extractor',
  'outputSchema',
  'renderer',
  'maxClusterAtoms',
]);
const FROZEN_CONFIG_KEYS = new Set([
  'namespace',
  'outputSchema',
  'renderer',
  'maxClusterAtoms',
]);

export type ReflexTeacherRecordV1 = {
  schema: 'knolo.reflex.teacher-record/v1';
  id: string;
  family: string;
  query: string;
  teacherOutput: string;
  sourceIds?: string[];
  accepted?: boolean;
  provenance: ReflexTeacherProvenanceV1;
  recordRoot?: string;
};

export type ReflexTeacherProvenanceV1 = {
  teacherModelId: string;
  teacherRevision: string;
  promptContractDigest: string;
  extractorId: string;
  extractorRevision: string;
  extractionContractDigest: string;
  judgeId: string;
  judgeRevision: string;
  datasetSplit: 'train' | 'calibration' | 'development' | 'test';
};

export type ReflexBehaviorExtractionV1 = {
  atoms: ReflexAtomV1[];
  triggerAtomKeys?: string[];
  /** Explicit host-owned behavior signature used for deterministic clustering. */
  behaviorSignature?: string;
};

export type ReflexBehaviorExtractorV1 = (
  record: ReflexTeacherRecordV1
) => ReflexBehaviorExtractionV1 | Promise<ReflexBehaviorExtractionV1>;

export type ReflexDistillationConfigV1 = {
  namespace: string;
  extractor: ReflexBehaviorExtractorV1;
  outputSchema?: Record<string, unknown>;
  renderer?: typeof REFLEX_RENDERER_V1;
  maxClusterAtoms?: number;
};

export type ReflexFrozenDistillationConfigV1 = Omit<
  ReflexDistillationConfigV1,
  'extractor'
>;

export type ReflexDistillationRejectV1 = {
  id: string;
  reason: string;
};

export type ReflexDistillationResultV1 = {
  atoms: ReflexAtomV1[];
  bundles: ReflexBundleBuildInput[];
  extractionRecords: ReflexExtractionRecordV1[];
  acceptedRecordIds: string[];
  rejectedRecords: ReflexDistillationRejectV1[];
  duplicateAtomCount: number;
  distillationDigest: string;
};

export type ReflexExtractionRecordV1 = {
  schema: 'knolo.reflex.extraction-record/v1';
  recordId: string;
  family: string;
  query: string;
  teacherOutput: string;
  sourceIds: string[];
  accepted: boolean;
  clusterId: string;
  provenance: ReflexTeacherProvenanceV1;
  teacherRecordRoot: string;
  extraction: ReflexBehaviorExtractionV1;
  extractionRoot: string;
};

function own(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return own(record, key) ? record[key] : undefined;
}

const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (own(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return Object.prototype.toString.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

// Array.isArray throws on a revoked Proxy; report it as not an array.
function isArray(value: unknown): value is any[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasWeakBrand(value: object): boolean {
  const weak = globalThis as unknown as {
    WeakRef?: { prototype: { deref: () => unknown } };
    FinalizationRegistry?: {
      prototype: { unregister: (token: object) => boolean };
    };
  };
  try {
    weak.WeakRef!.prototype.deref.call(value);
    return true;
  } catch {
    // not a WeakRef
  }
  try {
    weak.FinalizationRegistry!.prototype.unregister.call(value, {});
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return false;
    if (own(value, Symbol.toStringTag) || hasErrorBrand(value)) return false;
    if (Object.prototype.toString.call(value) !== '[object Object]')
      return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (
      value instanceof Date ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof RegExp ||
      value instanceof ArrayBuffer ||
      ArrayBuffer.isView(value)
    ) {
      return false;
    }
    if (
      typeof SharedArrayBuffer === 'function' &&
      value instanceof SharedArrayBuffer
    ) {
      return false;
    }
    return !hasWeakBrand(value);
  } catch {
    // revoked proxies fail closed
    return false;
  }
}

function assertAllowedKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  label: string
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new Error(`Unknown ${label} field: ${key}.`);
    }
  }
}

function snapshotDenseArray(
  value: unknown,
  nonArrayError: string,
  sparseError = nonArrayError
): unknown[] {
  if (!isArray(value)) throw new Error(nonArrayError);
  const length = value.length;
  const out = new Array<unknown>(length);
  for (let index = 0; index < length; index += 1) {
    if (!own(value, index)) throw new Error(sparseError);
    out[index] = value[index];
  }
  if (value.length !== length) throw new Error(sparseError);
  return out;
}

function snapshotDigestArray(value: unknown, errorMessage: string): string[] {
  const items = snapshotDenseArray(value, errorMessage, errorMessage);
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string' || !DIGEST_PATTERN.test(item)) {
      throw new Error(errorMessage);
    }
    out.push(item);
  }
  return out;
}

function snapshotStringArray(value: unknown, errorMessage: string): string[] {
  const items = snapshotDenseArray(value, errorMessage, errorMessage);
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') throw new Error(errorMessage);
    out.push(item);
  }
  return out;
}

function clonePlainValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_CLONE_DEPTH) {
    throw new Error('Reflex distillation value nesting exceeds limit.');
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }
  if (isArray(value)) {
    const items = snapshotDenseArray(
      value,
      'Invalid Reflex distillation array.',
      'Reflex distillation array must not be sparse.'
    );
    return items.map((item) => clonePlainValue(item, depth + 1));
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: clonePlainValue(value[key], depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  throw new Error('Invalid Reflex distillation nested value.');
}

function snapshotAtom(raw: unknown): ReflexAtomV1 {
  if (!isPlainRecord(raw)) throw new Error('Invalid Reflex atom schema.');
  const rawScope = ownValue(raw, 'scope');
  if (!isPlainRecord(rawScope)) throw new Error('Invalid Reflex atom scope.');
  const scope: ReflexAtomV1['scope'] = {
    namespace: ownValue(rawScope, 'namespace') as string,
  };
  for (const key of Object.keys(rawScope)) {
    if (key === 'namespace') continue;
    if (key === 'requiredInputs') {
      const inputs = ownValue(rawScope, 'requiredInputs');
      if (inputs !== undefined) {
        scope.requiredInputs = snapshotStringArray(
          inputs,
          'Invalid Reflex atom requiredInputs.'
        );
      }
      continue;
    }
    Object.defineProperty(scope, key, {
      value: ownValue(rawScope, key),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const requires = snapshotStringArray(
    ownValue(raw, 'requires'),
    'Invalid Reflex atom requires.'
  );
  const conflicts = snapshotStringArray(
    ownValue(raw, 'conflicts'),
    'Invalid Reflex atom conflicts.'
  );
  const sourceIds = snapshotStringArray(
    ownValue(raw, 'sourceIds'),
    'Invalid Reflex atom sourceIds.'
  );
  const rawBody = ownValue(raw, 'body');
  if (!isPlainRecord(rawBody)) throw new Error('Invalid Reflex atom body.');
  const body = clonePlainValue(rawBody) as Record<string, unknown>;
  const snapped: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if (key === 'scope') snapped.scope = scope;
    else if (key === 'requires') snapped.requires = requires;
    else if (key === 'conflicts') snapped.conflicts = conflicts;
    else if (key === 'sourceIds') snapped.sourceIds = sourceIds;
    else if (key === 'body') snapped.body = body;
    else {
      Object.defineProperty(snapped, key, {
        value: ownValue(raw, key),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  validateReflexAtomV1(snapped);
  return snapped;
}

function snapshotProvenance(value: unknown): ReflexTeacherProvenanceV1 {
  if (!isPlainRecord(value)) {
    throw new Error('Teacher record provenance is required.');
  }
  assertAllowedKeys(value, PROVENANCE_KEYS, 'teacher provenance');
  const fields: Record<string, string> = {};
  for (const field of [
    'teacherModelId',
    'teacherRevision',
    'promptContractDigest',
    'extractorId',
    'extractorRevision',
    'extractionContractDigest',
    'judgeId',
    'judgeRevision',
  ]) {
    const raw = ownValue(value, field);
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error(`Teacher provenance ${field} is required.`);
    }
    fields[field] = raw;
  }
  const datasetSplit = ownValue(value, 'datasetSplit');
  if (typeof datasetSplit !== 'string' || !DATASET_SPLITS.has(datasetSplit)) {
    throw new Error('Teacher provenance datasetSplit is invalid.');
  }
  for (const field of ['promptContractDigest', 'extractionContractDigest']) {
    if (!DIGEST_PATTERN.test(fields[field])) {
      throw new Error(`Teacher provenance ${field} must be a digest.`);
    }
  }
  return {
    teacherModelId: fields.teacherModelId,
    teacherRevision: fields.teacherRevision,
    promptContractDigest: fields.promptContractDigest,
    extractorId: fields.extractorId,
    extractorRevision: fields.extractorRevision,
    extractionContractDigest: fields.extractionContractDigest,
    judgeId: fields.judgeId,
    judgeRevision: fields.judgeRevision,
    datasetSplit: datasetSplit as ReflexTeacherProvenanceV1['datasetSplit'],
  };
}

function computeTeacherRootFromSnapshot(
  record: Omit<ReflexTeacherRecordV1, 'recordRoot'>
): string {
  return digestDomain(
    'reflex-teacher-record',
    canonicalCbor({
      schema: record.schema,
      id: record.id,
      family: record.family,
      query: record.query,
      teacherOutput: record.teacherOutput,
      sourceIds: [...(record.sourceIds ?? [])].sort(compareBytes),
      accepted: record.accepted ?? true,
      provenance: record.provenance,
    } as never)
  );
}

function computeExtractionRootFromSnapshot(
  recordRoot: string,
  extraction: ReflexBehaviorExtractionV1
): string {
  return digestDomain(
    'reflex-extraction',
    canonicalCbor({
      version: 1,
      teacherRecordRoot: recordRoot,
      triggerAtomKeys: [...(extraction.triggerAtomKeys ?? [])].sort(
        compareBytes
      ),
      behaviorSignature: extraction.behaviorSignature ?? null,
      atomSignatures: extraction.atoms
        .map(normalizeAtomForRoot)
        .map(atomRootSignature)
        .sort(compareBytes),
    } as never)
  );
}

function snapshotTeacherRecord(
  record: unknown,
  verifyRecordRoot: boolean
): ReflexTeacherRecordV1 {
  if (!isPlainRecord(record)) {
    throw new Error('Invalid Reflex teacher record.');
  }
  assertAllowedKeys(record, TEACHER_RECORD_KEYS, 'teacher record');
  const schema = ownValue(record, 'schema');
  if (schema !== 'knolo.reflex.teacher-record/v1') {
    throw new Error('Invalid Reflex teacher record schema.');
  }
  const requiredFields: Record<string, string> = {};
  for (const field of ['id', 'family', 'query', 'teacherOutput']) {
    const raw = ownValue(record, field);
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error(`Teacher record ${field} is required.`);
    }
    requiredFields[field] = raw;
  }
  const accepted = ownValue(record, 'accepted');
  if (accepted !== undefined && typeof accepted !== 'boolean') {
    throw new Error('Teacher record accepted must be boolean.');
  }
  const rawSourceIds = ownValue(record, 'sourceIds');
  const sourceIds =
    rawSourceIds === undefined
      ? undefined
      : snapshotDigestArray(
          rawSourceIds,
          'Teacher record sourceIds are invalid.'
        );
  const provenance = snapshotProvenance(ownValue(record, 'provenance'));
  const rawRecordRoot = ownValue(record, 'recordRoot');

  const snapped: ReflexTeacherRecordV1 = {
    schema: 'knolo.reflex.teacher-record/v1',
    id: requiredFields.id,
    family: requiredFields.family,
    query: requiredFields.query,
    teacherOutput: requiredFields.teacherOutput,
    ...(sourceIds === undefined ? {} : { sourceIds }),
    ...(accepted === undefined ? {} : { accepted }),
    provenance,
  };

  if (verifyRecordRoot && rawRecordRoot !== undefined) {
    if (
      typeof rawRecordRoot !== 'string' ||
      !DIGEST_PATTERN.test(rawRecordRoot)
    ) {
      throw new Error('Teacher record root is invalid.');
    }
    const expected = computeTeacherRootFromSnapshot(snapped);
    if (rawRecordRoot !== expected) {
      throw new Error('Teacher record root mismatch.');
    }
    snapped.recordRoot = rawRecordRoot;
  }
  return snapped;
}

function cloneTeacherRecordForExtractor(
  record: ReflexTeacherRecordV1
): ReflexTeacherRecordV1 {
  return {
    schema: record.schema,
    id: record.id,
    family: record.family,
    query: record.query,
    teacherOutput: record.teacherOutput,
    ...(record.sourceIds === undefined
      ? {}
      : { sourceIds: record.sourceIds.slice() }),
    ...(record.accepted === undefined ? {} : { accepted: record.accepted }),
    provenance: { ...record.provenance },
    ...(record.recordRoot === undefined
      ? {}
      : { recordRoot: record.recordRoot }),
  };
}

function snapshotBehaviorExtraction(
  extraction: unknown,
  allowWhitespaceSignature: boolean
): ReflexBehaviorExtractionV1 {
  if (!isPlainRecord(extraction)) {
    throw new Error('Extraction record extraction is required.');
  }
  assertAllowedKeys(extraction, EXTRACTION_KEYS, 'extraction');
  const rawAtoms = snapshotDenseArray(
    ownValue(extraction, 'atoms'),
    'Extraction record atoms are required.',
    'Extraction record atoms must not be sparse.'
  );
  const atoms = rawAtoms.map((atom) => snapshotAtom(atom));
  const rawTriggerAtomKeys = ownValue(extraction, 'triggerAtomKeys');
  const triggerAtomKeys =
    rawTriggerAtomKeys === undefined
      ? undefined
      : snapshotStringArray(
          rawTriggerAtomKeys,
          'Extraction record trigger keys are invalid.'
        );
  const rawBehaviorSignature = ownValue(extraction, 'behaviorSignature');
  let behaviorSignature: string | undefined;
  if (rawBehaviorSignature !== undefined) {
    if (typeof rawBehaviorSignature !== 'string') {
      throw new Error('Extraction record behavior signature is invalid.');
    }
    const trimmed = rawBehaviorSignature.trim();
    if (!trimmed) {
      if (!allowWhitespaceSignature) {
        throw new Error('Extraction record behavior signature is invalid.');
      }
    } else {
      behaviorSignature = allowWhitespaceSignature
        ? trimmed
        : rawBehaviorSignature;
    }
  }
  return {
    atoms,
    ...(triggerAtomKeys === undefined ? {} : { triggerAtomKeys }),
    ...(behaviorSignature === undefined ? {} : { behaviorSignature }),
  };
}

function snapshotExtractionRecord(record: unknown): ReflexExtractionRecordV1 {
  if (!isPlainRecord(record)) {
    throw new Error('Invalid Reflex extraction record.');
  }
  assertAllowedKeys(record, EXTRACTION_RECORD_KEYS, 'extraction record');
  if (ownValue(record, 'schema') !== 'knolo.reflex.extraction-record/v1') {
    throw new Error('Invalid Reflex extraction record schema.');
  }
  const fields: Record<string, string> = {};
  for (const field of ['recordId', 'family', 'query', 'teacherOutput']) {
    const raw = ownValue(record, field);
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error(`Extraction record ${field} is required.`);
    }
    fields[field] = raw;
  }
  const teacherRecordRoot = ownValue(record, 'teacherRecordRoot');
  if (
    typeof teacherRecordRoot !== 'string' ||
    !DIGEST_PATTERN.test(teacherRecordRoot)
  ) {
    throw new Error('Extraction record teacher root is invalid.');
  }
  const clusterId = ownValue(record, 'clusterId');
  if (typeof clusterId !== 'string' || !DIGEST_PATTERN.test(clusterId)) {
    throw new Error('Extraction record cluster ID is invalid.');
  }
  const sourceIds = snapshotDigestArray(
    ownValue(record, 'sourceIds'),
    'Extraction record sourceIds are invalid.'
  );
  if (ownValue(record, 'accepted') !== true) {
    throw new Error('Extraction record must be accepted.');
  }
  const rawProvenance = ownValue(record, 'provenance');
  if (!isPlainRecord(rawProvenance)) {
    throw new Error('Extraction record provenance is required.');
  }
  const provenance = snapshotProvenance(rawProvenance);
  const teacherRecord = snapshotTeacherRecord(
    {
      schema: 'knolo.reflex.teacher-record/v1',
      id: fields.recordId,
      family: fields.family,
      query: fields.query,
      teacherOutput: fields.teacherOutput,
      sourceIds,
      accepted: true,
      provenance,
      recordRoot: teacherRecordRoot,
    },
    true
  );
  const extraction = snapshotBehaviorExtraction(
    ownValue(record, 'extraction'),
    false
  );
  const expectedClusterSignature =
    typeof extraction.behaviorSignature === 'string'
      ? extraction.behaviorSignature.trim()
      : `record:${fields.recordId}`;
  const expectedClusterId = digestDomain(
    'reflex-behavior-cluster',
    canonicalCbor({
      family: fields.family,
      signature: expectedClusterSignature,
    } as never)
  );
  if (clusterId !== expectedClusterId) {
    throw new Error('Extraction record cluster ID mismatch.');
  }
  const extractionRoot = ownValue(record, 'extractionRoot');
  if (
    typeof extractionRoot !== 'string' ||
    !DIGEST_PATTERN.test(extractionRoot) ||
    extractionRoot !==
      computeExtractionRootFromSnapshot(teacherRecordRoot, extraction)
  ) {
    throw new Error('Extraction record root mismatch.');
  }
  return {
    schema: 'knolo.reflex.extraction-record/v1',
    recordId: teacherRecord.id,
    family: teacherRecord.family,
    query: teacherRecord.query,
    teacherOutput: teacherRecord.teacherOutput,
    sourceIds,
    accepted: true,
    clusterId,
    provenance,
    teacherRecordRoot,
    extraction,
    extractionRoot,
  };
}

export function validateReflexExtractionRecordV1(
  record: unknown
): asserts record is ReflexExtractionRecordV1 {
  snapshotExtractionRecord(record);
}

export function computeReflexTeacherRecordRootV1(
  record: Omit<ReflexTeacherRecordV1, 'recordRoot'>
): string {
  const snapped = snapshotTeacherRecord(record, false);
  return computeTeacherRootFromSnapshot(snapped);
}

export function computeReflexExtractionRootV1(
  recordRoot: string,
  extraction: ReflexBehaviorExtractionV1
): string {
  if (typeof recordRoot !== 'string' || !DIGEST_PATTERN.test(recordRoot)) {
    throw new Error('Extraction record teacher root is invalid.');
  }
  const snapped = snapshotBehaviorExtraction(extraction, true);
  return computeExtractionRootFromSnapshot(recordRoot, snapped);
}

export function validateReflexTeacherRecordV1(
  record: unknown
): asserts record is ReflexTeacherRecordV1 {
  snapshotTeacherRecord(record, true);
}

function snapshotDistillationConfig(
  config: unknown,
  requireExtractor: true
): {
  namespace: string;
  extractor: ReflexBehaviorExtractorV1;
  outputSchema: Record<string, unknown>;
  renderer: typeof REFLEX_RENDERER_V1;
  maxClusterAtoms: number;
};
function snapshotDistillationConfig(
  config: unknown,
  requireExtractor: false
): {
  namespace: string;
  outputSchema: Record<string, unknown>;
  renderer: typeof REFLEX_RENDERER_V1;
  maxClusterAtoms: number;
};
function snapshotDistillationConfig(
  config: unknown,
  requireExtractor: boolean
): {
  namespace: string;
  extractor?: ReflexBehaviorExtractorV1;
  outputSchema: Record<string, unknown>;
  renderer: typeof REFLEX_RENDERER_V1;
  maxClusterAtoms: number;
} {
  if (!isPlainRecord(config)) {
    throw new Error('Reflex distillation namespace is required.');
  }
  assertAllowedKeys(
    config,
    requireExtractor ? DISTILL_CONFIG_KEYS : FROZEN_CONFIG_KEYS,
    'Reflex distillation config'
  );
  const namespace = ownValue(config, 'namespace');
  if (typeof namespace !== 'string' || !namespace.trim()) {
    throw new Error('Reflex distillation namespace is required.');
  }
  let extractor: ReflexBehaviorExtractorV1 | undefined;
  if (requireExtractor) {
    const rawExtractor = ownValue(config, 'extractor');
    if (typeof rawExtractor !== 'function') {
      throw new Error('Reflex distillation extractor is required.');
    }
    extractor = rawExtractor as ReflexBehaviorExtractorV1;
  }
  const rawMaxClusterAtoms = ownValue(config, 'maxClusterAtoms');
  const maxClusterAtoms =
    rawMaxClusterAtoms === undefined ? 32 : rawMaxClusterAtoms;
  if (
    typeof maxClusterAtoms !== 'number' ||
    !Number.isSafeInteger(maxClusterAtoms) ||
    maxClusterAtoms <= 0
  ) {
    throw new Error('Reflex distillation maxClusterAtoms must be positive.');
  }
  const rawRenderer = ownValue(config, 'renderer');
  const renderer = rawRenderer === undefined ? REFLEX_RENDERER_V1 : rawRenderer;
  if (renderer !== REFLEX_RENDERER_V1) {
    throw new Error(`Unsupported Reflex renderer: ${String(renderer)}.`);
  }
  const rawOutputSchema = ownValue(config, 'outputSchema');
  let outputSchema: Record<string, unknown> = { type: 'object' };
  if (rawOutputSchema !== undefined) {
    if (!isPlainRecord(rawOutputSchema)) {
      throw new Error('Reflex distillation outputSchema must be an object.');
    }
    outputSchema = clonePlainValue(rawOutputSchema) as Record<string, unknown>;
  }
  return {
    namespace,
    ...(extractor ? { extractor } : {}),
    outputSchema,
    renderer,
    maxClusterAtoms,
  };
}

/**
 * Distill already-frozen, authorized teacher records through an injected
 * extractor. The extractor is the model/provider boundary; this function is
 * deterministic once its extracted results are frozen.
 */
export async function distillReflexBehaviorV1(
  records: ReflexTeacherRecordV1[],
  config: ReflexDistillationConfigV1
): Promise<ReflexDistillationResultV1> {
  const snappedConfig = snapshotDistillationConfig(config, true);
  const rawRecords = snapshotDenseArray(
    records,
    'Reflex teacher records are required.',
    'Reflex teacher records must not be sparse.'
  );

  const snappedRecords = rawRecords.map((record) =>
    snapshotTeacherRecord(record, true)
  );
  const sortedRecords = snappedRecords
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  const recordIds = new Set<string>();
  for (const record of sortedRecords) {
    if (recordIds.has(record.id)) {
      throw new Error(`Invalid or duplicate teacher record ID: ${record.id}`);
    }
    recordIds.add(record.id);
  }

  const atomsByKey = new Map<string, ReflexAtomV1>();
  const maxClusterAtoms = snappedConfig.maxClusterAtoms;
  const clusters = new Map<
    string,
    {
      id: string;
      family: string;
      signature: string;
      recordIds: Set<string>;
      atomKeys: Set<string>;
      triggerKeys: Set<string>;
    }
  >();
  const acceptedRecordIds: string[] = [];
  const extractionRecords: ReflexExtractionRecordV1[] = [];
  const rejectedRecords: ReflexDistillationRejectV1[] = [];
  let duplicateAtomCount = 0;

  for (const record of sortedRecords) {
    if (record.accepted === false) {
      rejectedRecords.push({
        id: record.id,
        reason: 'teacher record was not accepted',
      });
      continue;
    }
    const rawExtracted = await snappedConfig.extractor(
      cloneTeacherRecordForExtractor(record)
    );
    if (
      !isPlainRecord(rawExtracted) ||
      !Array.isArray(ownValue(rawExtracted, 'atoms'))
    ) {
      rejectedRecords.push({
        id: record.id,
        reason: 'extractor returned no atom list',
      });
      continue;
    }
    const extracted = snapshotBehaviorExtraction(rawExtracted, true);
    const recordAtomKeys = new Set<string>();
    const normalizedAtoms: ReflexAtomV1[] = [];
    for (const atom of extracted.atoms) {
      const normalized = normalizeAtom(
        atom,
        snappedConfig.namespace,
        record.sourceIds ?? []
      );
      const existing = atomsByKey.get(normalized.key);
      if (existing) {
        if (atomSignature(existing) !== atomSignature(normalized)) {
          throw new Error(
            `Conflicting extracted behavior for atom key: ${normalized.key}`
          );
        }
        const merged = mergeAtomReferences(existing, normalized);
        atomsByKey.set(normalized.key, merged);
        duplicateAtomCount++;
      } else {
        atomsByKey.set(normalized.key, normalized);
      }
      recordAtomKeys.add(normalized.key);
      normalizedAtoms.push(normalized);
    }
    if (!recordAtomKeys.size) {
      rejectedRecords.push({
        id: record.id,
        reason: 'extractor produced no atoms',
      });
      continue;
    }
    acceptedRecordIds.push(record.id);
    const signature = extracted.behaviorSignature || `record:${record.id}`;
    const clusterId = digestDomain(
      'reflex-behavior-cluster',
      canonicalCbor({ family: record.family, signature } as never)
    );
    const cluster = clusters.get(clusterId) ?? {
      id: clusterId,
      family: record.family,
      signature,
      recordIds: new Set<string>(),
      atomKeys: new Set<string>(),
      triggerKeys: new Set<string>(),
    };
    const nextAtomCount = new Set([...cluster.atomKeys, ...recordAtomKeys])
      .size;
    if (nextAtomCount > maxClusterAtoms)
      throw new Error(
        `Reflex behavior cluster exceeds atom limit: ${clusterId}`
      );
    cluster.recordIds.add(record.id);
    for (const key of recordAtomKeys) cluster.atomKeys.add(key);
    clusters.set(clusterId, cluster);
    const teacherRecordRoot =
      record.recordRoot ?? computeTeacherRootFromSnapshot(record);
    const normalizedExtraction: ReflexBehaviorExtractionV1 = {
      atoms: normalizedAtoms.sort((left, right) =>
        compareBytes(left.key, right.key)
      ),
      ...(extracted.triggerAtomKeys
        ? { triggerAtomKeys: [...extracted.triggerAtomKeys].sort(compareBytes) }
        : {}),
      ...(extracted.behaviorSignature
        ? { behaviorSignature: extracted.behaviorSignature }
        : {}),
    };
    extractionRecords.push({
      schema: 'knolo.reflex.extraction-record/v1',
      recordId: record.id,
      family: record.family,
      query: record.query,
      teacherOutput: record.teacherOutput,
      sourceIds: [...(record.sourceIds ?? [])].sort(compareBytes),
      accepted: true,
      clusterId,
      provenance: { ...record.provenance },
      teacherRecordRoot,
      extraction: normalizedExtraction,
      extractionRoot: computeExtractionRootFromSnapshot(
        teacherRecordRoot,
        normalizedExtraction
      ),
    });
    const triggerKeys = extracted.triggerAtomKeys?.length
      ? extracted.triggerAtomKeys
      : [...recordAtomKeys].filter(
          (key) => atomsByKey.get(key)?.type === 'intent'
        );
    const triggersForCluster = cluster.triggerKeys;
    for (const key of triggerKeys) {
      if (recordAtomKeys.has(key)) triggersForCluster.add(key);
    }
  }

  const atoms = [...atomsByKey.values()].sort((left, right) =>
    compareBytes(left.key, right.key)
  );
  const bundles: ReflexBundleBuildInput[] = [];
  for (const cluster of [...clusters.values()].sort((left, right) =>
    compareBytes(left.id, right.id)
  )) {
    const requiredAtomKeys = [...cluster.atomKeys].sort(compareBytes);
    const triggerAtomKeys = [...cluster.triggerKeys]
      .filter((key) => cluster.atomKeys.has(key))
      .sort(compareBytes);
    bundles.push({
      schema: REFLEX_SCHEMA_VERSIONS.bundle,
      key: `${snappedConfig.namespace}.${cluster.family}.cluster-${cluster.id.slice(7, 23)}`,
      namespace: snappedConfig.namespace,
      requiredAtomKeys,
      triggerAtomKeys: triggerAtomKeys.length
        ? triggerAtomKeys
        : requiredAtomKeys.slice(),
      triggerMode: 'any',
      outputSchema: clonePlainValue(snappedConfig.outputSchema) as Record<
        string,
        unknown
      >,
      renderer: snappedConfig.renderer,
    });
  }
  const distillationDigest = digestDomain(
    'reflex-distillation',
    canonicalCbor({
      version: 1,
      namespace: snappedConfig.namespace,
      maxClusterAtoms,
      acceptedRecordIds,
      rejectedRecords,
      atomKeys: atoms.map((atom) => atom.key),
      atomSignatures: atoms.map(atomSignature),
      bundleKeys: bundles.map((bundle) => bundle.key),
      clusters: [...clusters.values()]
        .sort((left, right) => compareBytes(left.id, right.id))
        .map((cluster) => ({
          id: cluster.id,
          family: cluster.family,
          signature: cluster.signature,
          recordIds: [...cluster.recordIds].sort(compareBytes),
          atomKeys: [...cluster.atomKeys].sort(compareBytes),
          triggerKeys: [...cluster.triggerKeys].sort(compareBytes),
        })),
      extractionRoots: extractionRecords.map((record) => record.extractionRoot),
      duplicateAtomCount,
    } as never)
  );
  return {
    atoms,
    bundles,
    extractionRecords,
    acceptedRecordIds,
    rejectedRecords,
    duplicateAtomCount,
    distillationDigest,
  };
}

/**
 * Rebuild behavior using only serialized extraction records. This is the
 * executable-code-free deterministic stage after teacher extraction.
 */
export async function distillReflexFrozenExtractionsV1(
  records: ReflexExtractionRecordV1[],
  config: ReflexFrozenDistillationConfigV1
): Promise<ReflexDistillationResultV1> {
  const snappedConfig = snapshotDistillationConfig(config, false);
  const rawRecords = snapshotDenseArray(
    records,
    'Reflex extraction records are required.',
    'Reflex extraction records must not be sparse.'
  );
  const snapped = rawRecords.map((record) => snapshotExtractionRecord(record));
  const sorted = snapped
    .slice()
    .sort((left, right) => compareBytes(left.recordId, right.recordId));
  const seen = new Set<string>();
  for (const record of sorted) {
    if (seen.has(record.recordId))
      throw new Error(`Duplicate extraction record ID: ${record.recordId}`);
    seen.add(record.recordId);
  }
  const extractionById = new Map(
    sorted.map((record) => [record.recordId, record.extraction])
  );
  return distillReflexBehaviorV1(
    sorted.map((record) => ({
      schema: 'knolo.reflex.teacher-record/v1',
      id: record.recordId,
      family: record.family,
      query: record.query,
      teacherOutput: record.teacherOutput,
      sourceIds: record.sourceIds.slice(),
      accepted: true,
      provenance: { ...record.provenance },
      recordRoot: record.teacherRecordRoot,
    })),
    {
      namespace: snappedConfig.namespace,
      outputSchema: snappedConfig.outputSchema,
      renderer: snappedConfig.renderer,
      maxClusterAtoms: snappedConfig.maxClusterAtoms,
      extractor: (record) =>
        extractionById.get(record.id) as ReflexBehaviorExtractionV1,
    }
  );
}

function normalizeAtom(
  atom: ReflexAtomV1,
  namespace: string,
  recordSourceIds: string[]
): ReflexAtomV1 {
  validateReflexAtomV1(atom);
  if (atom.scope.namespace !== namespace)
    throw new Error(
      `Extracted atom outside distillation namespace: ${atom.key}`
    );
  const sourceIds = [...new Set([...atom.sourceIds, ...recordSourceIds])].sort(
    compareBytes
  );
  return {
    ...atom,
    requires: [...new Set(atom.requires)].sort(compareBytes),
    conflicts: [...new Set(atom.conflicts)].sort(compareBytes),
    sourceIds,
  };
}

function mergeAtomReferences(
  left: ReflexAtomV1,
  right: ReflexAtomV1
): ReflexAtomV1 {
  return {
    ...left,
    requires: [...new Set([...left.requires, ...right.requires])].sort(
      compareBytes
    ),
    conflicts: [...new Set([...left.conflicts, ...right.conflicts])].sort(
      compareBytes
    ),
    sourceIds: [...new Set([...left.sourceIds, ...right.sourceIds])].sort(
      compareBytes
    ),
  };
}

function atomSignature(atom: ReflexAtomV1): string {
  return digestDomain(
    'reflex-atom-signature',
    canonicalCbor({
      schema: atom.schema,
      type: atom.type,
      key: atom.key,
      scope: atom.scope,
      body: atom.body,
    } as never)
  );
}

function normalizeAtomForRoot(atom: ReflexAtomV1): ReflexAtomV1 {
  return {
    ...atom,
    requires: [...atom.requires].sort(compareBytes),
    conflicts: [...atom.conflicts].sort(compareBytes),
    sourceIds: [...atom.sourceIds].sort(compareBytes),
  };
}

function atomRootSignature(atom: ReflexAtomV1): string {
  return digestDomain(
    'reflex-atom-root-signature',
    canonicalCbor(normalizeAtomForRoot(atom) as never)
  );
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
