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
const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const MAP_ENTRIES = Map.prototype.entries;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try { DATA_VIEW_BYTE_LENGTH.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function safeOwnField(
  value: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  if (!hasOwn(value, key)) {
    return { ok: true, value: undefined };
  }
  try {
    return { ok: true, value: value[key] };
  } catch {
    return { ok: false };
  }
}

function readRealMapEntries(value: unknown): Array<[unknown, unknown]> | null {
  if (!value || typeof value !== 'object' || !MAP_SIZE) return null;
  try {
    MAP_SIZE.call(value);
    return Array.from(MAP_ENTRIES.call(value));
  } catch {
    return null;
  }
}

const MAX_PLAN_SNAPSHOT_NODES = 25_000;

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  try {
    if (!Array.isArray(value)) return null;
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    if (len > 10_000 && Object.keys(value).length < len) return null;
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (value.length !== len) return null;
      if (!Object.prototype.hasOwnProperty.call(value, i)) return null;
      const item = value[i];
      if (value.length !== len) return null;
      out.push(item);
    }
    return value.length === len ? out : null;
  } catch {
    return null;
  }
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
  depth: number,
  budget: { remaining: number },
  verifiedPlain: WeakSet<object>
): { ok: true; value: unknown } | { ok: false } {
  if (budget.remaining <= 0) return { ok: false };
  budget.remaining -= 1;
  if (value === null || typeof value !== 'object') {
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) || Object.is(value, -0))
    ) {
      return { ok: false };
    }
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) return { ok: false };
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return { ok: false };
  }
  if (isArr) {
    active.add(value);
    const copy: unknown[] = [];
    try {
      const len = (value as unknown[]).length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > budget.remaining
      ) {
        return { ok: false };
      }
      if (len > 1_000 && Object.keys(value).length < len) {
        return { ok: false };
      }
      for (let i = 0; i < len; i += 1) {
        if ((value as unknown[]).length !== len) return { ok: false };
        if (!Object.prototype.hasOwnProperty.call(value, i)) return { ok: false };
        const raw = (value as unknown[])[i];
        if ((value as unknown[]).length !== len) return { ok: false };
        const child = snapshotPlanInput(raw, active, depth + 1, budget, verifiedPlain);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      if ((value as unknown[]).length !== len) return { ok: false };
    } catch {
      return { ok: false };
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!verifiedPlain.has(value)) {
    if (!isPlainObject(value)) return { ok: false };
    verifiedPlain.add(value);
  }
  active.add(value);
  const copy: Record<string, unknown> = {};
  try {
    const keys = Object.keys(value);
    if (keys.length > budget.remaining) return { ok: false };
    for (const key of keys) {
      const raw = (value as Record<string, unknown>)[key];
      const child = snapshotPlanInput(raw, active, depth + 1, budget, verifiedPlain);
      if (!child.ok) return child;
      const desc = Object.create(null) as PropertyDescriptor;
      desc.value = child.value;
      desc.enumerable = true;
      desc.writable = true;
      desc.configurable = true;
      Object.defineProperty(copy, key, desc);
    }
  } catch {
    return { ok: false };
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

  if (
    typeof proposition !== 'string' ||
    proposition.includes('\u0000') ||
    hasLoneSurrogate(proposition) ||
    !isPlainObject(planInput)
  ) {
    return unknown('KAR_PLAN_INVALID', 'The plan is not valid, so cover cost was not estimated.');
  }
  const planSnap = snapshotPlanInput(
    planInput,
    new Set(),
    0,
    { remaining: MAX_PLAN_SNAPSHOT_NODES },
    new WeakSet<object>()
  );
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
