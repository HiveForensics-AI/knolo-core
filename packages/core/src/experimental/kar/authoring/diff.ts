import { prepareGraph, semanticRootOf } from '../graph.js';
import type { EvidenceBinding, Graph, Relation } from '../types.js';
import { compareText } from './model.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type CegDiff = {
  ok: true;
  semanticRoot: { before: string; after: string; changed: boolean };
  knowledgeRoot: { before: string; after: string; changed: boolean };
  nodes: { added: string[]; removed: string[] };
  relations: { added: Relation[]; removed: Relation[] };
  bindings: { added: EvidenceBinding[]; removed: EvidenceBinding[] };
  authority: Array<{ beforeId: string; afterId: string; nodeId: string; evidenceId: string; before: number | null; after: number | null }>;
  validity: Array<{ beforeId: string; afterId: string; nodeId: string; evidenceId: string; before: { validFrom: string | null; validUntil: string | null }; after: { validFrom: string | null; validUntil: string | null } }>;
  requirements: Array<{ beforeId: string; afterId: string; nodeId: string; evidenceId: string; before: string[]; after: string[] }>;
} | {
  ok: false;
  diagnostics: CegDiagnostic[];
};

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function sameStringArray(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function sameRelation(left: Relation, right: Relation): boolean {
  return (
    left.id === right.id &&
    left.from === right.from &&
    left.relation === right.relation &&
    left.to === right.to
  );
}

function sameBinding(left: EvidenceBinding, right: EvidenceBinding): boolean {
  return (
    left.id === right.id &&
    left.nodeId === right.nodeId &&
    left.evidenceId === right.evidenceId &&
    sameStringArray(left.requirements, right.requirements) &&
    (left.authority ?? null) === (right.authority ?? null) &&
    Boolean(left.unauthorized) === Boolean(right.unauthorized) &&
    (left.validFrom ?? null) === (right.validFrom ?? null) &&
    (left.validUntil ?? null) === (right.validUntil ?? null) &&
    (left.provenance ?? null) === (right.provenance ?? null)
  );
}

export function diffCegGraphs(beforeInput: unknown, afterInput: unknown): CegDiff {
  const before = graphOf(beforeInput);
  const after = graphOf(afterInput);
  if (!before || !after) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'graph', 'Both sides must be committed evidence graphs or sidecars.')] };
  }
  const beforeNodes = new Set(before.nodes.map((node) => node.id));
  const afterNodes = new Set(after.nodes.map((node) => node.id));
  const beforeRelations = new Map(before.relations.map((relation) => [relation.id, relation]));
  const afterRelations = new Map(after.relations.map((relation) => [relation.id, relation]));
  const beforeBindings = new Map(before.bindings.map((binding) => [binding.id, binding]));
  const afterBindings = new Map(after.bindings.map((binding) => [binding.id, binding]));
  const removedBindings = [...beforeBindings.values()].filter((binding) => {
    const other = afterBindings.get(binding.id);
    return !other || !sameBinding(binding, other);
  });
  const addedBindings = [...afterBindings.values()].filter((binding) => {
    const other = beforeBindings.get(binding.id);
    return !other || !sameBinding(other, binding);
  });
  const paired = pairBindings(removedBindings, addedBindings);
  const beforeSemanticRoot = semanticRootOf(before);
  const afterSemanticRoot = semanticRootOf(after);
  return {
    ok: true,
    semanticRoot: {
      before: beforeSemanticRoot,
      after: afterSemanticRoot,
      changed: beforeSemanticRoot !== afterSemanticRoot,
    },
    knowledgeRoot: {
      before: before.knowledgeRoot,
      after: after.knowledgeRoot,
      changed: before.knowledgeRoot !== after.knowledgeRoot,
    },
    nodes: {
      added: [...afterNodes].filter((id) => !beforeNodes.has(id)).sort(compareText),
      removed: [...beforeNodes].filter((id) => !afterNodes.has(id)).sort(compareText),
    },
    relations: {
      added: [...afterRelations.values()]
        .filter((relation) => {
          const other = beforeRelations.get(relation.id);
          return !other || !sameRelation(other, relation);
        })
        .sort((left, right) => compareText(left.id, right.id)),
      removed: [...beforeRelations.values()]
        .filter((relation) => {
          const other = afterRelations.get(relation.id);
          return !other || !sameRelation(relation, other);
        })
        .sort((left, right) => compareText(left.id, right.id)),
    },
    bindings: {
      added: addedBindings.sort((left, right) => compareText(left.id, right.id)),
      removed: removedBindings.sort((left, right) => compareText(left.id, right.id)),
    },
    authority: paired.authority,
    validity: paired.validity,
    requirements: paired.requirements,
  };
}

function pairBindings(removed: EvidenceBinding[], added: EvidenceBinding[]): Pick<Extract<CegDiff, { ok: true }>, 'authority' | 'validity' | 'requirements'> {
  const addedBySlot = bindingsBySlot(added);
  // A slot pairs only one-to-one. Two removed bindings and one added binding on
  // the same node and evidence are a merge, not a change of either binding.
  const removedBySlot = bindingsBySlot(removed);
  const authority: Extract<CegDiff, { ok: true }>['authority'] = [];
  const validity: Extract<CegDiff, { ok: true }>['validity'] = [];
  const requirements: Extract<CegDiff, { ok: true }>['requirements'] = [];
  for (const before of removed) {
    const key = slotKey(before);
    const candidates = addedBySlot.get(key) ?? [];
    if (candidates.length !== 1 || removedBySlot.get(key)?.length !== 1) continue;
    const after = candidates[0];
    if (!after) continue;
    if ((before.authority ?? null) !== (after.authority ?? null)) {
      authority.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: before.authority ?? null,
        after: after.authority ?? null,
      });
    }
    if ((before.validFrom ?? null) !== (after.validFrom ?? null) || (before.validUntil ?? null) !== (after.validUntil ?? null)) {
      validity.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: { validFrom: before.validFrom ?? null, validUntil: before.validUntil ?? null },
        after: { validFrom: after.validFrom ?? null, validUntil: after.validUntil ?? null },
      });
    }
    if (!sameStringArray(before.requirements, after.requirements)) {
      requirements.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: [...before.requirements],
        after: [...after.requirements],
      });
    }
  }
  return { authority, validity, requirements };
}

function slotKey(binding: EvidenceBinding): string {
  return JSON.stringify([binding.nodeId, binding.evidenceId]);
}

function bindingsBySlot(bindings: EvidenceBinding[]): Map<string, EvidenceBinding[]> {
  const bySlot = new Map<string, EvidenceBinding[]>();
  for (const binding of bindings) {
    const key = slotKey(binding);
    const list = bySlot.get(key) ?? [];
    list.push(binding);
    bySlot.set(key, list);
  }
  return bySlot;
}

function graphOf(value: unknown): Graph | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const hasGraph = hasOwn(record, 'graph');
  const prepared = prepareGraph(hasGraph ? record.graph : value);
  if (!prepared) return null;
  if (hasGraph && hasOwn(record, 'knowledgeRoot')) {
    if (typeof record.knowledgeRoot !== 'string' || record.knowledgeRoot !== prepared.knowledgeRoot) {
      return null;
    }
  }
  return prepared;
}
