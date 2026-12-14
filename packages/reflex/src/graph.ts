import { decodeCanonicalCbor, type KnowledgeObjectV1 } from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  type ReflexBundleV1,
  type ReflexManifestV1,
  validateReflexAtomV1,
  validateReflexBundleV1,
} from './index.js';

/**
 * Validate every decoded Reflex relationship before runtime use. This is the
 * shared logical-graph gate for image verification and runtime mounting.
 */
export function validateReflexLogicalGraphV1(
  manifest: ReflexManifestV1,
  objects: KnowledgeObjectV1[]
): void {
  const byId = new Map(objects.map((object) => [object.id, object]));
  const manifestSourceIds = new Set(manifest.sourceIds);
  const atoms = new Map<string, ReflexAtomV1>();
  const idByKey = new Map<string, string>();
  for (const atomId of manifest.atomIds) {
    const object = byId.get(atomId);
    assertRole(object, 'metadata', 'atom');
    const atom = decodeCanonicalCbor(object.bytes);
    validateReflexAtomV1(atom);
    if (idByKey.has(atom.key))
      throw new Error(`Duplicate Reflex atom key: ${atom.key}`);
    if (object.meta.reflex_namespace !== atom.scope.namespace)
      throw new Error(`Reflex atom namespace metadata mismatch: ${atom.key}`);
    if (
      object.meta.reflex_type !== undefined &&
      object.meta.reflex_type !== atom.type
    )
      throw new Error(`Reflex atom type metadata mismatch: ${atom.key}`);
    if (
      object.meta.reflex_schema !== undefined &&
      object.meta.reflex_schema !== REFLEX_SCHEMA_VERSIONS.atom
    )
      throw new Error(`Reflex atom schema metadata mismatch: ${atom.key}`);
    for (const sourceId of atom.sourceIds) {
      if (!manifestSourceIds.has(sourceId))
        throw new Error(
          `Reflex atom references undeclared source: ${atom.key}`
        );
      const source = byId.get(sourceId);
      assertRole(source, 'source', 'evidence');
      if (source.meta.reflex_namespace !== atom.scope.namespace)
        throw new Error(`Reflex atom source namespace mismatch: ${atom.key}`);
    }
    atoms.set(atomId, atom);
    idByKey.set(atom.key, atomId);
  }

  const requires = new Map<string, string[]>();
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
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (atomId: string): void => {
    if (visiting.has(atomId)) throw new Error('Reflex atom dependency cycle.');
    if (visited.has(atomId)) return;
    visiting.add(atomId);
    for (const dependency of requires.get(atomId) ?? []) visit(dependency);
    visiting.delete(atomId);
    visited.add(atomId);
  };
  for (const atomId of atoms.keys()) visit(atomId);

  const bundleKeys = new Set<string>();
  for (const bundleId of manifest.bundleIds) {
    const object = byId.get(bundleId);
    assertRole(object, 'metadata', 'bundle');
    const bundle = decodeCanonicalCbor(object.bytes);
    validateReflexBundleV1(bundle);
    if (bundleKeys.has(bundle.key))
      throw new Error(`Duplicate Reflex bundle key: ${bundle.key}`);
    bundleKeys.add(bundle.key);
    if (object.meta.reflex_namespace !== bundle.namespace)
      throw new Error(
        `Reflex bundle namespace metadata mismatch: ${bundle.key}`
      );
    if (
      object.meta.reflex_schema !== undefined &&
      object.meta.reflex_schema !== REFLEX_SCHEMA_VERSIONS.bundle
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
  for (const projectionId of manifest.projectionIds) {
    const object = byId.get(projectionId);
    assertRole(object, 'chunk', 'projection');
    const atomId = object.meta.reflex_atom;
    if (typeof atomId !== 'string' || !atoms.has(atomId))
      throw new Error('Reflex projection references an unknown atom.');
    const targetAtom = atoms.get(atomId);
    if (object.meta.reflex_namespace !== targetAtom?.scope.namespace)
      throw new Error(
        `Reflex projection namespace mismatch: ${targetAtom?.key ?? atomId}`
      );
    try {
      utf8Decoder.decode(object.bytes);
    } catch {
      throw new Error('Reflex projection bytes must be valid UTF-8.');
    }
  }
}

function assertRole(
  object: KnowledgeObjectV1 | undefined,
  kind: string,
  role: string
): asserts object is KnowledgeObjectV1 {
  if (!object || object.kind !== kind || object.meta.reflex_role !== role)
    throw new Error(`Reflex object role is invalid: ${role}.`);
}
