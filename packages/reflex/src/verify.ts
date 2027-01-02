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
    throw new Error(
      'Invalid Reflex verification limits. limits must be a plain object.'
    );
  }
  const limitRecord = limits as Record<string, unknown>;
  const snappedLimits: Record<string, unknown> = Object.create(null);
  let limitKeys: string[];
  try {
    limitKeys = Object.keys(limitRecord);
  } catch {
    throw new Error(
      'Invalid Reflex verification limits. limits could not be read.'
    );
  }
  for (let i = 0; i < limitKeys.length; i += 1) {
    const key = limitKeys[i];
    if (!ALLOWED_LIMIT_KEYS.has(key)) {
      throw new Error(`Unknown Reflex verification limit: ${key}.`);
    }
    try {
      if (!HAS_OWN(limitRecord, key)) {
        throw new TypeError('limit key removed during read');
      }
      snappedLimits[key] = limitRecord[key];
    } catch {
      throw new Error(
        'Invalid Reflex verification limits. limits could not be read.'
      );
    }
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
    throw new Error(
      `Reflex object limit exceeded. Found ${image.objects.length} objects (limit ${maxObjects}).`
    );
  const oversized = image.objects.find(
    (object) => object.bytes.length > maxObjectBytes
  );
  if (oversized) {
    throw new Error(
      `Reflex object byte limit exceeded. Object ${shownId(oversized.id)} is ${oversized.bytes.length} bytes (limit ${maxObjectBytes}).`
    );
  }
  const objectIds = new Set(image.objects.map((object) => object.id));
  const manifests = image.objects.filter(
    (object) => ownMeta(object, 'reflex_role') === 'manifest'
  );
  if (manifests.length !== 1)
    throw new Error(
      `Reflex image must contain exactly one manifest. Found ${manifests.length} manifests.`
    );
  const manifestObject = manifests[0];
  if (manifestObject.kind !== 'metadata')
    throw new Error(
      `Reflex manifest object has an invalid kind. Manifest ${shownId(manifestObject.id)} has kind "${shownId(manifestObject.kind)}" (expected "metadata").`
    );
  const manifestSchema = ownMeta(manifestObject, 'reflex_schema');
  if (
    manifestSchema !== undefined &&
    manifestSchema !== REFLEX_SCHEMA_VERSIONS.manifest
  ) {
    throw new Error(
      `Reflex manifest schema metadata mismatch. Expected "${REFLEX_SCHEMA_VERSIONS.manifest}".`
    );
  }
  const manifestNamespace = ownMeta(manifestObject, 'reflex_namespace');
  if (
    manifestNamespace !== undefined &&
    (typeof manifestNamespace !== 'string' || !manifestNamespace.trim())
  ) {
    throw new Error(
      'Reflex manifest namespace metadata is invalid. reflex_namespace must be a non-empty string.'
    );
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
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const FN_TO_STRING = Function.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ARRAY_IS_ARRAY = Array.isArray;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const NOOP = (): void => {};
const SENTINEL_OBJ: object = {};

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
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
const TYPED_ARRAY_COPY_WITHIN = (
  TYPED_ARRAY_PROTO as {
    copyWithin?: (target: number, start: number, end?: number) => unknown;
  }
).copyWithin;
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

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const host = globalThis as {
      process?: { getBuiltinModule?: (id: string) => unknown };
    };
    const mod = host.process?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get, []],
  [Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get, []],
  [Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get, []],
  [WeakMap.prototype.has, [SENTINEL_OBJ]],
  [WeakSet.prototype.has, [SENTINEL_OBJ]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get, []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [SENTINEL_OBJ],
  ],
  [
    typeof DOMException === 'function'
      ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
      : undefined,
    [],
  ],
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [
    typeof Event === 'function'
      ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
      : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.DateTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.NumberFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.Collator?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.PluralRules?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.RelativeTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.ListFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Locale === 'function'
      ? Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'baseName')?.get
      : undefined,
    [],
  ],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return runProbes(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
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

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        HOST_UTIL_TYPES.isKeyObject?.(value) ||
        HOST_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    const isProxy = HOST_UTIL_TYPES.isProxy?.(value) === true;
    if (!isProxy && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value))
      return false;
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (!isProxy) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  if (WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value)) return false;
  if (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  ) {
    return true;
  }
  WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (OBJ_GET_PROTOTYPE_OF(proto) !== null) return false;
    if (HAS_OWN(proto, Symbol.toStringTag)) return false;
    if (Object.keys(proto).length !== 0) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (!ctorDesc || typeof ctorDesc.value !== 'function') return false;
    const ctor = ctorDesc.value as Function;
    if (ctor.name !== 'Object') return false;
    if (
      !/^function Object\(\) \{ \[native code\] \}$/.test(
        REFLECT_APPLY(FN_TO_STRING, ctor, [])
      )
    ) {
      return false;
    }
    const protoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (!protoDesc || protoDesc.configurable || protoDesc.value !== proto) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isPlainLimitsRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (hasBuiltinBrand(value)) return false;
  try {
    let proto: unknown = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (typeof proto !== 'object') return false;
      if (HAS_OWN(proto, Symbol.toStringTag)) return false;
      if (HAS_OWN(proto, 'constructor')) {
        if (!isCrossRealmObjectPrototype(proto)) return false;
        break;
      }
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
  } catch {
    return false;
  }
  return true;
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
        if (TYPED_ARRAY_COPY_WITHIN) {
          TYPED_ARRAY_COPY_WITHIN.call(value, 0, 0, 0);
        }
        const buffer = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
        if (isDetachedArrayBuffer(buffer)) return null;
        const offset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
        const length = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
        const view = new Uint8Array(buffer, offset, length);
        const copy = new Uint8Array(length);
        copy.set(view);
        return copy;
      }
    } catch {
      // Not a valid Uint8Array (or shrunk/detached resizable ArrayBuffer view).
      return null;
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const length = ARRAY_BUFFER_BYTE_LENGTH.call(value) as number;
      if (isDetachedArrayBuffer(value)) return null;
      const view = new Uint8Array(value as ArrayBuffer);
      const copy = new Uint8Array(length);
      copy.set(view);
      return copy;
    } catch {
      // Not an ArrayBuffer.
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const length = SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value) as number;
      const view = new Uint8Array(value as SharedArrayBuffer);
      const copy = new Uint8Array(length);
      copy.set(view);
      return copy;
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

function shownId(value: unknown): string {
  return typeof value === 'string' && /^[\w@.:/+-]{1,100}$/.test(value)
    ? value
    : '(unprintable)';
}

function validateObjectRoles(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const byId = new Map(objects.map((object) => [object.id, object]));
  for (let i = 0; i < manifest.atomIds.length; i += 1) {
    const id = manifest.atomIds[i];
    const object = byId.get(id);
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'atom'
    )
      throw new Error(
        `Reflex atom reference has an invalid object role. manifest.atomIds[${i}] (${shownId(id)}) must have kind "metadata" and reflex_role "atom".`
      );
  }
  for (let i = 0; i < manifest.bundleIds.length; i += 1) {
    const id = manifest.bundleIds[i];
    const object = byId.get(id);
    if (
      object?.kind !== 'metadata' ||
      ownMeta(object, 'reflex_role') !== 'bundle'
    )
      throw new Error(
        `Reflex bundle reference has an invalid object role. manifest.bundleIds[${i}] (${shownId(id)}) must have kind "metadata" and reflex_role "bundle".`
      );
  }
  for (let i = 0; i < manifest.projectionIds.length; i += 1) {
    const id = manifest.projectionIds[i];
    const object = byId.get(id);
    if (
      object?.kind !== 'chunk' ||
      ownMeta(object, 'reflex_role') !== 'projection'
    )
      throw new Error(
        `Reflex projection reference has an invalid object role. manifest.projectionIds[${i}] (${shownId(id)}) must have kind "chunk" and reflex_role "projection".`
      );
  }
  for (let i = 0; i < manifest.sourceIds.length; i += 1) {
    const id = manifest.sourceIds[i];
    const object = byId.get(id);
    if (
      object?.kind !== 'source' ||
      ownMeta(object, 'reflex_role') !== 'evidence'
    )
      throw new Error(
        `Reflex source reference has an invalid object role. manifest.sourceIds[${i}] (${shownId(id)}) must have kind "source" and reflex_role "evidence".`
      );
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
      throw new Error(
        `Reflex image contains an undeclared atom object. Object ${shownId(object.id)} is not listed in manifest.atomIds.`
      );
    }
    if (role === 'bundle' && !bundleIds.has(object.id)) {
      throw new Error(
        `Reflex image contains an undeclared bundle object. Object ${shownId(object.id)} is not listed in manifest.bundleIds.`
      );
    }
    if (role === 'projection' && !projectionIds.has(object.id)) {
      throw new Error(
        `Reflex image contains an undeclared projection object. Object ${shownId(object.id)} is not listed in manifest.projectionIds.`
      );
    }
    if (role === 'evidence' && !sourceIds.has(object.id)) {
      throw new Error(
        `Reflex image contains an undeclared evidence object. Object ${shownId(object.id)} is not listed in manifest.sourceIds.`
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
  if (manifest.atomIds.length > maxAtoms)
    throw new Error(
      `Reflex atom limit exceeded. Found ${manifest.atomIds.length} atoms (limit ${maxAtoms}).`
    );
  if (manifest.bundleIds.length > maxBundles)
    throw new Error(
      `Reflex bundle limit exceeded. Found ${manifest.bundleIds.length} bundles (limit ${maxBundles}).`
    );
  if (manifest.projectionIds.length > maxProjections)
    throw new Error(
      `Reflex projection limit exceeded. Found ${manifest.projectionIds.length} projections (limit ${maxProjections}).`
    );
  const referenceLists: Array<[string, readonly string[]]> = [
    ['atomIds', manifest.atomIds],
    ['bundleIds', manifest.bundleIds],
    ['projectionIds', manifest.projectionIds],
    ['sourceIds', manifest.sourceIds],
    ['profileIds', manifest.profileIds],
    ['evaluationIds', manifest.evaluationIds],
  ];
  for (const [field, ids] of referenceLists) {
    for (let i = 0; i < ids.length; i += 1) {
      if (!objectIds.has(ids[i])) {
        throw new Error(
          `Reflex manifest contains a dangling object reference. manifest.${field}[${i}] (${shownId(ids[i])}) is not in the image.`
        );
      }
    }
  }
  const seen = new Set<string>([manifestId]);
  for (const [field, ids] of referenceLists) {
    for (let i = 0; i < ids.length; i += 1) {
      if (seen.has(ids[i])) {
        throw new Error(
          `Reflex manifest contains overlapping object references. manifest.${field}[${i}] (${shownId(ids[i])}) is referenced more than once.`
        );
      }
      seen.add(ids[i]);
    }
  }
}
