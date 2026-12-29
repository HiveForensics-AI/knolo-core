import { digest } from './canonicalize.js';
import {
  FRONTIERS,
  emptyFrontiers,
  type EvidenceBinding,
  type Frontier,
  type Graph,
  type PathStep,
  type Plan,
  type Witness,
} from './types.js';

export type ClosureOutcome =
  | { ok: true; frontiers: Record<Frontier, string[]>; witnesses: Witness[]; admissions: Admission[]; edges: number }
  | { ok: false; edges: number };

export type Admission = {
  evidenceId: string;
  frontier: Frontier;
  applicable: boolean;
  requirements: string[];
};

type State = {
  nodeId: string;
  frontier: string;
  depth: number;
  anchorId: string;
  path: PathStep[];
};

function applicable(binding: EvidenceBinding, plan: Plan): boolean {
  if (binding.unauthorized) return false;
  if (plan.minAuthority !== null) {
    if (binding.authority === undefined || binding.authority < plan.minAuthority) return false;
  }
  if (binding.validFrom !== undefined && plan.asOf < binding.validFrom) return false;
  if (binding.validUntil !== undefined && plan.asOf >= binding.validUntil) return false;
  return true;
}

function stateOrder(a: State, b: State): number {
  if (a.frontier !== b.frontier) return a.frontier < b.frontier ? -1 : 1;
  return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function hasExoticBuiltinBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch {}
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {}
  try { REFLECT_APPLY(BOXED_BOOLEAN_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_NUMBER_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_STRING_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_SYMBOL_VALUE_OF, value, []); return true; } catch {}
  if (BOXED_BIGINT_VALUE_OF) {
    try { REFLECT_APPLY(BOXED_BIGINT_VALUE_OF, value, []); return true; } catch {}
  }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch {
      return true;
    }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch {}
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]); return true; } catch {}
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function isNonNegSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0
  );
}

/**
 * Breadth-first closure over (node, frontier) states.
 * The arriving relation replaces the frontier. The first time a state is
 * reached is the canonical witness, because each layer is expanded in order.
 */
export function closeFrontiers(graph: Graph, plan: Plan, anchors: readonly string[]): ClosureOutcome {
  let maxEvidenceBindings: number;
  let maxAnchorNodes: number;
  let maxClosureNodes: number;
  let maxClosureEdges: number;
  let maxFrontierEvidence: number;
  let depth: number;
  const frontierMapSnapshot = new Map<string, Frontier>();
  const graphBindings: EvidenceBinding[] = [];
  const graphRelations: Graph['relations'] = [];
  const uniqueAnchors: string[] = [];
  let lexicalSnapshot: { frontier: Frontier; evidenceIds: string[] } | null = null;
  let planForApplicable: Plan;
  try {
    if (!isPlainRecord(graph) || !isPlainRecord(plan) || !ARRAY_IS_ARRAY(anchors)) {
      return { ok: false, edges: 0 };
    }
    const rawBounds = ownProp(plan, 'bounds');
    const rawFrontierMap = ownProp(plan, 'frontierMap');
    const rawBindings = ownProp(graph, 'bindings');
    const rawRelations = ownProp(graph, 'relations');
    const rawDepth = ownProp(plan, 'depth');
    const rawLexical = ownProp(plan, 'lexical');
    const rawAsOf = ownProp(plan, 'asOf');
    const rawMinAuthority = ownProp(plan, 'minAuthority');
    if (
      !isPlainRecord(rawBounds) ||
      !isPlainRecord(rawFrontierMap) ||
      !ARRAY_IS_ARRAY(rawBindings) ||
      !ARRAY_IS_ARRAY(rawRelations)
    ) {
      return { ok: false, edges: 0 };
    }
    const bMaxEvidenceBindings = ownProp(rawBounds, 'maxEvidenceBindings');
    const bMaxAnchorNodes = ownProp(rawBounds, 'maxAnchorNodes');
    const bMaxClosureNodes = ownProp(rawBounds, 'maxClosureNodes');
    const bMaxClosureEdges = ownProp(rawBounds, 'maxClosureEdges');
    const bMaxFrontierEvidence = ownProp(rawBounds, 'maxFrontierEvidence');
    if (
      !isNonNegSafeInt(rawDepth) ||
      !isNonNegSafeInt(bMaxEvidenceBindings) ||
      !isNonNegSafeInt(bMaxAnchorNodes) ||
      !isNonNegSafeInt(bMaxClosureNodes) ||
      !isNonNegSafeInt(bMaxClosureEdges) ||
      !isNonNegSafeInt(bMaxFrontierEvidence)
    ) {
      return { ok: false, edges: 0 };
    }
    depth = rawDepth;
    maxEvidenceBindings = bMaxEvidenceBindings;
    maxAnchorNodes = bMaxAnchorNodes;
    maxClosureNodes = bMaxClosureNodes;
    maxClosureEdges = bMaxClosureEdges;
    maxFrontierEvidence = bMaxFrontierEvidence;

    const validFrontiers = new Set<string>(FRONTIERS);
    for (const key of Object.keys(rawFrontierMap)) {
      const target = ownProp(rawFrontierMap, key);
      if (typeof target === 'string' && validFrontiers.has(target)) {
        frontierMapSnapshot.set(key, target as Frontier);
      }
    }

    const bindingsLen = rawBindings.length;
    if (!isNonNegSafeInt(bindingsLen) || bindingsLen > maxEvidenceBindings) {
      return { ok: false, edges: 0 };
    }
    for (let i = 0; i < bindingsLen; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, rawBindings, [i])) {
        return { ok: false, edges: 0 };
      }
      graphBindings.push(rawBindings[i] as EvidenceBinding);
    }
    if (rawBindings.length !== bindingsLen) {
      return { ok: false, edges: 0 };
    }

    const relLen = rawRelations.length;
    if (!isNonNegSafeInt(relLen)) {
      return { ok: false, edges: 0 };
    }
    for (let i = 0; i < relLen; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, rawRelations, [i])) {
        return { ok: false, edges: 0 };
      }
      graphRelations.push(rawRelations[i] as Graph['relations'][number]);
    }
    if (rawRelations.length !== relLen) {
      return { ok: false, edges: 0 };
    }

    const anchorLen = anchors.length;
    if (!isNonNegSafeInt(anchorLen)) {
      return { ok: false, edges: 0 };
    }
    const anchorSeen = new Set<string>();
    for (let i = 0; i < anchorLen; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, anchors, [i])) {
        return { ok: false, edges: 0 };
      }
      const anchorId = anchors[i];
      if (typeof anchorId !== 'string') {
        return { ok: false, edges: 0 };
      }
      if (!anchorSeen.has(anchorId)) {
        anchorSeen.add(anchorId);
        uniqueAnchors.push(anchorId);
      }
    }
    if (anchors.length !== anchorLen) {
      return { ok: false, edges: 0 };
    }

    if (rawLexical !== null && rawLexical !== undefined) {
      if (!isPlainRecord(rawLexical)) {
        return { ok: false, edges: 0 };
      }
      const lexFrontier = ownProp(rawLexical, 'frontier');
      const rawLexIds = ownProp(rawLexical, 'evidenceIds');
      if (
        typeof lexFrontier !== 'string' ||
        !validFrontiers.has(lexFrontier) ||
        !ARRAY_IS_ARRAY(rawLexIds)
      ) {
        return { ok: false, edges: 0 };
      }
      const lexLen = rawLexIds.length;
      if (!isNonNegSafeInt(lexLen)) {
        return { ok: false, edges: 0 };
      }
      const lexIds: string[] = [];
      for (let i = 0; i < lexLen; i += 1) {
        if (!REFLECT_APPLY(HAS_OWN, rawLexIds, [i])) {
          return { ok: false, edges: 0 };
        }
        const id = rawLexIds[i];
        if (typeof id !== 'string') {
          return { ok: false, edges: 0 };
        }
        lexIds.push(id);
      }
      if (rawLexIds.length !== lexLen) {
        return { ok: false, edges: 0 };
      }
      lexicalSnapshot = { frontier: lexFrontier as Frontier, evidenceIds: lexIds };
    }

    planForApplicable = {
      asOf: rawAsOf as Plan['asOf'],
      minAuthority: rawMinAuthority as Plan['minAuthority'],
    } as Plan;
  } catch {
    return { ok: false, edges: 0 };
  }
  if (uniqueAnchors.length > maxAnchorNodes) return { ok: false, edges: 0 };
  if (uniqueAnchors.length > maxClosureNodes) return { ok: false, edges: 0 };

  const outgoing = new Map<string, Graph['relations']>();
  for (const relation of graphRelations) {
    const list = outgoing.get(relation.from) ?? [];
    list.push(relation);
    outgoing.set(relation.from, list);
  }
  for (const list of outgoing.values()) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const byNode = new Map<string, EvidenceBinding[]>();
  for (const binding of graphBindings) {
    const list = byNode.get(binding.nodeId) ?? [];
    list.push(binding);
    byNode.set(binding.nodeId, list);
  }

  const frontiers = emptyFrontiers();
  const members = new Map<string, Set<string>>();
  for (const frontier of FRONTIERS) members.set(frontier, new Set());
  const witnesses: Witness[] = [];
  const witnessKeys = new Set<string>();
  const admissions: Admission[] = [];

  const seenStates = new Set<string>();
  const seenNodes = new Set<string>();
  let edges = 0;
  let current: State[] = uniqueAnchors.map((nodeId) => ({
    nodeId,
    frontier: '',
    depth: 0,
    anchorId: nodeId,
    path: [{ node: nodeId }],
  }));
  for (const state of current) {
    seenStates.add(`${state.nodeId}\0${state.frontier}`);
    seenNodes.add(state.nodeId);
  }

  const fail = (): ClosureOutcome => ({ ok: false, edges });

  const admit = (state: State): ClosureOutcome | null => {
    if (state.frontier === '') return null;
    const frontier = state.frontier as Frontier;
    const bucket = members.get(frontier);
    if (!bucket) return fail();
    for (const binding of byNode.get(state.nodeId) ?? []) {
      if (!bucket.has(binding.evidenceId)) {
        if (bucket.size + 1 > maxFrontierEvidence) return fail();
        bucket.add(binding.evidenceId);
        frontiers[frontier].push(binding.evidenceId);
      }
      const key = `${frontier}\0${binding.evidenceId}`;
      if (!witnessKeys.has(key)) {
        witnessKeys.add(key);
        witnesses.push({
          evidenceId: binding.evidenceId,
          frontier,
          anchorId: state.anchorId,
          path: state.path.map((step) => ({ ...step })),
        });
      }
      const isApplicable = applicable(binding, planForApplicable);
      admissions.push({
        evidenceId: binding.evidenceId,
        frontier,
        applicable: isApplicable,
        requirements: isApplicable ? [...binding.requirements] : [],
      });
    }
    return null;
  };

  while (current.length > 0) {
    const next: State[] = [];
    for (const state of current) {
      if (state.depth >= depth) continue;
      for (const relation of outgoing.get(state.nodeId) ?? []) {
        const label = frontierMapSnapshot.get(relation.relation);
        if (!label || !members.has(label)) continue;
        if (edges + 1 > maxClosureEdges) return fail();
        edges += 1;
        const key = `${relation.to}\0${label}`;
        if (seenStates.has(key)) continue;
        if (!seenNodes.has(relation.to)) {
          if (seenNodes.size + 1 > maxClosureNodes) return fail();
          seenNodes.add(relation.to);
        }
        seenStates.add(key);
        next.push({
          nodeId: relation.to,
          frontier: label,
          depth: state.depth + 1,
          anchorId: state.anchorId,
          path: [...state.path, { relation: relation.id, node: relation.to }],
        });
      }
    }
    next.sort(stateOrder);
    for (const state of next) {
      const overflow = admit(state);
      if (overflow) return overflow;
    }
    current = next;
  }

  if (lexicalSnapshot) {
    const frontier = lexicalSnapshot.frontier;
    const bucket = members.get(frontier);
    if (!bucket) return fail();
    const ids = [...new Set(lexicalSnapshot.evidenceIds)].sort();
    for (const evidenceId of ids) {
      if (bucket.has(evidenceId)) continue;
      if (bucket.size + 1 > maxFrontierEvidence) return fail();
      bucket.add(evidenceId);
      frontiers[frontier].push(evidenceId);
      witnesses.push({ evidenceId, frontier, anchorId: null, path: [] });
      const related = graphBindings.filter((binding) => binding.evidenceId === evidenceId);
      if (related.length === 0) {
        admissions.push({ evidenceId, frontier, applicable: true, requirements: [] });
      } else {
        for (const binding of related) {
          const ok = applicable(binding, planForApplicable);
          admissions.push({
            evidenceId,
            frontier,
            applicable: ok,
            requirements: ok ? [...binding.requirements] : [],
          });
        }
      }
    }
  }

  for (const frontier of FRONTIERS) frontiers[frontier].sort();
  witnesses.sort(witnessOrder);
  return { ok: true, frontiers, witnesses, admissions, edges };
}

function witnessOrder(a: Witness, b: Witness): number {
  if (a.frontier !== b.frontier) return a.frontier < b.frontier ? -1 : 1;
  if (a.evidenceId !== b.evidenceId) return a.evidenceId < b.evidenceId ? -1 : 1;
  const left = a.anchorId ?? '';
  const right = b.anchorId ?? '';
  return left < right ? -1 : left > right ? 1 : 0;
}

export function frontierRoot(frontiers: Record<Frontier, string[]>): string {
  return digest(frontiers);
}

export function frontierWitnessRoot(witnesses: readonly Witness[]): string {
  return digest(witnesses);
}
