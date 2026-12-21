import { resolveAnchor } from './anchor.js';
import { closeFrontiers } from './closure.js';
import { inspectCoverShape } from './cover.js';
import { validatePlan } from './plan.js';
import type { KarSession } from './session.js';
import type { EvidenceBinding, Frontier, Plan, Relation } from './types.js';

export type KarComplexityRisk = 'low' | 'moderate' | 'high' | 'unknown';

export type KarComplexity = {
  advisory: true;
  candidates: number | null;
  distinctRequirementMasks: number | null;
  searchPool: number | null;
  cardinalityBound: number | null;
  maxCoverVisits: number | null;
  estimatedCombinationUpperBound: number | null;
  combinationBoundCapped: boolean;
  risk: KarComplexityRisk;
  code: string | null;
  note: string;
};

const COMBINATION_CAP = 1e15;
const MAX_PLAN_DEPTH = 32;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeOwnField(
  value: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      return { ok: true, value: undefined };
    }
    return { ok: true, value: value[key] };
  } catch {
    return { ok: false };
  }
}

function readRealMapEntries(value: unknown): Array<[unknown, unknown]> | null {
  try {
    if (!(value instanceof Map)) return null;
    return Array.from(Map.prototype.entries.call(value));
  } catch {
    return null;
  }
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) return null;
  let len: number;
  try {
    len = value.length;
  } catch {
    return null;
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let item: unknown;
    try {
      if (value.length !== len) return null;
      if (!Object.prototype.hasOwnProperty.call(value, i)) return null;
      item = value[i];
      if (value.length !== len) return null;
    } catch {
      return null;
    }
    out.push(item);
  }
  try {
    return value.length === len ? out : null;
  } catch {
    return null;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function snapshotRelation(item: unknown): Relation | null {
  if (!isPlainObject(item)) return null;
  const idField = safeOwnField(item, 'id');
  const fromField = safeOwnField(item, 'from');
  const relationField = safeOwnField(item, 'relation');
  const toField = safeOwnField(item, 'to');
  if (!idField.ok || !fromField.ok || !relationField.ok || !toField.ok)
    return null;
  if (
    !isNonEmptyString(idField.value) ||
    !isNonEmptyString(fromField.value) ||
    !isNonEmptyString(relationField.value) ||
    !isNonEmptyString(toField.value)
  ) {
    return null;
  }
  return {
    id: idField.value,
    from: fromField.value,
    relation: relationField.value,
    to: toField.value,
  };
}

function snapshotBinding(item: unknown): EvidenceBinding | null {
  if (!isPlainObject(item)) return null;
  const idField = safeOwnField(item, 'id');
  const nodeIdField = safeOwnField(item, 'nodeId');
  const evidenceIdField = safeOwnField(item, 'evidenceId');
  const requirementsField = safeOwnField(item, 'requirements');
  const authorityField = safeOwnField(item, 'authority');
  const unauthorizedField = safeOwnField(item, 'unauthorized');
  const validFromField = safeOwnField(item, 'validFrom');
  const validUntilField = safeOwnField(item, 'validUntil');
  const provenanceField = safeOwnField(item, 'provenance');
  if (
    !idField.ok ||
    !nodeIdField.ok ||
    !evidenceIdField.ok ||
    !requirementsField.ok ||
    !authorityField.ok ||
    !unauthorizedField.ok ||
    !validFromField.ok ||
    !validUntilField.ok ||
    !provenanceField.ok
  ) {
    return null;
  }
  if (
    !isNonEmptyString(idField.value) ||
    !isNonEmptyString(nodeIdField.value) ||
    !isNonEmptyString(evidenceIdField.value)
  ) {
    return null;
  }
  const rawReqs = snapshotDenseArray(requirementsField.value);
  if (!rawReqs) return null;
  const requirements: string[] = [];
  for (const req of rawReqs) {
    if (typeof req !== 'string') return null;
    requirements.push(req);
  }
  const authority = authorityField.value;
  if (
    authority !== undefined &&
    (typeof authority !== 'number' ||
      !Number.isSafeInteger(authority) ||
      Object.is(authority, -0))
  ) {
    return null;
  }
  const unauthorized = unauthorizedField.value;
  if (unauthorized !== undefined && typeof unauthorized !== 'boolean')
    return null;
  const validFrom = validFromField.value;
  if (validFrom !== undefined && typeof validFrom !== 'string') return null;
  const validUntil = validUntilField.value;
  if (validUntil !== undefined && typeof validUntil !== 'string') return null;
  const provenance = provenanceField.value;
  if (provenance !== undefined && typeof provenance !== 'string') return null;

  const binding: EvidenceBinding = {
    id: idField.value,
    nodeId: nodeIdField.value,
    evidenceId: evidenceIdField.value,
    requirements,
  };
  if (authority !== undefined) binding.authority = authority;
  if (unauthorized !== undefined) binding.unauthorized = unauthorized;
  if (validFrom !== undefined) binding.validFrom = validFrom;
  if (validUntil !== undefined) binding.validUntil = validUntil;
  if (provenance !== undefined) binding.provenance = provenance;
  return binding;
}

function snapshotBindingList(value: unknown): EvidenceBinding[] | null {
  const items = snapshotDenseArray(value);
  if (!items) return null;
  const out: EvidenceBinding[] = [];
  for (const item of items) {
    const binding = snapshotBinding(item);
    if (!binding) return null;
    out.push(binding);
  }
  return out;
}

function snapshotRelationsIndex(
  value: unknown
): Map<string, Relation[]> | null {
  const entries = readRealMapEntries(value);
  if (!entries) return null;
  const out = new Map<string, Relation[]>();
  for (const [key, list] of entries) {
    if (typeof key !== 'string') return null;
    const items = snapshotDenseArray(list);
    if (!items) return null;
    const copied: Relation[] = [];
    for (const item of items) {
      const relation = snapshotRelation(item);
      if (!relation) return null;
      copied.push(relation);
    }
    out.set(key, copied);
  }
  return out;
}

function snapshotBindingsIndex(
  value: unknown
): Map<string, EvidenceBinding[]> | null {
  const entries = readRealMapEntries(value);
  if (!entries) return null;
  const out = new Map<string, EvidenceBinding[]>();
  for (const [key, list] of entries) {
    if (typeof key !== 'string') return null;
    const copied = snapshotBindingList(list);
    if (!copied) return null;
    out.set(key, copied);
  }
  return out;
}

function snapshotPlanInput(
  value: unknown,
  active: Set<object>,
  depth: number
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) return { ok: false };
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
          if (!Object.prototype.hasOwnProperty.call(value, i))
            return { ok: false };
          raw = value[i];
          if (value.length !== len) return { ok: false };
        } catch {
          return { ok: false };
        }
        const child = snapshotPlanInput(raw, active, depth + 1);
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
      const child = snapshotPlanInput(raw, active, depth + 1);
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

/**
 * Advisory exact-cover cost estimate.
 * It does not select evidence and it does not change later evaluations.
 */
export function inspectKarComplexity(
  session: KarSession,
  planInput: unknown,
  proposition = ''
): KarComplexity {
  if (!isPlainObject(session)) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const graphField = safeOwnField(session, 'graph');
  const textsField = safeOwnField(session, 'texts');
  const nodeByIdField = safeOwnField(session, 'nodeById');
  const indexesField = safeOwnField(session, 'indexes');
  if (
    !graphField.ok ||
    !textsField.ok ||
    !nodeByIdField.ok ||
    !indexesField.ok
  ) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const rawGraph = graphField.value;
  const rawIndexes = indexesField.value;
  if (!isPlainObject(rawGraph) || !isPlainObject(rawIndexes)) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const bindingsField = safeOwnField(rawGraph, 'bindings');
  const validatedBindings = bindingsField.ok
    ? snapshotBindingList(bindingsField.value)
    : null;
  if (!validatedBindings) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const textEntries = readRealMapEntries(textsField.value);
  const nodeEntries = readRealMapEntries(nodeByIdField.value);
  if (!textEntries || !nodeEntries) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const safeTexts = new Map<string, string>();
  for (const [k, v] of textEntries) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      return unknown(
        'KAR_GRAPH_INVALID',
        'The KAR session is not valid, so cover cost was not estimated.'
      );
    }
    safeTexts.set(k, v);
  }
  const nodeIds = new Set<string>();
  for (const [k] of nodeEntries) {
    if (typeof k !== 'string') {
      return unknown(
        'KAR_GRAPH_INVALID',
        'The KAR session is not valid, so cover cost was not estimated.'
      );
    }
    nodeIds.add(k);
  }
  const relField = safeOwnField(rawIndexes, 'relationsByFrom');
  const byNodeField = safeOwnField(rawIndexes, 'bindingsByNode');
  const byEvField = safeOwnField(rawIndexes, 'bindingsByEvidence');
  const relationsByFrom = relField.ok
    ? snapshotRelationsIndex(relField.value)
    : null;
  const bindingsByNode = byNodeField.ok
    ? snapshotBindingsIndex(byNodeField.value)
    : null;
  const bindingsByEvidence = byEvField.ok
    ? snapshotBindingsIndex(byEvField.value)
    : null;
  if (!relationsByFrom || !bindingsByNode || !bindingsByEvidence) {
    return unknown(
      'KAR_GRAPH_INVALID',
      'The KAR session is not valid, so cover cost was not estimated.'
    );
  }
  const safeGraph = {
    bindings: validatedBindings,
  } as unknown as KarSession['graph'];
  const safeIndexes = {
    relationsByFrom,
    bindingsByNode,
    bindingsByEvidence,
  } as unknown as KarSession['indexes'];

  if (typeof proposition !== 'string' || !isPlainObject(planInput)) {
    return unknown(
      'KAR_PLAN_INVALID',
      'The plan is not valid, so cover cost was not estimated.'
    );
  }
  const planSnap = snapshotPlanInput(planInput, new Set(), 0);
  if (!planSnap.ok) {
    return unknown(
      'KAR_PLAN_INVALID',
      'The plan is not valid, so cover cost was not estimated.'
    );
  }
  const plan = validatePlan(planSnap.value);
  if (!plan) {
    return unknown(
      'KAR_PLAN_INVALID',
      'The plan is not valid, so cover cost was not estimated.'
    );
  }
  const rawFrontierMap = (planSnap.value as Record<string, unknown>)
    .frontierMap as Record<string, Frontier>;
  const safeFrontierMap = Object.create(null) as Record<string, Frontier>;
  for (const key of Object.keys(rawFrontierMap)) {
    Object.defineProperty(safeFrontierMap, key, {
      value: rawFrontierMap[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const safePlan: Plan = { ...plan, frontierMap: safeFrontierMap };

  if (safePlan.lexical) {
    for (const evidenceId of safePlan.lexical.evidenceIds) {
      if (!safeTexts.has(evidenceId)) {
        return unknown(
          'KAR_GRAPH_NOT_BOUND',
          'The plan lexical evidence is not bound to this knowledge image.'
        );
      }
    }
  }
  const resolved = resolveAnchor(proposition, nodeIds, safePlan.anchor);
  const propositionNodes = resolved.commitment.nodes;
  if (safePlan.anchor.mode === 'supplied' && resolved.rejected) {
    return unknown(
      'KAR_ANCHOR_REJECTED',
      'The supplied anchor names a node outside the committed graph.'
    );
  }
  const closed = closeFrontiers(
    safeGraph,
    safePlan,
    propositionNodes,
    safeIndexes
  );
  if (!closed.ok) {
    return {
      ...unknown(
        'KAR_CLOSURE_BOUND_EXCEEDED',
        'Closure exceeded a resource bound, so the cover pool was not estimated.'
      ),
      risk: 'high',
    };
  }
  const shape = inspectCoverShape(safePlan, closed.admissions, safeTexts);
  const maxSize = Math.min(safePlan.cardinalityBound, shape.searchPool);
  const upper = combinationUpperBound(shape.searchPool, maxSize);
  let risk: KarComplexityRisk = 'low';
  if (
    upper.capped ||
    upper.value > safePlan.bounds.maxCoverVisits ||
    shape.distinctRequirementMasks >= 15
  )
    risk = 'high';
  else if (
    shape.distinctRequirementMasks >= 9 ||
    upper.value > safePlan.bounds.maxCoverVisits / 4
  )
    risk = 'moderate';
  return {
    advisory: true,
    candidates: shape.candidates,
    distinctRequirementMasks: shape.distinctRequirementMasks,
    searchPool: shape.searchPool,
    cardinalityBound: safePlan.cardinalityBound,
    maxCoverVisits: safePlan.bounds.maxCoverVisits,
    estimatedCombinationUpperBound: upper.value,
    combinationBoundCapped: upper.capped,
    risk,
    code: null,
    note: 'This estimate does not run exact cover and does not change a KAR result. minimum-cover still returns SEARCH_BOUND_EXCEEDED with an empty set when the visit budget is exceeded.',
  };
}

function combinationUpperBound(
  pool: number,
  maxSize: number
): { value: number; capped: boolean } {
  if (pool < 0 || maxSize < 0) return { value: 0, capped: false };
  const limit = Math.min(maxSize, pool);
  let term = 1;
  let sum = 1;
  for (let size = 1; size <= limit; size += 1) {
    term = (term * (pool - size + 1)) / size;
    sum += term;
    if (!Number.isFinite(sum) || sum > COMBINATION_CAP)
      return { value: COMBINATION_CAP, capped: true };
  }
  return { value: Math.round(sum), capped: false };
}

function unknown(code: string, note: string): KarComplexity {
  return {
    advisory: true,
    candidates: null,
    distinctRequirementMasks: null,
    searchPool: null,
    cardinalityBound: null,
    maxCoverVisits: null,
    estimatedCombinationUpperBound: null,
    combinationBoundCapped: false,
    risk: 'unknown',
    code,
    note,
  };
}
