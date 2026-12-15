import {
  decodeCanonicalCbor,
  openKnowledgeImageV5,
  type KnowledgeObjectV1,
} from '@knolo/core';
import { computeReflexBehaviorRootV1 } from './compiler.js';
import { validateReflexLogicalGraphV1 } from './graph.js';
import {
  REFLEX_SCHEMA_VERSIONS,
  type ReflexManifestV1,
  validateReflexManifestV1,
} from './index.js';

export type ReflexVerificationLimits = {
  maxObjects?: number;
  maxAtoms?: number;
  maxBundles?: number;
  maxProjections?: number;
  maxObjectBytes?: number;
};

export type ReflexVerificationResult = {
  valid: true;
  stateRoot: string;
  commitDigest: string;
  behaviorRoot: string;
  objects: number;
  atoms: number;
  bundles: number;
  projections: number;
};

export function verifyReflexImageV1(
  input: ArrayBufferLike | Uint8Array,
  limits: ReflexVerificationLimits = {}
): ReflexVerificationResult {
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)) {
    throw new Error('Invalid Reflex verification limits.');
  }
  const limitRecord = limits as Record<string, unknown>;
  const maxObjects = resolveLimit(
    ownLimit(limitRecord, 'maxObjects'),
    10_000,
    'maxObjects'
  );
  const maxAtoms = resolveLimit(
    ownLimit(limitRecord, 'maxAtoms'),
    10_000,
    'maxAtoms'
  );
  const maxBundles = resolveLimit(
    ownLimit(limitRecord, 'maxBundles'),
    2_000,
    'maxBundles'
  );
  const maxProjections = resolveLimit(
    ownLimit(limitRecord, 'maxProjections'),
    10_000,
    'maxProjections'
  );
  const maxObjectBytes = resolveLimit(
    ownLimit(limitRecord, 'maxObjectBytes'),
    1_048_576,
    'maxObjectBytes'
  );
  const reader = openKnowledgeImageV5(input);
  const image = reader.materialize();
  if (image.objects.length > maxObjects)
    throw new Error('Reflex object limit exceeded.');
  if (image.objects.some((object) => object.bytes.length > maxObjectBytes)) {
    throw new Error('Reflex object byte limit exceeded.');
  }
  const objectIds = new Set(image.objects.map((object) => object.id));
  const manifests = image.objects.filter(
    (object) => object.meta.reflex_role === 'manifest'
  );
  if (manifests.length !== 1)
    throw new Error('Reflex image must contain exactly one manifest.');
  const manifestObject = manifests[0];
  if (manifestObject.kind !== 'metadata')
    throw new Error('Reflex manifest object has an invalid kind.');
  if (
    manifestObject.meta.reflex_schema !== undefined &&
    manifestObject.meta.reflex_schema !== REFLEX_SCHEMA_VERSIONS.manifest
  ) {
    throw new Error('Reflex manifest schema metadata mismatch.');
  }
  const manifestValue = decodeCanonicalCbor(manifestObject.bytes);
  validateReflexManifestV1(manifestValue);
  validateReferences(
    manifestValue,
    manifestObject.id,
    objectIds,
    maxAtoms,
    maxBundles,
    maxProjections
  );
  const recomputedBehaviorRoot = computeReflexBehaviorRootV1(manifestValue);
  if (recomputedBehaviorRoot !== manifestValue.behaviorRoot) {
    throw new Error('Reflex behavior root mismatch.');
  }
  validateObjectRoles(manifestValue, image.objects);
  validateDeclaredReflexObjects(manifestValue, image.objects);
  validateReflexLogicalGraphV1(manifestValue, image.objects);
  return {
    valid: true,
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
    behaviorRoot: manifestValue.behaviorRoot,
    objects: image.objects.length,
    atoms: manifestValue.atomIds.length,
    bundles: manifestValue.bundleIds.length,
    projections: manifestValue.projectionIds.length,
  };
}

function ownLimit(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function resolveLimit(value: unknown, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new Error(
      `Reflex verification limit ${name} must be a non-negative safe integer.`
    );
  }
  return value;
}

function validateObjectRoles(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const byId = new Map(objects.map((object) => [object.id, object]));
  for (const id of manifest.atomIds) {
    const object = byId.get(id);
    if (object?.kind !== 'metadata' || object.meta.reflex_role !== 'atom')
      throw new Error('Reflex atom reference has an invalid object role.');
  }
  for (const id of manifest.bundleIds) {
    const object = byId.get(id);
    if (object?.kind !== 'metadata' || object.meta.reflex_role !== 'bundle')
      throw new Error('Reflex bundle reference has an invalid object role.');
  }
  for (const id of manifest.projectionIds) {
    const object = byId.get(id);
    if (object?.kind !== 'chunk' || object.meta.reflex_role !== 'projection')
      throw new Error(
        'Reflex projection reference has an invalid object role.'
      );
  }
  for (const id of manifest.sourceIds) {
    const object = byId.get(id);
    if (object?.kind !== 'source' || object.meta.reflex_role !== 'evidence')
      throw new Error('Reflex source reference has an invalid object role.');
  }
}

function validateDeclaredReflexObjects(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const atomIds = new Set(manifest.atomIds);
  const bundleIds = new Set(manifest.bundleIds);
  const projectionIds = new Set(manifest.projectionIds);
  const sourceIds = new Set(manifest.sourceIds);
  for (const object of objects) {
    const role = object.meta.reflex_role;
    if (role === 'atom' && !atomIds.has(object.id)) {
      throw new Error('Reflex image contains an undeclared atom object.');
    }
    if (role === 'bundle' && !bundleIds.has(object.id)) {
      throw new Error('Reflex image contains an undeclared bundle object.');
    }
    if (role === 'projection' && !projectionIds.has(object.id)) {
      throw new Error('Reflex image contains an undeclared projection object.');
    }
    if (role === 'evidence' && !sourceIds.has(object.id)) {
      throw new Error('Reflex image contains an undeclared evidence object.');
    }
  }
}

function validateReferences(
  manifest: ReflexManifestV1,
  manifestId: string,
  objectIds: Set<string>,
  maxAtoms: number,
  maxBundles: number,
  maxProjections: number
): void {
  if (manifest.atomIds.length > maxAtoms)
    throw new Error('Reflex atom limit exceeded.');
  if (manifest.bundleIds.length > maxBundles)
    throw new Error('Reflex bundle limit exceeded.');
  if (manifest.projectionIds.length > maxProjections)
    throw new Error('Reflex projection limit exceeded.');
  const allReferences = [
    ...manifest.atomIds,
    ...manifest.bundleIds,
    ...manifest.projectionIds,
    ...manifest.sourceIds,
    ...manifest.profileIds,
    ...manifest.evaluationIds,
  ];
  if (allReferences.some((id) => !objectIds.has(id))) {
    throw new Error('Reflex manifest contains a dangling object reference.');
  }
  const seen = new Set<string>([manifestId]);
  for (const id of allReferences) {
    if (seen.has(id)) {
      throw new Error(
        'Reflex manifest contains overlapping object references.'
      );
    }
    seen.add(id);
  }
}
