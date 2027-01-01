import { prepareGraph, semanticRootOf } from '../graph.js';
import type { EvidenceBinding, Graph, Relation } from '../types.js';
import { compareText } from './model.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type CegDiff =
  | {
      ok: true;
      semanticRoot: { before: string; after: string; changed: boolean };
      knowledgeRoot: { before: string; after: string; changed: boolean };
      nodes: { added: string[]; removed: string[] };
      relations: { added: Relation[]; removed: Relation[] };
      bindings: { added: EvidenceBinding[]; removed: EvidenceBinding[] };
      authority: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: number | null;
        after: number | null;
      }>;
      validity: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: { validFrom: string | null; validUntil: string | null };
        after: { validFrom: string | null; validUntil: string | null };
      }>;
      requirements: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: string[];
        after: string[];
      }>;
    }
  | {
      ok: false;
      diagnostics: CegDiagnostic[];
    };

const MAX_GRAPH_DEPTH = 32;
const MAX_GRAPH_NODES = 500_000;

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
];

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, obj, [key]);
}

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    // Reject own Symbol.toStringTag without invoking tag getters so built-ins
    // such as prototype-stripped Error or arguments cannot spoof '[object Object]'
    // on Node 20/22 where Error.isError is unavailable (no structuredClone).
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeOwnPresentField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!hasOwn(record, key))
      return { ok: true, present: false, value: undefined };
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function snapshotPlainGraph(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: { count: number }
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_GRAPH_DEPTH) return { ok: false };
  budget.count += 1;
  if (budget.count > MAX_GRAPH_NODES) return { ok: false };
  if (Array.isArray(value)) {
    active.add(value);
    let len: number;
    try {
      len = value.length;
    } catch {
      active.delete(value);
      return { ok: false };
    }
    const copy: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        let raw: unknown;
        try {
          if (value.length !== len) return { ok: false };
          if (!hasOwn(value, i)) return { ok: false };
          raw = value[i];
          if (value.length !== len) return { ok: false };
        } catch {
          return { ok: false };
        }
        const child = snapshotPlainGraph(raw, active, depth + 1, budget);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      try {
        if (value.length !== len) return { ok: false };
      } catch {
        return { ok: false };
      }
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!isPlainObject(value)) return { ok: false };
  active.add(value);
  const copy = Object.create(null) as Record<string, unknown>;
  try {
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlainGraph(raw, active, depth + 1, budget);
      if (!child.ok) return child;
      Object.defineProperty(copy, key, {
        value: child.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  } finally {
    active.delete(value);
  }
  return { ok: true, value: copy };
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

export function diffCegGraphs(
  beforeInput: unknown,
  afterInput: unknown
): CegDiff {
  const before = graphOf(beforeInput);
  const after = graphOf(afterInput);
  if (!before || !after) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Both sides must be committed evidence graphs or sidecars.'
        ),
      ],
    };
  }
  const beforeNodes = new Set(before.nodes.map((node) => node.id));
  const afterNodes = new Set(after.nodes.map((node) => node.id));
  const beforeRelations = new Map(
    before.relations.map((relation) => [relation.id, relation])
  );
  const afterRelations = new Map(
    after.relations.map((relation) => [relation.id, relation])
  );
  const beforeBindings = new Map(
    before.bindings.map((binding) => [binding.id, binding])
  );
  const afterBindings = new Map(
    after.bindings.map((binding) => [binding.id, binding])
  );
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
      added: [...afterNodes]
        .filter((id) => !beforeNodes.has(id))
        .sort(compareText),
      removed: [...beforeNodes]
        .filter((id) => !afterNodes.has(id))
        .sort(compareText),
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
      added: addedBindings.sort((left, right) =>
        compareText(left.id, right.id)
      ),
      removed: removedBindings.sort((left, right) =>
        compareText(left.id, right.id)
      ),
    },
    authority: paired.authority,
    validity: paired.validity,
    requirements: paired.requirements,
  };
}

function pairBindings(
  removed: EvidenceBinding[],
  added: EvidenceBinding[]
): Pick<
  Extract<CegDiff, { ok: true }>,
  'authority' | 'validity' | 'requirements'
> {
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
    if (candidates.length !== 1 || removedBySlot.get(key)?.length !== 1)
      continue;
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
    if (
      (before.validFrom ?? null) !== (after.validFrom ?? null) ||
      (before.validUntil ?? null) !== (after.validUntil ?? null)
    ) {
      validity.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: {
          validFrom: before.validFrom ?? null,
          validUntil: before.validUntil ?? null,
        },
        after: {
          validFrom: after.validFrom ?? null,
          validUntil: after.validUntil ?? null,
        },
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

function bindingsBySlot(
  bindings: EvidenceBinding[]
): Map<string, EvidenceBinding[]> {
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
  if (!isPlainObject(value)) return null;
  const graphField = safeOwnPresentField(value, 'graph');
  if (!graphField.ok) return null;
  let candidate: unknown = value;
  let hasSidecarRoot = false;
  let sidecarRoot: unknown = undefined;
  if (graphField.present) {
    if (!isPlainObject(graphField.value)) return null;
    candidate = graphField.value;
    const rootField = safeOwnPresentField(value, 'knowledgeRoot');
    if (!rootField.ok) return null;
    hasSidecarRoot = rootField.present;
    sidecarRoot = rootField.value;
  }
  const snapped = snapshotPlainGraph(candidate, new Set(), 0, { count: 0 });
  if (!snapped.ok) return null;
  const prepared = prepareGraph(snapped.value);
  if (!prepared) return null;
  if (hasSidecarRoot) {
    if (
      typeof sidecarRoot !== 'string' ||
      sidecarRoot !== prepared.knowledgeRoot
    ) {
      return null;
    }
  }
  return prepared;
}
