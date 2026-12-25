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

const ALLOWED_LIMIT_KEYS = new Set([
  'maxObjects',
  'maxAtoms',
  'maxBundles',
  'maxProjections',
  'maxObjectBytes',
]);

export function verifyReflexImageV1(
  input: ArrayBufferLike | Uint8Array,
  limits: ReflexVerificationLimits = {}
): ReflexVerificationResult {
  const imageBytes = snapshotBinaryImageInput(input);
  if (!imageBytes) {
    throw new Error('Reflex image input must be a Uint8Array or ArrayBuffer.');
  }
  if (!isPlainLimitsRecord(limits)) {
    throw new Error('Invalid Reflex verification limits.');
  }
  const limitRecord = limits as Record<string, unknown>;
  const snappedLimits: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(limitRecord)) {
    if (!ALLOWED_LIMIT_KEYS.has(key)) {
      throw new Error(`Unknown Reflex verification limit: ${key}.`);
    }
    snappedLimits[key] = limitRecord[key];
  }
  const maxObjects = resolveLimit(
    snappedLimits.maxObjects,
    10_000,
    'maxObjects'
  );
  const maxAtoms = resolveLimit(snappedLimits.maxAtoms, 10_000, 'maxAtoms');
  const maxBundles = resolveLimit(
    snappedLimits.maxBundles,
    2_000,
    'maxBundles'
  );
  const maxProjections = resolveLimit(
    snappedLimits.maxProjections,
    10_000,
    'maxProjections'
  );
  const maxObjectBytes = resolveLimit(
    snappedLimits.maxObjectBytes,
    1_048_576,
    'maxObjectBytes'
  );
  const reader = openKnowledgeImageV5(imageBytes);
  const image = reader.materialize();
  if (image.objects.length > maxObjects)
    throw new Error('Reflex object limit exceeded.');
  if (image.objects.some((object) => object.bytes.length > maxObjectBytes)) {
    throw new Error('Reflex object byte limit exceeded.');
  }
  const objectIds = new Set(image.objects.map((object) => object.id));
  const manifests = image.objects.filter(
    (object) => ownMeta(object, 'reflex_role') === 'manifest'
  );
  if (manifests.length !== 1)
    throw new Error('Reflex image must contain exactly one manifest.');
  const manifestObject = manifests[0];
  if (manifestObject.kind !== 'metadata')
    throw new Error('Reflex manifest object has an invalid kind.');
  const manifestSchema = ownMeta(manifestObject, 'reflex_schema');
  if (
    manifestSchema !== undefined &&
    manifestSchema !== REFLEX_SCHEMA_VERSIONS.manifest
  ) {
    throw new Error('Reflex manifest schema metadata mismatch.');
  }
  const manifestNamespace = ownMeta(manifestObject, 'reflex_namespace');
  if (
    manifestNamespace !== undefined &&
    (typeof manifestNamespace !== 'string' || !manifestNamespace.trim())
  ) {
    throw new Error('Reflex manifest namespace metadata is invalid.');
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

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(ARRAY_BUFFER_DETACHED.call(buffer));
    } catch {
      return false;
    }
  }
  if (!ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(buffer);
  } catch {
    return false;
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainLimitsRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    let proto: unknown = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (HAS_OWN(proto, Symbol.toStringTag) || HAS_OWN(proto, 'constructor')) {
        const parent = Object.getPrototypeOf(proto);
        if (
          parent !== null ||
          HAS_OWN(proto, Symbol.toStringTag) ||
          typeof (proto as { constructor?: unknown }).constructor !==
            'function' ||
          (proto as { constructor: Function }).constructor.name !== 'Object'
        ) {
          return false;
        }
        break;
      }
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function snapshotBinaryImageInput(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  if (
    TYPED_ARRAY_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    try {
      if (TYPED_ARRAY_TAG.call(value) === 'Uint8Array') {
        const buffer = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
        if (isDetachedArrayBuffer(buffer)) return null;
        const offset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
        const length = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
        return Uint8Array.prototype.slice.call(
          new Uint8Array(buffer, offset, length)
        );
      }
    } catch {
      // Not a TypedArray.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      if (isDetachedArrayBuffer(value)) return null;
      return Uint8Array.prototype.slice.call(
        new Uint8Array(value as ArrayBuffer)
      );
    } catch {
      // Not an ArrayBuffer.
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return Uint8Array.prototype.slice.call(
        new Uint8Array(value as SharedArrayBuffer)
      );
    } catch {
      // Not a SharedArrayBuffer.
    }
  }
  return null;
}

function ownMeta(object: KnowledgeObjectV1, key: string): unknown {
  const meta = object.meta as Record<string, unknown> | null | undefined;
  if (!meta || typeof meta !== 'object') {
    return undefined;
  }
  try {
    if (ARRAY_IS_ARRAY(meta)) return undefined;
    return HAS_OWN(meta, key) ? meta[key] : undefined;
  } catch {
    return undefined;
  }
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
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'atom'
    )
      throw new Error('Reflex atom reference has an invalid object role.');
  }
  for (const id of manifest.bundleIds) {
    const object = byId.get(id);
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'bundle'
    )
      throw new Error('Reflex bundle reference has an invalid object role.');
  }
  for (const id of manifest.projectionIds) {
    const object = byId.get(id);
    if (
      object?.kind !== 'chunk' ||
      ownMeta(object, 'reflex_role') !== 'projection'
    )
      throw new Error(
        'Reflex projection reference has an invalid object role.'
      );
  }
  for (const id of manifest.sourceIds) {
    const object = byId.get(id);
    if (
      object?.kind !== 'source' ||
      ownMeta(object, 'reflex_role') !== 'evidence'
    )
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
    const role = ownMeta(object, 'reflex_role');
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
