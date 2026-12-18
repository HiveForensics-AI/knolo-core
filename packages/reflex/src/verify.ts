import {
  decodeCanonicalCbor,
  mountKnowledgeImageV5,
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

type NodeUtilTypes = {
  isProxy?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const maybeProcess = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof maybeProcess?.getBuiltinModule !== 'function') {
      return undefined;
    }
    const utilModule = maybeProcess.getBuiltinModule('node:util') as
      { types?: NodeUtilTypes } | undefined;
    return utilModule?.types;
  } catch {
    return undefined;
  }
})();

const REFLECT_APPLY = Reflect.apply;
const REFLECT_GET_OWN_PROPERTY_DESCRIPTOR = Reflect.getOwnPropertyDescriptor;
const REFLECT_GET_PROTOTYPE_OF = Reflect.getPrototypeOf;
const OBJECT_CREATE = Object.create;
const OBJECT_GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const OBJECT_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJECT_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_IS = Object.is;
const OBJECT_TO_STRING = Object.prototype.toString;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const SHARED_ARRAY_BUFFER_CTOR =
  typeof SharedArrayBuffer === 'function' ? SharedArrayBuffer : undefined;
const ERROR_CTOR = Error;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NODE_IS_PROXY =
  typeof NODE_UTIL_TYPES?.isProxy === 'function'
    ? NODE_UTIL_TYPES.isProxy
    : undefined;
const NODE_IS_PROMISE =
  typeof NODE_UTIL_TYPES?.isPromise === 'function'
    ? NODE_UTIL_TYPES.isPromise
    : undefined;
const NODE_IS_NATIVE_ERROR =
  typeof NODE_UTIL_TYPES?.isNativeError === 'function'
    ? NODE_UTIL_TYPES.isNativeError
    : undefined;
const NODE_IS_BOXED_PRIMITIVE =
  typeof NODE_UTIL_TYPES?.isBoxedPrimitive === 'function'
    ? NODE_UTIL_TYPES.isBoxedPrimitive
    : undefined;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const STRING_TRIM = String.prototype.trim;
const UINT8_ARRAY = Uint8Array;
const UINT8_ARRAY_SET = Uint8Array.prototype.set;
const SET_CTOR = Set;
const SET_HAS = Set.prototype.has;
const SET_ADD = Set.prototype.add;
const MAP_CTOR = Map;
const MAP_GET = Map.prototype.get;
const MAP_SET = Map.prototype.set;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  SYMBOL_TO_STRING_TAG
)?.get;
const TYPED_ARRAY_BUFFER = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH = SHARED_ARRAY_BUFFER_CTOR
  ? REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
      SHARED_ARRAY_BUFFER_CTOR.prototype,
      'byteLength'
    )?.get
  : undefined;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE_GET = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_SOURCE_GET = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BRAND_PROBE_KEY: object = OBJECT_CREATE(null);

const INVALID_IMAGE_INPUT_ERROR =
  'Reflex image input must be a Uint8Array or ArrayBuffer.';
const INVALID_LIMITS_ERROR = 'Invalid Reflex verification limits.';

function createStringSet(items: readonly string[]): Set<string> {
  const set = new SET_CTOR<string>();
  for (let i = 0; i < items.length; i += 1) {
    REFLECT_APPLY(SET_ADD, set, [items[i]]);
  }
  return set;
}

const ALLOWED_LIMIT_KEYS = createStringSet([
  'maxObjects',
  'maxAtoms',
  'maxBundles',
  'maxProjections',
  'maxObjectBytes',
]);

const MAX_PROTOTYPE_CHAIN_DEPTH = 32;

function createObjectSet(
  items: readonly (object | null | undefined)[]
): Set<object> {
  const set = new SET_CTOR<object>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item && (typeof item === 'object' || typeof item === 'function')) {
      REFLECT_APPLY(SET_ADD, set, [item]);
    }
  }
  return set;
}

const DISALLOWED_LIMIT_PROTOTYPES = createObjectSet([
  Array.prototype,
  Function.prototype,
  Error.prototype,
  Date.prototype,
  RegExp.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  Symbol.prototype,
  BigInt.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  ArrayBuffer.prototype,
  DataView.prototype,
  TYPED_ARRAY_PROTO,
  SHARED_ARRAY_BUFFER_CTOR?.prototype,
]);

type ResolvedVerificationLimits = {
  maxObjects: number;
  maxAtoms: number;
  maxBundles: number;
  maxProjections: number;
  maxObjectBytes: number;
};

export function verifyReflexImageV1(
  input: ArrayBufferLike | Uint8Array,
  limits: ReflexVerificationLimits = {}
): ReflexVerificationResult {
  assertValidImageInput(input);
  const resolvedLimits = snapshotAndResolveLimits(limits);
  const ownedBytes = extractOwnedImageBytes(input);
  const image = mountKnowledgeImageV5(ownedBytes);
  const objects = image.objects;
  if (objects.length > resolvedLimits.maxObjects) {
    throw new ERROR_CTOR('Reflex object limit exceeded.');
  }
  const objectIds = new SET_CTOR<string>();
  let manifestCount = 0;
  let manifestObject: KnowledgeObjectV1 | undefined;
  for (let i = 0; i < objects.length; i += 1) {
    const object = objects[i];
    if (object.bytes.length > resolvedLimits.maxObjectBytes) {
      throw new ERROR_CTOR('Reflex object byte limit exceeded.');
    }
    REFLECT_APPLY(SET_ADD, objectIds, [object.id]);
    if (ownMeta(object, 'reflex_role') === 'manifest') {
      manifestCount += 1;
      if (manifestCount === 1) {
        manifestObject = object;
      }
    }
  }
  if (manifestCount !== 1 || !manifestObject) {
    throw new ERROR_CTOR('Reflex image must contain exactly one manifest.');
  }
  if (manifestObject.kind !== 'metadata') {
    throw new ERROR_CTOR('Reflex manifest object has an invalid kind.');
  }
  const manifestSchema = ownMeta(manifestObject, 'reflex_schema');
  if (
    manifestSchema !== undefined &&
    manifestSchema !== REFLEX_SCHEMA_VERSIONS.manifest
  ) {
    throw new ERROR_CTOR('Reflex manifest schema metadata mismatch.');
  }
  const manifestNamespace = ownMeta(manifestObject, 'reflex_namespace');
  if (
    manifestNamespace !== undefined &&
    (typeof manifestNamespace !== 'string' ||
      !REFLECT_APPLY(STRING_TRIM, manifestNamespace, []))
  ) {
    throw new ERROR_CTOR('Reflex manifest namespace metadata is invalid.');
  }
  const manifestValue = decodeCanonicalCbor(manifestObject.bytes);
  validateReflexManifestV1(manifestValue);
  validateReferences(
    manifestValue,
    manifestObject.id,
    objectIds,
    resolvedLimits.maxAtoms,
    resolvedLimits.maxBundles,
    resolvedLimits.maxProjections
  );
  const recomputedBehaviorRoot = computeReflexBehaviorRootV1(manifestValue);
  if (recomputedBehaviorRoot !== manifestValue.behaviorRoot) {
    throw new ERROR_CTOR('Reflex behavior root mismatch.');
  }
  validateObjectRoles(manifestValue, objects);
  validateDeclaredReflexObjects(manifestValue, objects);
  validateReflexLogicalGraphV1(manifestValue, objects);
  return {
    valid: true,
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
    behaviorRoot: manifestValue.behaviorRoot,
    objects: objects.length,
    atoms: manifestValue.atomIds.length,
    bundles: manifestValue.bundleIds.length,
    projections: manifestValue.projectionIds.length,
  };
}

function hasOwn(target: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJECT_HAS_OWN, target, [key]);
}

function isAccessorDescriptor(desc: PropertyDescriptor): boolean {
  return hasOwn(desc, 'get') || hasOwn(desc, 'set');
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      return false;
    }
  }
  if (!ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
  } catch {
    return false;
  }
  try {
    new UINT8_ARRAY(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isBuiltInNonRecord(value: object): boolean {
  if (ARRAY_BUFFER_IS_VIEW(value)) {
    return true;
  }
  if (ERROR_IS_ERROR) {
    if (ERROR_IS_ERROR(value)) {
      return true;
    }
  } else if (NODE_IS_NATIVE_ERROR) {
    if (NODE_IS_NATIVE_ERROR(value)) {
      return true;
    }
  }
  if (NODE_IS_PROMISE && NODE_IS_PROMISE(value)) {
    return true;
  }
  if (NODE_IS_BOXED_PRIMITIVE) {
    if (NODE_IS_BOXED_PRIMITIVE(value)) {
      return true;
    }
  } else {
    try {
      REFLECT_APPLY(BOOLEAN_VALUE_OF, value, []);
      return true;
    } catch {
      // Not a boxed Boolean.
    }
    try {
      REFLECT_APPLY(NUMBER_VALUE_OF, value, []);
      return true;
    } catch {
      // Not a boxed Number.
    }
    try {
      REFLECT_APPLY(STRING_VALUE_OF, value, []);
      return true;
    } catch {
      // Not a boxed String.
    }
    try {
      REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
      return true;
    } catch {
      // Not a boxed Symbol.
    }
    try {
      REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
      return true;
    } catch {
      // Not a boxed BigInt.
    }
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    // Not a Date.
  }
  if (MAP_SIZE_GET) {
    try {
      REFLECT_APPLY(MAP_SIZE_GET, value, []);
      return true;
    } catch {
      // Not a Map.
    }
  }
  if (SET_SIZE_GET) {
    try {
      REFLECT_APPLY(SET_SIZE_GET, value, []);
      return true;
    } catch {
      // Not a Set.
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [BRAND_PROBE_KEY]);
    return true;
  } catch {
    // Not a WeakMap.
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [BRAND_PROBE_KEY]);
    return true;
  } catch {
    // Not a WeakSet.
  }
  if (REGEXP_SOURCE_GET) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE_GET, value, []);
      return true;
    } catch {
      // Not a RegExp.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // Not an ArrayBuffer.
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // Not a SharedArrayBuffer.
    }
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      // Not a TypedArray.
    }
  }
  return false;
}

function hasDisallowedPrototypeChain(target: object): boolean {
  let depth = 0;
  let proto: object | null = REFLECT_GET_PROTOTYPE_OF(target);
  while (proto !== null) {
    depth += 1;
    if (depth > MAX_PROTOTYPE_CHAIN_DEPTH) {
      return true;
    }
    if (
      NODE_IS_PROXY?.(proto) ||
      REFLECT_APPLY(SET_HAS, DISALLOWED_LIMIT_PROTOTYPES, [proto]) ||
      REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(proto, SYMBOL_TO_STRING_TAG) !==
        undefined
    ) {
      return true;
    }
    proto = REFLECT_GET_PROTOTYPE_OF(proto);
  }
  return false;
}

function snapshotAndResolveLimits(limits: unknown): ResolvedVerificationLimits {
  if (
    !limits ||
    typeof limits !== 'object' ||
    NODE_IS_PROXY?.(limits) ||
    REFLECT_APPLY(SET_HAS, DISALLOWED_LIMIT_PROTOTYPES, [limits])
  ) {
    throw new ERROR_CTOR(INVALID_LIMITS_ERROR);
  }
  const snapshot = OBJECT_CREATE(null) as Record<string, unknown>;
  let ownNames: string[] = [];
  let isInvalidLimits = false;
  try {
    if (
      ARRAY_IS_ARRAY(limits) ||
      OBJECT_GET_OWN_PROPERTY_SYMBOLS(limits).length > 0 ||
      hasDisallowedPrototypeChain(limits) ||
      isBuiltInNonRecord(limits) ||
      REFLECT_APPLY(OBJECT_TO_STRING, limits, []) !== '[object Object]'
    ) {
      isInvalidLimits = true;
    } else {
      ownNames = OBJECT_GET_OWN_PROPERTY_NAMES(limits);
    }
  } catch {
    throw new ERROR_CTOR(INVALID_LIMITS_ERROR);
  }
  if (isInvalidLimits) {
    throw new ERROR_CTOR(INVALID_LIMITS_ERROR);
  }
  for (let i = 0; i < ownNames.length; i += 1) {
    const key = ownNames[i];
    let desc: PropertyDescriptor | undefined;
    try {
      desc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(limits, key);
    } catch {
      throw new ERROR_CTOR(INVALID_LIMITS_ERROR);
    }
    if (!desc) {
      throw new ERROR_CTOR(INVALID_LIMITS_ERROR);
    }
    if (!REFLECT_APPLY(SET_HAS, ALLOWED_LIMIT_KEYS, [key])) {
      throw new ERROR_CTOR(`Unknown Reflex verification limit: ${key}.`);
    }
    if (isAccessorDescriptor(desc)) {
      throw new ERROR_CTOR(
        `Reflex verification limit ${key} must be a data property.`
      );
    }
    snapshot[key] = hasOwn(desc, 'value') ? desc.value : undefined;
  }

  return {
    maxObjects: resolveLimit(snapshot.maxObjects, 10_000, 'maxObjects'),
    maxAtoms: resolveLimit(snapshot.maxAtoms, 10_000, 'maxAtoms'),
    maxBundles: resolveLimit(snapshot.maxBundles, 2_000, 'maxBundles'),
    maxProjections: resolveLimit(
      snapshot.maxProjections,
      10_000,
      'maxProjections'
    ),
    maxObjectBytes: resolveLimit(
      snapshot.maxObjectBytes,
      1_048_576,
      'maxObjectBytes'
    ),
  };
}

function assertValidImageInput(value: unknown): void {
  if (!value || typeof value !== 'object' || NODE_IS_PROXY?.(value)) {
    throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
  }
  if (TYPED_ARRAY_TAG && TYPED_ARRAY_BUFFER) {
    let isUint8Array = false;
    let buffer: ArrayBufferLike | undefined;
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) === 'Uint8Array') {
        buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          value,
          []
        ) as ArrayBufferLike;
        isUint8Array = true;
      }
    } catch {
      // Not a Uint8Array.
    }
    if (isUint8Array) {
      if (isDetachedArrayBuffer(buffer)) {
        throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
      }
      return;
    }
  }

  if (ARRAY_BUFFER_BYTE_LENGTH) {
    let isArrayBuffer = false;
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      isArrayBuffer = true;
    } catch {
      // Not an ArrayBuffer.
    }
    if (isArrayBuffer) {
      if (isDetachedArrayBuffer(value)) {
        throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
      }
      return;
    }
  }

  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    let isSharedArrayBuffer = false;
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      isSharedArrayBuffer = true;
    } catch {
      // Not a SharedArrayBuffer.
    }
    if (isSharedArrayBuffer) {
      return;
    }
  }

  throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
}

function copyFixedByteView(
  buffer: ArrayBufferLike,
  byteOffset: number,
  byteLength: number
): Uint8Array {
  let view: Uint8Array;
  try {
    view = new UINT8_ARRAY(buffer, byteOffset, byteLength);
  } catch (error) {
    if (isDetachedArrayBuffer(buffer)) {
      throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
    }
    throw error;
  }
  const owned = new UINT8_ARRAY(byteLength);
  try {
    REFLECT_APPLY(UINT8_ARRAY_SET, owned, [view]);
  } catch (error) {
    if (isDetachedArrayBuffer(buffer)) {
      throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
    }
    throw error;
  }
  return owned;
}

function extractOwnedImageBytes(value: unknown): Uint8Array {
  if (!value || typeof value !== 'object' || NODE_IS_PROXY?.(value)) {
    throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
  }
  if (
    TYPED_ARRAY_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    let isUint8Array = false;
    let buffer: ArrayBufferLike | undefined;
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) === 'Uint8Array') {
        buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          value,
          []
        ) as ArrayBufferLike;
        isUint8Array = true;
      }
    } catch {
      // Not a Uint8Array.
    }
    if (isUint8Array && buffer) {
      if (isDetachedArrayBuffer(buffer)) {
        throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
      }
      const byteOffset = REFLECT_APPLY(
        TYPED_ARRAY_BYTE_OFFSET,
        value,
        []
      ) as number;
      const byteLength = REFLECT_APPLY(
        TYPED_ARRAY_BYTE_LENGTH,
        value,
        []
      ) as number;
      return copyFixedByteView(buffer, byteOffset, byteLength);
    }
  }

  if (ARRAY_BUFFER_BYTE_LENGTH) {
    let isArrayBuffer = false;
    let byteLength = 0;
    try {
      byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []) as number;
      isArrayBuffer = true;
    } catch {
      // Not an ArrayBuffer.
    }
    if (isArrayBuffer) {
      if (isDetachedArrayBuffer(value)) {
        throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
      }
      return copyFixedByteView(value as ArrayBuffer, 0, byteLength);
    }
  }

  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    let isSharedArrayBuffer = false;
    let byteLength = 0;
    try {
      byteLength = REFLECT_APPLY(
        SHARED_ARRAY_BUFFER_BYTE_LENGTH,
        value,
        []
      ) as number;
      isSharedArrayBuffer = true;
    } catch {
      // Not a SharedArrayBuffer.
    }
    if (isSharedArrayBuffer) {
      return copyFixedByteView(value as SharedArrayBuffer, 0, byteLength);
    }
  }

  throw new ERROR_CTOR(INVALID_IMAGE_INPUT_ERROR);
}

function ownMeta(object: KnowledgeObjectV1, key: string): unknown {
  if (!object || typeof object !== 'object') {
    return undefined;
  }
  const metaDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(object, 'meta');
  if (!metaDesc || isAccessorDescriptor(metaDesc)) {
    return undefined;
  }
  const meta = hasOwn(metaDesc, 'value') ? metaDesc.value : undefined;
  if (!meta || typeof meta !== 'object' || ARRAY_IS_ARRAY(meta)) {
    return undefined;
  }
  const desc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(meta, key);
  if (!desc || isAccessorDescriptor(desc)) {
    return undefined;
  }
  return hasOwn(desc, 'value') ? desc.value : undefined;
}

function resolveLimit(value: unknown, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'number' ||
    !NUMBER_IS_SAFE_INTEGER(value) ||
    value < 0 ||
    OBJECT_IS(value, -0)
  ) {
    throw new ERROR_CTOR(
      `Reflex verification limit ${name} must be a non-negative safe integer.`
    );
  }
  return value;
}

function validateObjectRoles(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const byId = new MAP_CTOR<string, KnowledgeObjectV1>();
  for (let i = 0; i < objects.length; i += 1) {
    const object = objects[i];
    REFLECT_APPLY(MAP_SET, byId, [object.id, object]);
  }
  for (let i = 0; i < manifest.atomIds.length; i += 1) {
    const object = REFLECT_APPLY(MAP_GET, byId, [manifest.atomIds[i]]) as
      KnowledgeObjectV1 | undefined;
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'atom'
    ) {
      throw new ERROR_CTOR('Reflex atom reference has an invalid object role.');
    }
  }
  for (let i = 0; i < manifest.bundleIds.length; i += 1) {
    const object = REFLECT_APPLY(MAP_GET, byId, [manifest.bundleIds[i]]) as
      KnowledgeObjectV1 | undefined;
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'bundle'
    ) {
      throw new ERROR_CTOR(
        'Reflex bundle reference has an invalid object role.'
      );
    }
  }
  for (let i = 0; i < manifest.projectionIds.length; i += 1) {
    const object = REFLECT_APPLY(MAP_GET, byId, [manifest.projectionIds[i]]) as
      KnowledgeObjectV1 | undefined;
    if (
      object?.kind !== 'chunk' ||
      ownMeta(object, 'reflex_role') !== 'projection'
    ) {
      throw new ERROR_CTOR(
        'Reflex projection reference has an invalid object role.'
      );
    }
  }
  for (let i = 0; i < manifest.sourceIds.length; i += 1) {
    const object = REFLECT_APPLY(MAP_GET, byId, [manifest.sourceIds[i]]) as
      KnowledgeObjectV1 | undefined;
    if (
      object?.kind !== 'source' ||
      ownMeta(object, 'reflex_role') !== 'evidence'
    ) {
      throw new ERROR_CTOR(
        'Reflex source reference has an invalid object role.'
      );
    }
  }
}

function validateDeclaredReflexObjects(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const atomIds = createStringSet(manifest.atomIds);
  const bundleIds = createStringSet(manifest.bundleIds);
  const projectionIds = createStringSet(manifest.projectionIds);
  const sourceIds = createStringSet(manifest.sourceIds);
  for (let i = 0; i < objects.length; i += 1) {
    const object = objects[i];
    const role = ownMeta(object, 'reflex_role');
    if (role === 'atom' && !REFLECT_APPLY(SET_HAS, atomIds, [object.id])) {
      throw new ERROR_CTOR('Reflex image contains an undeclared atom object.');
    }
    if (role === 'bundle' && !REFLECT_APPLY(SET_HAS, bundleIds, [object.id])) {
      throw new ERROR_CTOR(
        'Reflex image contains an undeclared bundle object.'
      );
    }
    if (
      role === 'projection' &&
      !REFLECT_APPLY(SET_HAS, projectionIds, [object.id])
    ) {
      throw new ERROR_CTOR(
        'Reflex image contains an undeclared projection object.'
      );
    }
    if (
      role === 'evidence' &&
      !REFLECT_APPLY(SET_HAS, sourceIds, [object.id])
    ) {
      throw new ERROR_CTOR(
        'Reflex image contains an undeclared evidence object.'
      );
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
  if (manifest.atomIds.length > maxAtoms) {
    throw new ERROR_CTOR('Reflex atom limit exceeded.');
  }
  if (manifest.bundleIds.length > maxBundles) {
    throw new ERROR_CTOR('Reflex bundle limit exceeded.');
  }
  if (manifest.projectionIds.length > maxProjections) {
    throw new ERROR_CTOR('Reflex projection limit exceeded.');
  }
  const referenceLists = [
    manifest.atomIds,
    manifest.bundleIds,
    manifest.projectionIds,
    manifest.sourceIds,
    manifest.profileIds,
    manifest.evaluationIds,
  ];
  for (let listIndex = 0; listIndex < referenceLists.length; listIndex += 1) {
    const list = referenceLists[listIndex];
    for (let i = 0; i < list.length; i += 1) {
      if (!REFLECT_APPLY(SET_HAS, objectIds, [list[i]])) {
        throw new ERROR_CTOR(
          'Reflex manifest contains a dangling object reference.'
        );
      }
    }
  }
  const seen = createStringSet([manifestId]);
  for (let listIndex = 0; listIndex < referenceLists.length; listIndex += 1) {
    const list = referenceLists[listIndex];
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (REFLECT_APPLY(SET_HAS, seen, [id])) {
        throw new ERROR_CTOR(
          'Reflex manifest contains overlapping object references.'
        );
      }
      REFLECT_APPLY(SET_ADD, seen, [id]);
    }
  }
}
