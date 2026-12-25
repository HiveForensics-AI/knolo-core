import { decodeCanonicalCbor, type KnowledgeObjectV1 } from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  type ReflexBundleV1,
  type ReflexManifestV1,
  validateReflexAtomV1,
  validateReflexBundleV1,
} from './index.js';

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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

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
const arrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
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
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (typedArrayToStringTag.call(value) !== undefined) return true;
  } catch {}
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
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
  const objectsLength = objects.length;
  const byId = new Map<string, SnappedGraphObject>();
  for (let index = 0; index < objectsLength; index += 1) {
    if (!HAS_OWN(objects, index)) {
      throw new Error('Reflex objects must be a dense array of objects.');
    }
    const rawObject = objects[index];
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
    const meta: SnappedMeta | null = isPlainRecord(rawMeta)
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
  if (objects.length !== objectsLength) {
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
  const conflicts = new Map<string, Set<string>>();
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
    }
    requires.set(atomId, dependencies);
    conflicts.set(atomId, conflictSet);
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
  let hasAnyConflict = false;
  for (const conflictSet of conflicts.values()) {
    if (conflictSet.size > 0) {
      hasAnyConflict = true;
      break;
    }
  }
  if (hasAnyConflict) {
    for (const [startId, startAtom] of atoms) {
      const closure = new Set<string>([startId]);
      const queue = [startId];
      while (queue.length > 0) {
        const current = queue.pop()!;
        for (const dep of requires.get(current) ?? []) {
          if (!closure.has(dep)) {
            closure.add(dep);
            queue.push(dep);
          }
        }
      }
      for (const member of closure) {
        const memberConflicts = conflicts.get(member);
        if (!memberConflicts) continue;
        for (const target of memberConflicts) {
          if (closure.has(target)) {
            throw new Error(
              `Reflex atom transitively requires conflicting atoms: ${startAtom.key}`
            );
          }
        }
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
  return Object.prototype.hasOwnProperty.call(obj, key)
    ? (obj as Record<string, unknown>)[key]
    : undefined;
}

function snapshotIdArray(value: unknown, label: string): string[] {
  if (!safeIsArray(value)) {
    throw new Error('Reflex manifest must be an object with ID arrays.');
  }
  const length = value.length;
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!HAS_OWN(value, i)) {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
    const id = value[i];
    if (typeof id !== 'string' || !id) {
      throw new Error('Reflex manifest must be an object with ID arrays.');
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate Reflex ${label} ID: ${id}`);
    }
    seen.add(id);
    out.push(id);
  }
  if (value.length !== length) {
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
    buffer = typedArrayBuffer.call(value) as ArrayBufferLike;
    byteOffset = typedArrayByteOffset.call(value) as number;
    byteLength = typedArrayByteLength.call(value) as number;
  } catch {
    return null;
  }
  if (isDetachedArrayBuffer(buffer)) return null;
  try {
    return Uint8Array.prototype.slice.call(
      new Uint8Array(buffer, byteOffset, byteLength)
    );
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
