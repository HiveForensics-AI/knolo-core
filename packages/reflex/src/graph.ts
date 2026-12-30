import { decodeCanonicalCbor, type KnowledgeObjectV1 } from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  type ReflexBundleV1,
  type ReflexManifestV1,
  validateReflexAtomV1,
  validateReflexBundleV1,
} from './index.js';

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayToStringTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)!.get!;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)!.get!;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)!.get!;
const typedArrayCopyWithin = typedArrayPrototype.copyWithin;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isArrayBufferView(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const MAP_ITER_NEXT = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const GEN_RETURN = OBJ_GET_PROTO((function* () {})()).return;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function getNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util');
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // Pure-JS fallback for Node 20 or non-Node runtimes.
  }
  return undefined;
}

const NODE_UTIL_TYPES = getNodeUtilTypes();

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
];

const SYMBOL_WEB_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_VALUE_OF, []],
  [REGEXP_EXEC, ['']],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [WEAKMAP_HAS, [SENTINEL_OBJ]],
  [WEAKSET_HAS, [SENTINEL_OBJ]],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [DATA_VIEW_BYTE_LENGTH, []],
  [BOOL_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [STRING_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
  [protoGetter('DOMException', 'name'), []],
];

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (NODE_UTIL_TYPES) {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isArrayBufferView(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isExternal(value)
      ) {
        return true;
      }
    } else if (ArrayBuffer.isView(value)) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (!NODE_UTIL_TYPES) {
    try {
      const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as {
        catch?: (fn: () => void) => void;
      };
      if (derived && typeof derived.catch === 'function') {
        derived.catch(NOOP);
      }
      return true;
    } catch {
      /* not a Promise */
    }
    for (const [probe, args] of FALLBACK_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  let hasOwnSymbols = false;
  try {
    hasOwnSymbols = Object.getOwnPropertySymbols(value).length > 0;
  } catch {
    return true;
  }
  if (hasOwnSymbols) {
    for (const [probe, args] of SYMBOL_WEB_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isPlainMetaRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    let proto: unknown = OBJ_GET_PROTO(value);
    let depth = 0;
    while (proto !== null && proto !== Object.prototype) {
      depth += 1;
      if (depth > 8) return false;
      if (
        typeof proto !== 'object' ||
        ARRAY_IS_ARRAY(proto) ||
        hasBuiltinBrand(proto) ||
        REFLECT_APPLY(HAS_OWN, proto, ['constructor'])
      ) {
        return false;
      }
      proto = OBJ_GET_PROTO(proto);
    }
    return true;
  } catch {
    return false;
  }
}

const MAX_GRAPH_ARRAY_LENGTH = 100_000;

type SnappedMeta = {
  reflex_role?: unknown;
  reflex_namespace?: unknown;
  reflex_type?: unknown;
  reflex_schema?: unknown;
  reflex_atom?: unknown;
};

type SnappedGraphObject = {
  id: string;
  kind: unknown;
  bytes: Uint8Array | null;
  bytesValid: boolean;
  meta: SnappedMeta | null;
};

/**
 * Validate every decoded Reflex relationship before runtime use. This is the
 * shared logical-graph gate for image verification and runtime mounting.
 */
export function validateReflexLogicalGraphV1(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  if (!isPlainRecord(manifest)) {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  const atomIds = snapshotIdArray(ownField(manifest, 'atomIds'), 'atom');
  const bundleIds = snapshotIdArray(ownField(manifest, 'bundleIds'), 'bundle');
  const projectionIds = snapshotIdArray(
    ownField(manifest, 'projectionIds'),
    'projection'
  );
  const sourceIds = snapshotIdArray(ownField(manifest, 'sourceIds'), 'source');

  if (!safeIsArray(objects)) {
    throw new Error('Reflex objects must be a dense array of objects.');
  }
  let objectsLength: number;
  try {
    objectsLength = objects.length;
  } catch {
    throw new Error('Reflex objects must be a dense array of objects.');
  }
  if (
    typeof objectsLength !== 'number' ||
    !Number.isSafeInteger(objectsLength) ||
    Object.is(objectsLength, -0) ||
    objectsLength < 0 ||
    objectsLength > MAX_GRAPH_ARRAY_LENGTH
  ) {
    throw new Error('Reflex objects must be a dense array of objects.');
  }
  if (objectsLength > 0) {
    let hasEnds = false;
    try {
      hasEnds =
        REFLECT_APPLY(HAS_OWN, objects, [0]) &&
        REFLECT_APPLY(HAS_OWN, objects, [objectsLength - 1]);
    } catch {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
    if (!hasEnds) {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
  }
  const byId = new Map<string, SnappedGraphObject>();
  for (let index = 0; index < objectsLength; index += 1) {
    let rawObject: unknown;
    try {
      if (!REFLECT_APPLY(HAS_OWN, objects, [index])) {
        throw new Error('Reflex objects must be a dense array of objects.');
      }
      rawObject = objects[index];
    } catch {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
    if (!isPlainRecord(rawObject)) {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
    const id = ownField(rawObject, 'id');
    if (typeof id !== 'string' || !id) {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
    if (byId.has(id)) {
      throw new Error(`Duplicate Reflex object ID: ${id}`);
    }
    const kind = ownField(rawObject, 'kind');
    const rawBytes = ownField(rawObject, 'bytes');
    let bytes: Uint8Array | null = null;
    let bytesValid = false;
    if (rawBytes !== undefined) {
      bytes = copyNonDetachedBytes(rawBytes);
      bytesValid = bytes !== null;
    }
    const rawMeta = ownField(rawObject, 'meta');
    const meta: SnappedMeta | null = isPlainMetaRecord(rawMeta)
      ? {
          reflex_role: ownField(rawMeta, 'reflex_role'),
          reflex_namespace: ownField(rawMeta, 'reflex_namespace'),
          reflex_type: ownField(rawMeta, 'reflex_type'),
          reflex_schema: ownField(rawMeta, 'reflex_schema'),
          reflex_atom: ownField(rawMeta, 'reflex_atom'),
        }
      : null;
    byId.set(id, { id, kind, bytes, bytesValid, meta });
  }
  let objectsEndLength: number;
  try {
    objectsEndLength = objects.length;
  } catch {
    throw new Error('Reflex objects must be a dense array of objects.');
  }
  if (!Object.is(objectsEndLength, objectsLength)) {
    throw new Error('Reflex objects must be a dense array of objects.');
  }
  const manifestSourceIds = new Set(sourceIds);
  const atoms = new Map<string, ReflexAtomV1>();
  const idByKey = new Map<string, string>();
  for (const atomId of atomIds) {
    const object = byId.get(atomId);
    assertRole(object, 'metadata', 'atom');
    const atom = decodeCanonicalCbor(requireBytes(object));
    validateReflexAtomV1(atom);
    if (idByKey.has(atom.key))
      throw new Error(`Duplicate Reflex atom key: ${atom.key}`);
    if (object.meta?.reflex_namespace !== atom.scope.namespace)
      throw new Error(`Reflex atom namespace metadata mismatch: ${atom.key}`);
    const atomMetaType = object.meta?.reflex_type;
    if (atomMetaType !== undefined && atomMetaType !== atom.type)
      throw new Error(`Reflex atom type metadata mismatch: ${atom.key}`);
    const atomMetaSchema = object.meta?.reflex_schema;
    if (
      atomMetaSchema !== undefined &&
      atomMetaSchema !== REFLEX_SCHEMA_VERSIONS.atom
    )
      throw new Error(`Reflex atom schema metadata mismatch: ${atom.key}`);
    for (const sourceId of atom.sourceIds) {
      if (!manifestSourceIds.has(sourceId))
        throw new Error(
          `Reflex atom references undeclared source: ${atom.key}`
        );
      const source = byId.get(sourceId);
      assertRole(source, 'source', 'evidence');
      if (source.meta?.reflex_namespace !== atom.scope.namespace)
        throw new Error(`Reflex atom source namespace mismatch: ${atom.key}`);
    }
    atoms.set(atomId, atom);
    idByKey.set(atom.key, atomId);
  }

  const requires = new Map<string, string[]>();
  const conflictGraph = new Map<string, Set<string>>();
  const addConflictEdge = (left: string, right: string): void => {
    let leftSet = conflictGraph.get(left);
    if (!leftSet) {
      leftSet = new Set<string>();
      conflictGraph.set(left, leftSet);
    }
    leftSet.add(right);
    let rightSet = conflictGraph.get(right);
    if (!rightSet) {
      rightSet = new Set<string>();
      conflictGraph.set(right, rightSet);
    }
    rightSet.add(left);
  };
  const resolveAtomRelation = (
    owner: ReflexAtomV1,
    relation: string
  ): string => {
    const relationId = atoms.has(relation) ? relation : idByKey.get(relation);
    if (!relationId)
      throw new Error(`Reflex atom references missing relation: ${owner.key}`);
    if (atoms.get(relationId)?.scope.namespace !== owner.scope.namespace)
      throw new Error(`Reflex atom relation namespace mismatch: ${owner.key}`);
    return relationId;
  };
  for (const [atomId, atom] of atoms) {
    const dependencies: string[] = [];
    const dependencySet = new Set<string>();
    for (const dependency of atom.requires) {
      const targetId = resolveAtomRelation(atom, dependency);
      if (dependencySet.has(targetId)) {
        throw new Error(`Duplicate Reflex atom dependency: ${atom.key}`);
      }
      dependencySet.add(targetId);
      dependencies.push(targetId);
    }
    const conflictSet = new Set<string>();
    for (const conflict of atom.conflicts) {
      const targetId = resolveAtomRelation(atom, conflict);
      if (targetId === atomId) {
        throw new Error(`Reflex atom cannot conflict with itself: ${atom.key}`);
      }
      if (conflictSet.has(targetId)) {
        throw new Error(`Duplicate Reflex atom conflict: ${atom.key}`);
      }
      if (dependencySet.has(targetId)) {
        throw new Error(
          `Reflex atom requires and conflicts with the same atom: ${atom.key}`
        );
      }
      conflictSet.add(targetId);
      addConflictEdge(atomId, targetId);
    }
    requires.set(atomId, dependencies);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  for (const startId of atoms.keys()) {
    if (visited.has(startId)) continue;
    const stack: Array<{ id: string; nextIndex: number }> = [
      { id: startId, nextIndex: 0 },
    ];
    visiting.add(startId);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const deps = requires.get(frame.id) ?? [];
      if (frame.nextIndex < deps.length) {
        const dependency = deps[frame.nextIndex];
        frame.nextIndex += 1;
        if (visiting.has(dependency)) {
          throw new Error('Reflex atom dependency cycle.');
        }
        if (!visited.has(dependency)) {
          visiting.add(dependency);
          stack.push({ id: dependency, nextIndex: 0 });
        }
      } else {
        visiting.delete(frame.id);
        visited.add(frame.id);
        stack.pop();
      }
    }
  }

  const closureCache = new Map<string, Set<string>>();
  const requiredClosureOf = (startId: string): Set<string> => {
    const cached = closureCache.get(startId);
    if (cached) return cached;
    const closure = new Set<string>([startId]);
    const queue = [startId];
    for (let i = 0; i < queue.length; i += 1) {
      const current = queue[i];
      for (const dep of requires.get(current) ?? []) {
        if (!closure.has(dep)) {
          closure.add(dep);
          queue.push(dep);
        }
      }
    }
    closureCache.set(startId, closure);
    return closure;
  };
  const hasInternalConflict = (atomSet: Set<string>): boolean => {
    for (const id of atomSet) {
      const conflicts = conflictGraph.get(id);
      if (!conflicts) continue;
      for (const target of conflicts) {
        if (atomSet.has(target)) return true;
      }
    }
    return false;
  };
  if (conflictGraph.size > 0) {
    for (const [atomId, atom] of atoms) {
      if (hasInternalConflict(requiredClosureOf(atomId))) {
        throw new Error(
          `Reflex atom has conflicting required dependencies: ${atom.key}`
        );
      }
    }
  }

  const bundleKeys = new Set<string>();
  for (const bundleId of bundleIds) {
    const object = byId.get(bundleId);
    assertRole(object, 'metadata', 'bundle');
    const bundle = decodeCanonicalCbor(requireBytes(object));
    validateReflexBundleV1(bundle);
    if (bundleKeys.has(bundle.key))
      throw new Error(`Duplicate Reflex bundle key: ${bundle.key}`);
    bundleKeys.add(bundle.key);
    if (object.meta?.reflex_namespace !== bundle.namespace)
      throw new Error(
        `Reflex bundle namespace metadata mismatch: ${bundle.key}`
      );
    const bundleMetaSchema = object.meta?.reflex_schema;
    if (
      bundleMetaSchema !== undefined &&
      bundleMetaSchema !== REFLEX_SCHEMA_VERSIONS.bundle
    )
      throw new Error(`Reflex bundle schema metadata mismatch: ${bundle.key}`);
    for (const atomId of [
      ...(bundle.requiredAtomIds ?? bundle.atomIds ?? []),
      ...(bundle.triggerAtomIds ?? []),
      ...(bundle.optionalAtomIds ?? []),
    ]) {
      if (!atoms.has(atomId))
        throw new Error(`Reflex bundle references missing atom: ${bundle.key}`);
      if (atoms.get(atomId)?.scope.namespace !== bundle.namespace)
        throw new Error(`Reflex bundle atom namespace mismatch: ${bundle.key}`);
    }
  }
  const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
  for (const projectionId of projectionIds) {
    const object = byId.get(projectionId);
    assertRole(object, 'chunk', 'projection');
    const atomId = object.meta?.reflex_atom;
    if (typeof atomId !== 'string' || !atoms.has(atomId))
      throw new Error('Reflex projection references an unknown atom.');
    const targetAtom = atoms.get(atomId);
    if (object.meta?.reflex_namespace !== targetAtom?.scope.namespace)
      throw new Error(
        `Reflex projection namespace mismatch: ${targetAtom?.key ?? atomId}`
      );
    try {
      utf8Decoder.decode(requireBytes(object));
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === 'Reflex object bytes must be a Uint8Array.'
      ) {
        throw err;
      }
      throw new Error('Reflex projection bytes must be valid UTF-8.');
    }
  }
}

function ownField(obj: object, key: string): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key])
      ? (obj as Record<string, unknown>)[key]
      : undefined;
  } catch {
    throw new Error(`Reflex field could not be read: ${key}.`);
  }
}

function snapshotIdArray(value: unknown, label: string): string[] {
  if (!safeIsArray(value)) {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  let length: number;
  try {
    length = value.length;
  } catch {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    Object.is(length, -0) ||
    length < 0 ||
    length > MAX_GRAPH_ARRAY_LENGTH
  ) {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  if (length > 0) {
    let hasEnds = false;
    try {
      hasEnds =
        REFLECT_APPLY(HAS_OWN, value, [0]) &&
        REFLECT_APPLY(HAS_OWN, value, [length - 1]);
    } catch {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
    if (!hasEnds) {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < length; i += 1) {
    let id: unknown;
    try {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
        throw new Error('Reflex manifest must be an object with ID arrays.');
      }
      id = value[i];
    } catch {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
    if (typeof id !== 'string' || !id) {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate Reflex ${label} ID: ${id}`);
    }
    seen.add(id);
    out.push(id);
  }
  let endLength: number;
  try {
    endLength = value.length;
  } catch {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  if (!Object.is(endLength, length)) {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  return out;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (arrayBufferDetached) {
    try {
      return arrayBufferDetached.call(buffer) === true;
    } catch {
      return false;
    }
  }
  return false;
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  let tag: unknown;
  try {
    tag = typedArrayToStringTag.call(value);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') return null;
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    if (typeof typedArrayCopyWithin === 'function') {
      typedArrayCopyWithin.call(value, 0, 0, 0);
    }
    buffer = typedArrayBuffer.call(value) as ArrayBufferLike;
    byteOffset = typedArrayByteOffset.call(value) as number;
    byteLength = typedArrayByteLength.call(value) as number;
  } catch {
    return null;
  }
  if (isDetachedArrayBuffer(buffer)) return null;
  try {
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    out.set(view);
    return out;
  } catch {
    return null;
  }
}

function requireBytes(object: SnappedGraphObject): Uint8Array {
  if (!object.bytesValid || !object.bytes) {
    throw new Error('Reflex object bytes must be a Uint8Array.');
  }
  return object.bytes;
}

function assertRole(
  object: SnappedGraphObject | undefined,
  kind: string,
  role: string
): asserts object is SnappedGraphObject {
  if (!object || object.kind !== kind || object.meta?.reflex_role !== role)
    throw new Error(`Reflex object role is invalid: ${role}.`);
}
