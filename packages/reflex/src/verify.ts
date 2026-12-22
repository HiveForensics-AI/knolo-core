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
  if (!isValidBinaryImageInput(input)) {
    throw new Error('Reflex image input must be a Uint8Array or ArrayBuffer.');
  }
  if (!isPlainLimitsRecord(limits)) {
    throw new Error('Invalid Reflex verification limits.');
  }
  const limitRecord = limits as Record<string, unknown>;
  for (const key of Object.keys(limitRecord)) {
    if (!ALLOWED_LIMIT_KEYS.has(key)) {
      throw new Error(`Unknown Reflex verification limit: ${key}.`);
    }
  }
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

const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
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
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK_GETTER = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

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

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK_GETTER, value)
  );
}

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

function isPlainLimitsRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (isExoticBuiltinObject(value)) return false;
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  return true;
}

function isValidBinaryImageInput(
  value: unknown
): value is ArrayBufferLike | Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) === 'Uint8Array') {
        const buffer = TYPED_ARRAY_BUFFER
          ? TYPED_ARRAY_BUFFER.call(value)
          : (value as Uint8Array).buffer;
        return !isDetachedArrayBuffer(buffer);
      }
    } catch {
      // Not a TypedArray.
    }
  } else if (value instanceof Uint8Array) {
    return !isDetachedArrayBuffer(value.buffer);
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return !isDetachedArrayBuffer(value);
    } catch {
      // Not an ArrayBuffer.
    }
  } else if (value instanceof ArrayBuffer) {
    return !isDetachedArrayBuffer(value);
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // Not a SharedArrayBuffer.
    }
  }
  return false;
}

function ownMeta(object: KnowledgeObjectV1, key: string): unknown {
  const meta = object.meta as Record<string, unknown> | null | undefined;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return undefined;
  }
  return Object.prototype.hasOwnProperty.call(meta, key)
    ? meta[key]
    : undefined;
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
