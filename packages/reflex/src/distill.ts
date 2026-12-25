import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  REFLEX_RENDERER_V1,
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  validateReflexAtomV1,
} from './index.js';
import { type ReflexBundleBuildInput } from './compiler.js';

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;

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

export function validateReflexExtractionRecordV1(
  record: unknown
): asserts record is ReflexExtractionRecordV1 {
  if (!record || typeof record !== 'object' || Array.isArray(record))
    throw new Error('Invalid Reflex extraction record.');
  const value = record as Record<string, unknown>;
  if (value.schema !== 'knolo.reflex.extraction-record/v1')
    throw new Error('Invalid Reflex extraction record schema.');
  for (const field of ['recordId', 'family', 'query', 'teacherOutput']) {
    if (typeof value[field] !== 'string' || !value[field].trim())
      throw new Error(`Extraction record ${field} is required.`);
  }
  if (
    typeof value.teacherRecordRoot !== 'string' ||
    !DIGEST_PATTERN.test(value.teacherRecordRoot)
  )
    throw new Error('Extraction record teacher root is invalid.');
  if (
    typeof value.clusterId !== 'string' ||
    !DIGEST_PATTERN.test(value.clusterId)
  )
    throw new Error('Extraction record cluster ID is invalid.');
  if (
    !Array.isArray(value.sourceIds) ||
    value.sourceIds.some(
      (id) => typeof id !== 'string' || !DIGEST_PATTERN.test(id)
    )
  )
    throw new Error('Extraction record sourceIds are invalid.');
  if (value.accepted !== true)
    throw new Error('Extraction record must be accepted.');
  if (!value.provenance || typeof value.provenance !== 'object')
    throw new Error('Extraction record provenance is required.');
  const teacherRecord = {
    schema: 'knolo.reflex.teacher-record/v1' as const,
    id: value.recordId as string,
    family: value.family as string,
    query: value.query as string,
    teacherOutput: value.teacherOutput as string,
    sourceIds: value.sourceIds as string[],
    accepted: true,
    provenance: value.provenance as ReflexTeacherProvenanceV1,
  };
  validateReflexTeacherRecordV1({
    ...teacherRecord,
    recordRoot: value.teacherRecordRoot,
  });
  const extraction = value.extraction;
  if (
    !extraction ||
    typeof extraction !== 'object' ||
    Array.isArray(extraction)
  )
    throw new Error('Extraction record extraction is required.');
  const extractionValue = extraction as Record<string, unknown>;
  if (!Array.isArray(extractionValue.atoms))
    throw new Error('Extraction record atoms are required.');
  for (const atom of extractionValue.atoms) validateReflexAtomV1(atom);
  if (
    extractionValue.triggerAtomKeys !== undefined &&
    (!Array.isArray(extractionValue.triggerAtomKeys) ||
      extractionValue.triggerAtomKeys.some((key) => typeof key !== 'string'))
  )
    throw new Error('Extraction record trigger keys are invalid.');
  if (
    extractionValue.behaviorSignature !== undefined &&
    (typeof extractionValue.behaviorSignature !== 'string' ||
      !extractionValue.behaviorSignature.trim())
  )
    throw new Error('Extraction record behavior signature is invalid.');
  const expectedClusterSignature =
    typeof extractionValue.behaviorSignature === 'string'
      ? extractionValue.behaviorSignature.trim()
      : `record:${value.recordId as string}`;
  const expectedClusterId = digestDomain(
    'reflex-behavior-cluster',
    canonicalCbor({
      family: value.family as string,
      signature: expectedClusterSignature,
    } as never)
  );
  if (value.clusterId !== expectedClusterId)
    throw new Error('Extraction record cluster ID mismatch.');
  if (
    typeof value.extractionRoot !== 'string' ||
    !DIGEST_PATTERN.test(value.extractionRoot) ||
    value.extractionRoot !==
      computeReflexExtractionRootV1(
        value.teacherRecordRoot,
        extraction as ReflexBehaviorExtractionV1
      )
  )
    throw new Error('Extraction record root mismatch.');
}

export function computeReflexTeacherRecordRootV1(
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
      provenance: { ...record.provenance },
    } as never)
  );
}

export function computeReflexExtractionRootV1(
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

export function validateReflexTeacherRecordV1(
  record: unknown
): asserts record is ReflexTeacherRecordV1 {
  snapshotReflexTeacherRecordV1(record);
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
  if (!isObjectRecord(config))
    throw new Error('Reflex distillation namespace is required.');
  const namespace = ownValue(config, 'namespace');
  if (typeof namespace !== 'string' || !namespace.trim())
    throw new Error('Reflex distillation namespace is required.');
  const extractor = ownValue(config, 'extractor');
  if (typeof extractor !== 'function')
    throw new Error('Reflex distillation extractor is required.');
  const rawRecords = snapshotDenseArray(
    records,
    'Reflex teacher records are required.',
    'Reflex teacher records must not be sparse.'
  );
  const rawMaxClusterAtoms = ownValue(config, 'maxClusterAtoms');
  const maxClusterAtoms =
    rawMaxClusterAtoms === undefined ? 32 : rawMaxClusterAtoms;
  if (
    typeof maxClusterAtoms !== 'number' ||
    !Number.isInteger(maxClusterAtoms) ||
    maxClusterAtoms <= 0
  )
    throw new Error('Reflex distillation maxClusterAtoms must be positive.');
  const outputSchema = ownValue(config, 'outputSchema') as
    Record<string, unknown> | undefined;
  const renderer = ownValue(config, 'renderer') as
    typeof REFLEX_RENDERER_V1 | undefined;

  const snappedRecords: ReflexTeacherRecordV1[] = [];
  const recordIds = new Set<string>();
  for (const rawRecord of rawRecords) {
    const snapped = snapshotReflexTeacherRecordV1(rawRecord);
    if (recordIds.has(snapped.id))
      throw new Error(`Invalid or duplicate teacher record ID: ${snapped.id}`);
    recordIds.add(snapped.id);
    snappedRecords.push(snapped);
  }
  const sortedRecords = snappedRecords.sort((left, right) =>
    compareBytes(left.id, right.id)
  );

  const atomsByKey = new Map<string, ReflexAtomV1>();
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
    const extracted = await extractor(cloneTeacherRecord(record));
    if (!extracted || !Array.isArray(extracted.atoms)) {
      rejectedRecords.push({
        id: record.id,
        reason: 'extractor returned no atom list',
      });
      continue;
    }
    const recordAtomKeys = new Set<string>();
    const normalizedAtoms: ReflexAtomV1[] = [];
    for (const atom of extracted.atoms) {
      const normalized = normalizeAtom(atom, namespace, record.sourceIds ?? []);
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
    const signature =
      extracted.behaviorSignature?.trim() || `record:${record.id}`;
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
      record.recordRoot ?? computeReflexTeacherRecordRootV1(record);
    const normalizedExtraction = {
      atoms: normalizedAtoms.sort((left, right) =>
        compareBytes(left.key, right.key)
      ),
      ...(extracted.triggerAtomKeys
        ? { triggerAtomKeys: [...extracted.triggerAtomKeys].sort(compareBytes) }
        : {}),
      ...(extracted.behaviorSignature?.trim()
        ? { behaviorSignature: extracted.behaviorSignature.trim() }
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
      extractionRoot: computeReflexExtractionRootV1(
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
      key: `${namespace}.${cluster.family}.cluster-${cluster.id.slice(7, 23)}`,
      namespace,
      requiredAtomKeys,
      triggerAtomKeys: triggerAtomKeys.length
        ? triggerAtomKeys
        : requiredAtomKeys.slice(),
      triggerMode: 'any',
      outputSchema: outputSchema ?? { type: 'object' },
      renderer: renderer ?? REFLEX_RENDERER_V1,
    });
  }
  const distillationDigest = digestDomain(
    'reflex-distillation',
    canonicalCbor({
      version: 1,
      namespace,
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
  if (!Array.isArray(records))
    throw new Error('Reflex extraction records are required.');
  const sorted = records
    .slice()
    .sort((left, right) => compareBytes(left.recordId, right.recordId));
  for (const record of sorted) validateReflexExtractionRecordV1(record);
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
      sourceIds: record.sourceIds,
      accepted: true,
      provenance: { ...record.provenance },
      recordRoot: record.teacherRecordRoot,
    })),
    {
      ...config,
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

function hasOwn(value: object, key: PropertyKey): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function ownValue(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function isErrorBrand(value: object): boolean {
  const errorIsError = (Error as { isError?: (v: unknown) => boolean }).isError;
  if (typeof errorIsError === 'function') {
    try {
      return errorIsError(value);
    } catch {
      return true;
    }
  }
  try {
    if (Object.prototype.toString.call(value) === '[object Error]') return true;
  } catch {
    return true;
  }
  if (hasOwn(value, Symbol.toStringTag)) {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    if (isErrorBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function snapshotDenseArray(
  value: unknown,
  nonArrayError: string,
  sparseError: string
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new Error(nonArrayError);
  }
  if (!isArr) throw new Error(nonArrayError);
  const arr = value as unknown[];
  const length = arr.length;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new Error(nonArrayError);
  }
  const out: unknown[] = [];
  for (let index = 0; index < length; index++) {
    if (!hasOwn(arr, index)) throw new Error(sparseError);
    out.push(arr[index]);
  }
  if (arr.length !== length) throw new Error(sparseError);
  return out;
}

function snapshotReflexTeacherRecordV1(record: unknown): ReflexTeacherRecordV1 {
  if (!isObjectRecord(record))
    throw new Error('Invalid Reflex teacher record.');
  const schema = ownValue(record, 'schema');
  if (schema !== 'knolo.reflex.teacher-record/v1')
    throw new Error('Invalid Reflex teacher record schema.');
  const id = ownValue(record, 'id');
  if (typeof id !== 'string' || !id.trim())
    throw new Error('Teacher record id is required.');
  const family = ownValue(record, 'family');
  if (typeof family !== 'string' || !family.trim())
    throw new Error('Teacher record family is required.');
  const query = ownValue(record, 'query');
  if (typeof query !== 'string' || !query.trim())
    throw new Error('Teacher record query is required.');
  const teacherOutput = ownValue(record, 'teacherOutput');
  if (typeof teacherOutput !== 'string' || !teacherOutput.trim())
    throw new Error('Teacher record teacherOutput is required.');
  const accepted = ownValue(record, 'accepted');
  if (accepted !== undefined && typeof accepted !== 'boolean')
    throw new Error('Teacher record accepted must be boolean.');
  const rawSourceIds = ownValue(record, 'sourceIds');
  let sourceIds: string[] | undefined;
  if (rawSourceIds !== undefined) {
    const entries = snapshotDenseArray(
      rawSourceIds,
      'Teacher record sourceIds are invalid.',
      'Teacher record sourceIds are invalid.'
    );
    sourceIds = entries.map((entry) => {
      if (typeof entry !== 'string' || !DIGEST_PATTERN.test(entry))
        throw new Error('Teacher record sourceIds are invalid.');
      return entry;
    });
  }
  const rawProvenance = ownValue(record, 'provenance');
  if (!isObjectRecord(rawProvenance))
    throw new Error('Teacher record provenance is required.');
  const teacherModelId = ownValue(rawProvenance, 'teacherModelId');
  const teacherRevision = ownValue(rawProvenance, 'teacherRevision');
  const promptContractDigest = ownValue(rawProvenance, 'promptContractDigest');
  const extractorId = ownValue(rawProvenance, 'extractorId');
  const extractorRevision = ownValue(rawProvenance, 'extractorRevision');
  const extractionContractDigest = ownValue(
    rawProvenance,
    'extractionContractDigest'
  );
  const judgeId = ownValue(rawProvenance, 'judgeId');
  const judgeRevision = ownValue(rawProvenance, 'judgeRevision');
  const datasetSplit = ownValue(rawProvenance, 'datasetSplit');
  const provenanceFields: Array<[string, unknown]> = [
    ['teacherModelId', teacherModelId],
    ['teacherRevision', teacherRevision],
    ['promptContractDigest', promptContractDigest],
    ['extractorId', extractorId],
    ['extractorRevision', extractorRevision],
    ['extractionContractDigest', extractionContractDigest],
    ['judgeId', judgeId],
    ['judgeRevision', judgeRevision],
  ];
  for (const [field, fieldValue] of provenanceFields) {
    if (typeof fieldValue !== 'string' || !fieldValue.trim())
      throw new Error(`Teacher provenance ${field} is required.`);
  }
  if (
    typeof datasetSplit !== 'string' ||
    !['train', 'calibration', 'development', 'test'].includes(datasetSplit)
  )
    throw new Error('Teacher provenance datasetSplit is invalid.');
  for (const [field, fieldValue] of [
    ['promptContractDigest', promptContractDigest],
    ['extractionContractDigest', extractionContractDigest],
  ] as const) {
    if (!DIGEST_PATTERN.test(fieldValue as string))
      throw new Error(`Teacher provenance ${field} must be a digest.`);
  }
  const provenance: ReflexTeacherProvenanceV1 = {
    teacherModelId: teacherModelId as string,
    teacherRevision: teacherRevision as string,
    promptContractDigest: promptContractDigest as string,
    extractorId: extractorId as string,
    extractorRevision: extractorRevision as string,
    extractionContractDigest: extractionContractDigest as string,
    judgeId: judgeId as string,
    judgeRevision: judgeRevision as string,
    datasetSplit: datasetSplit as ReflexTeacherProvenanceV1['datasetSplit'],
  };
  const snapshotBase: Omit<ReflexTeacherRecordV1, 'recordRoot'> = {
    schema: 'knolo.reflex.teacher-record/v1',
    id,
    family,
    query,
    teacherOutput,
    ...(sourceIds !== undefined ? { sourceIds } : {}),
    ...(accepted !== undefined ? { accepted } : {}),
    provenance,
  };
  const recordRoot = ownValue(record, 'recordRoot');
  if (recordRoot !== undefined) {
    if (typeof recordRoot !== 'string' || !DIGEST_PATTERN.test(recordRoot))
      throw new Error('Teacher record root is invalid.');
    const expected = computeReflexTeacherRecordRootV1(snapshotBase);
    if (recordRoot !== expected)
      throw new Error('Teacher record root mismatch.');
    return { ...snapshotBase, recordRoot };
  }
  return snapshotBase;
}

function cloneTeacherRecord(
  record: ReflexTeacherRecordV1
): ReflexTeacherRecordV1 {
  return {
    ...record,
    ...(record.sourceIds !== undefined
      ? { sourceIds: record.sourceIds.slice() }
      : {}),
    provenance: { ...record.provenance },
  };
}
