import { resolveAnchor } from './anchor.js';
import { closeFrontiers } from './closure.js';
import { inspectCoverShape } from './cover.js';
import { validatePlan } from './plan.js';
import type { KarSession } from './session.js';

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
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function safeOwnField(
  value: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  if (!Object.prototype.hasOwnProperty.call(value, key)) {
    return { ok: true, value: undefined };
  }
  try {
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
  const len = value.length;
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) return null;
    if (!Object.prototype.hasOwnProperty.call(value, i)) return null;
    let item: unknown;
    try {
      item = value[i];
    } catch {
      return null;
    }
    if (value.length !== len) return null;
    out.push(item);
  }
  return value.length === len ? out : null;
}

function snapshotIndexMap(value: unknown): Map<string, Record<string, unknown>[]> | null {
  const entries = readRealMapEntries(value);
  if (!entries) return null;
  const out = new Map<string, Record<string, unknown>[]>();
  for (const [key, list] of entries) {
    if (typeof key !== 'string') return null;
    const items = snapshotDenseArray(list);
    if (!items) return null;
    const copied: Record<string, unknown>[] = [];
    for (const item of items) {
      if (!isPlainObject(item)) return null;
      copied.push(item);
    }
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
    const len = value.length;
    const copy: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len) return { ok: false };
        if (!Object.prototype.hasOwnProperty.call(value, i)) return { ok: false };
        let raw: unknown;
        try {
          raw = value[i];
        } catch {
          return { ok: false };
        }
        if (value.length !== len) return { ok: false };
        const child = snapshotPlanInput(raw, active, depth + 1);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      if (value.length !== len) return { ok: false };
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!isPlainObject(value)) return { ok: false };
  active.add(value);
  const copy: Record<string, unknown> = {};
  try {
    for (const key of Object.keys(value)) {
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
export function inspectKarComplexity(session: KarSession, planInput: unknown, proposition = ''): KarComplexity {
  if (!isPlainObject(session)) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const graphField = safeOwnField(session, 'graph');
  const textsField = safeOwnField(session, 'texts');
  const nodeByIdField = safeOwnField(session, 'nodeById');
  const indexesField = safeOwnField(session, 'indexes');
  if (!graphField.ok || !textsField.ok || !nodeByIdField.ok || !indexesField.ok) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const rawGraph = graphField.value;
  const rawIndexes = indexesField.value;
  if (!isPlainObject(rawGraph) || !isPlainObject(rawIndexes)) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const bindingsField = safeOwnField(rawGraph, 'bindings');
  const bindingsList = bindingsField.ok ? snapshotDenseArray(bindingsField.value) : null;
  if (!bindingsList) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const textEntries = readRealMapEntries(textsField.value);
  const nodeEntries = readRealMapEntries(nodeByIdField.value);
  if (!textEntries || !nodeEntries) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const safeTexts = new Map<string, string>();
  for (const [k, v] of textEntries) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
    }
    safeTexts.set(k, v);
  }
  const nodeIds = new Set<string>();
  for (const [k] of nodeEntries) {
    if (typeof k !== 'string') {
      return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
    }
    nodeIds.add(k);
  }
  const relField = safeOwnField(rawIndexes, 'relationsByFrom');
  const byNodeField = safeOwnField(rawIndexes, 'bindingsByNode');
  const byEvField = safeOwnField(rawIndexes, 'bindingsByEvidence');
  const relationsByFrom = relField.ok ? snapshotIndexMap(relField.value) : null;
  const bindingsByNode = byNodeField.ok ? snapshotIndexMap(byNodeField.value) : null;
  const bindingsByEvidence = byEvField.ok ? snapshotIndexMap(byEvField.value) : null;
  if (!relationsByFrom || !bindingsByNode || !bindingsByEvidence) {
    return unknown('KAR_GRAPH_INVALID', 'The KAR session is not valid, so cover cost was not estimated.');
  }
  const safeGraph = { ...rawGraph, bindings: bindingsList } as unknown as KarSession['graph'];
  const safeIndexes = {
    relationsByFrom,
    bindingsByNode,
    bindingsByEvidence,
  } as unknown as KarSession['indexes'];

  if (typeof proposition !== 'string' || !isPlainObject(planInput)) {
    return unknown('KAR_PLAN_INVALID', 'The plan is not valid, so cover cost was not estimated.');
  }
  const planSnap = snapshotPlanInput(planInput, new Set(), 0);
  if (!planSnap.ok) {
    return unknown('KAR_PLAN_INVALID', 'The plan is not valid, so cover cost was not estimated.');
  }
  const plan = validatePlan(planSnap.value);
  if (!plan) {
    return unknown('KAR_PLAN_INVALID', 'The plan is not valid, so cover cost was not estimated.');
  }
  if (plan.lexical) {
    for (const evidenceId of plan.lexical.evidenceIds) {
      if (!safeTexts.has(evidenceId)) {
        return unknown('KAR_GRAPH_NOT_BOUND', 'The plan lexical evidence is not bound to this knowledge image.');
      }
    }
  }
  const resolved = resolveAnchor(proposition, nodeIds, plan.anchor);
  const propositionNodes = resolved.commitment.nodes;
  if (plan.anchor.mode === 'supplied' && resolved.rejected) {
    return unknown('KAR_ANCHOR_REJECTED', 'The supplied anchor names a node outside the committed graph.');
  }
  const closed = closeFrontiers(safeGraph, plan, propositionNodes, safeIndexes);
  if (!closed.ok) {
    return {
      ...unknown('KAR_CLOSURE_BOUND_EXCEEDED', 'Closure exceeded a resource bound, so the cover pool was not estimated.'),
      risk: 'high',
    };
  }
  const shape = inspectCoverShape(plan, closed.admissions, safeTexts);
  const maxSize = Math.min(plan.cardinalityBound, shape.searchPool);
  const upper = combinationUpperBound(shape.searchPool, maxSize);
  let risk: KarComplexityRisk = 'low';
  if (upper.capped || upper.value > plan.bounds.maxCoverVisits || shape.distinctRequirementMasks >= 15) risk = 'high';
  else if (shape.distinctRequirementMasks >= 9 || upper.value > plan.bounds.maxCoverVisits / 4) risk = 'moderate';
  return {
    advisory: true,
    candidates: shape.candidates,
    distinctRequirementMasks: shape.distinctRequirementMasks,
    searchPool: shape.searchPool,
    cardinalityBound: plan.cardinalityBound,
    maxCoverVisits: plan.bounds.maxCoverVisits,
    estimatedCombinationUpperBound: upper.value,
    combinationBoundCapped: upper.capped,
    risk,
    code: null,
    note: 'This estimate does not run exact cover and does not change a KAR result. minimum-cover still returns SEARCH_BOUND_EXCEEDED with an empty set when the visit budget is exceeded.',
  };
}

function combinationUpperBound(pool: number, maxSize: number): { value: number; capped: boolean } {
  if (pool < 0 || maxSize < 0) return { value: 0, capped: false };
  const limit = Math.min(maxSize, pool);
  let term = 1;
  let sum = 1;
  for (let size = 1; size <= limit; size += 1) {
    term = (term * (pool - size + 1)) / size;
    sum += term;
    if (!Number.isFinite(sum) || sum > COMBINATION_CAP) return { value: COMBINATION_CAP, capped: true };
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
