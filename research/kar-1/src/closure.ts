import { digest } from './canonicalize.js';
import {
  FRONTIERS,
  emptyFrontiers,
  type EvidenceBinding,
  type Frontier,
  type Graph,
  type PathStep,
  type Plan,
  type Relation,
  type Witness,
} from './types.js';

export type ClosureOutcome =
  | {
      ok: true;
      frontiers: Record<Frontier, string[]>;
      witnesses: Witness[];
      admissions: Admission[];
      edges: number;
    }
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

type SnapshotBinding = {
  nodeId: string;
  evidenceId: string;
  requirements: string[];
  authority?: number;
  unauthorized?: boolean;
  validFrom?: string;
  validUntil?: string;
};

const FRONTIER_SET = new Set<string>(FRONTIERS);

function isNonNullObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readOwn(
  obj: unknown,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  if (!isNonNullObject(obj)) return { ok: false };
  try {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: obj[key] };
  } catch {
    return { ok: false };
  }
}

function readDenseArray(value: unknown, maxLength?: number): unknown[] | null {
  try {
    if (!Array.isArray(value)) return null;
    const len = value.length;
    if (!Number.isSafeInteger(len) || len < 0) return null;
    if (maxLength !== undefined && len > maxLength) return null;
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) return null;
      out.push(value[i]);
    }
    return out;
  } catch {
    return null;
  }
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function readStringArray(value: unknown, maxLength?: number): string[] | null {
  const items = readDenseArray(value, maxLength);
  if (!items) return null;
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
}

function snapshotRelation(value: unknown): Relation | null {
  const idField = readOwn(value, 'id');
  const fromField = readOwn(value, 'from');
  const toField = readOwn(value, 'to');
  const relField = readOwn(value, 'relation');
  if (
    !idField.ok ||
    !idField.present ||
    typeof idField.value !== 'string' ||
    !fromField.ok ||
    !fromField.present ||
    typeof fromField.value !== 'string' ||
    !toField.ok ||
    !toField.present ||
    typeof toField.value !== 'string' ||
    !relField.ok ||
    !relField.present ||
    typeof relField.value !== 'string'
  ) {
    return null;
  }
  return {
    id: idField.value,
    from: fromField.value,
    to: toField.value,
    relation: relField.value,
  };
}

function snapshotBinding(value: unknown): SnapshotBinding | null {
  const evidenceIdField = readOwn(value, 'evidenceId');
  const nodeIdField = readOwn(value, 'nodeId');
  const reqField = readOwn(value, 'requirements');
  const unauthField = readOwn(value, 'unauthorized');
  const authField = readOwn(value, 'authority');
  const validFromField = readOwn(value, 'validFrom');
  const validUntilField = readOwn(value, 'validUntil');
  if (
    !evidenceIdField.ok ||
    !evidenceIdField.present ||
    typeof evidenceIdField.value !== 'string' ||
    !nodeIdField.ok ||
    !nodeIdField.present ||
    typeof nodeIdField.value !== 'string' ||
    !reqField.ok ||
    !reqField.present ||
    !unauthField.ok ||
    !authField.ok ||
    !validFromField.ok ||
    !validUntilField.ok
  ) {
    return null;
  }
  const requirements = readStringArray(reqField.value);
  if (!requirements) return null;

  let unauthorized: boolean | undefined;
  if (unauthField.present && unauthField.value !== undefined) {
    if (typeof unauthField.value !== 'boolean') return null;
    unauthorized = unauthField.value;
  }

  let authority: number | undefined;
  if (authField.present && authField.value !== undefined) {
    if (
      typeof authField.value !== 'number' ||
      !Number.isFinite(authField.value)
    ) {
      return null;
    }
    authority = authField.value;
  }

  let validFrom: string | undefined;
  if (validFromField.present && validFromField.value !== undefined) {
    if (typeof validFromField.value !== 'string') return null;
    validFrom = validFromField.value;
  }

  let validUntil: string | undefined;
  if (validUntilField.present && validUntilField.value !== undefined) {
    if (typeof validUntilField.value !== 'string') return null;
    validUntil = validUntilField.value;
  }

  return {
    nodeId: nodeIdField.value,
    evidenceId: evidenceIdField.value,
    requirements,
    authority,
    unauthorized,
    validFrom,
    validUntil,
  };
}

function applicable(
  binding: SnapshotBinding,
  minAuthority: number | null,
  asOf: string
): boolean {
  if (binding.unauthorized) return false;
  if (minAuthority !== null) {
    if (binding.authority === undefined || binding.authority < minAuthority)
      return false;
  }
  if (binding.validFrom !== undefined && asOf < binding.validFrom) return false;
  if (binding.validUntil !== undefined && asOf >= binding.validUntil)
    return false;
  return true;
}

function stateOrder(a: State, b: State): number {
  if (a.frontier !== b.frontier) return a.frontier < b.frontier ? -1 : 1;
  return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0;
}

function hasPair(
  map: Map<string, Set<string>>,
  first: string,
  second: string
): boolean {
  return map.get(first)?.has(second) ?? false;
}

function addPair(
  map: Map<string, Set<string>>,
  first: string,
  second: string
): void {
  let set = map.get(first);
  if (!set) {
    set = new Set<string>();
    map.set(first, set);
  }
  set.add(second);
}

/**
 * Breadth-first closure over (node, frontier) states.
 * The arriving relation replaces the frontier. The first time a state is
 * reached is the canonical witness, because each layer is expanded in order.
 */
export function closeFrontiers(
  graph: Graph,
  plan: Plan,
  anchors: readonly string[]
): ClosureOutcome {
  const boundsField = readOwn(plan, 'bounds');
  const depthField = readOwn(plan, 'depth');
  const frontierMapField = readOwn(plan, 'frontierMap');
  const lexicalField = readOwn(plan, 'lexical');
  const minAuthorityField = readOwn(plan, 'minAuthority');
  const asOfField = readOwn(plan, 'asOf');
  const bindingsField = readOwn(graph, 'bindings');
  const relationsField = readOwn(graph, 'relations');
  if (
    !boundsField.ok ||
    !boundsField.present ||
    !depthField.ok ||
    !depthField.present ||
    !frontierMapField.ok ||
    !frontierMapField.present ||
    !lexicalField.ok ||
    !minAuthorityField.ok ||
    !minAuthorityField.present ||
    !asOfField.ok ||
    !asOfField.present ||
    !bindingsField.ok ||
    !bindingsField.present ||
    !relationsField.ok ||
    !relationsField.present
  ) {
    return { ok: false, edges: 0 };
  }

  const minAuthorityVal = minAuthorityField.value;
  if (
    minAuthorityVal !== null &&
    (typeof minAuthorityVal !== 'number' || !Number.isFinite(minAuthorityVal))
  ) {
    return { ok: false, edges: 0 };
  }
  const minAuthority: number | null = minAuthorityVal;

  if (typeof asOfField.value !== 'string') return { ok: false, edges: 0 };
  const asOf = asOfField.value;

  const depth = depthField.value;
  if (!isNonNegativeSafeInt(depth)) return { ok: false, edges: 0 };

  const boundsObj = boundsField.value;
  const maxEvidenceBindingsField = readOwn(boundsObj, 'maxEvidenceBindings');
  const maxAnchorNodesField = readOwn(boundsObj, 'maxAnchorNodes');
  const maxClosureNodesField = readOwn(boundsObj, 'maxClosureNodes');
  const maxClosureEdgesField = readOwn(boundsObj, 'maxClosureEdges');
  const maxFrontierEvidenceField = readOwn(boundsObj, 'maxFrontierEvidence');
  if (
    !maxEvidenceBindingsField.ok ||
    !maxAnchorNodesField.ok ||
    !maxClosureNodesField.ok ||
    !maxClosureEdgesField.ok ||
    !maxFrontierEvidenceField.ok ||
    !isNonNegativeSafeInt(maxEvidenceBindingsField.value) ||
    !isNonNegativeSafeInt(maxAnchorNodesField.value) ||
    !isNonNegativeSafeInt(maxClosureNodesField.value) ||
    !isNonNegativeSafeInt(maxClosureEdgesField.value) ||
    !isNonNegativeSafeInt(maxFrontierEvidenceField.value)
  ) {
    return { ok: false, edges: 0 };
  }

  const maxEvidenceBindings = maxEvidenceBindingsField.value;
  const maxAnchorNodes = maxAnchorNodesField.value;
  const maxClosureNodes = maxClosureNodesField.value;
  const maxClosureEdges = maxClosureEdgesField.value;
  const maxFrontierEvidence = maxFrontierEvidenceField.value;

  const frontierMapObj = frontierMapField.value;
  if (!isNonNullObject(frontierMapObj)) return { ok: false, edges: 0 };
  const frontierMap = new Map<string, Frontier>();
  try {
    for (const key of Object.keys(frontierMapObj)) {
      const entryField = readOwn(frontierMapObj, key);
      if (!entryField.ok || !entryField.present) {
        return { ok: false, edges: 0 };
      }
      const label = entryField.value;
      if (typeof label !== 'string' || !FRONTIER_SET.has(label)) {
        return { ok: false, edges: 0 };
      }
      frontierMap.set(key, label as Frontier);
    }
  } catch {
    return { ok: false, edges: 0 };
  }

  let parsedLexical: { frontier: Frontier; evidenceIds: string[] } | null =
    null;
  const lexicalValue = lexicalField.present ? lexicalField.value : undefined;
  if (lexicalValue !== undefined && lexicalValue !== null) {
    const lexFrontierField = readOwn(lexicalValue, 'frontier');
    const lexIdsField = readOwn(lexicalValue, 'evidenceIds');
    if (
      !lexFrontierField.ok ||
      !lexFrontierField.present ||
      !lexIdsField.ok ||
      !lexIdsField.present
    ) {
      return { ok: false, edges: 0 };
    }
    const lexFrontier = lexFrontierField.value;
    if (typeof lexFrontier !== 'string' || !FRONTIER_SET.has(lexFrontier)) {
      return { ok: false, edges: 0 };
    }
    const lexEvidenceIds = readStringArray(lexIdsField.value);
    if (!lexEvidenceIds) return { ok: false, edges: 0 };
    parsedLexical = {
      frontier: lexFrontier as Frontier,
      evidenceIds: lexEvidenceIds,
    };
  }

  const bindingsRaw = readDenseArray(bindingsField.value, maxEvidenceBindings);
  const relationsRaw = readDenseArray(relationsField.value);
  const anchorList = readStringArray(anchors, maxAnchorNodes);
  if (!bindingsRaw || !relationsRaw || !anchorList) {
    return { ok: false, edges: 0 };
  }

  const bindings: SnapshotBinding[] = [];
  for (const rawBinding of bindingsRaw) {
    const snap = snapshotBinding(rawBinding);
    if (!snap) return { ok: false, edges: 0 };
    bindings.push(snap);
  }

  const relations: Relation[] = [];
  for (const rawRelation of relationsRaw) {
    const snap = snapshotRelation(rawRelation);
    if (!snap) return { ok: false, edges: 0 };
    relations.push(snap);
  }

  const uniqueAnchors: string[] = [];
  const anchorSet = new Set<string>();
  for (const nodeId of anchorList) {
    if (!anchorSet.has(nodeId)) {
      anchorSet.add(nodeId);
      uniqueAnchors.push(nodeId);
    }
  }
  if (uniqueAnchors.length > maxClosureNodes) return { ok: false, edges: 0 };

  const outgoing = new Map<string, Relation[]>();
  for (const relation of relations) {
    const list = outgoing.get(relation.from) ?? [];
    list.push(relation);
    outgoing.set(relation.from, list);
  }
  for (const list of outgoing.values())
    list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const byNode = new Map<string, SnapshotBinding[]>();
  for (const binding of bindings) {
    const list = byNode.get(binding.nodeId) ?? [];
    list.push(binding);
    byNode.set(binding.nodeId, list);
  }

  const frontiers = emptyFrontiers();
  const members = new Map<string, Set<string>>();
  for (const frontier of FRONTIERS) members.set(frontier, new Set());
  const witnesses: Witness[] = [];
  const witnessKeys = new Map<string, Set<string>>();
  const admissions: Admission[] = [];

  const seenStates = new Map<string, Set<string>>();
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
    addPair(seenStates, state.frontier, state.nodeId);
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
      if (!hasPair(witnessKeys, frontier, binding.evidenceId)) {
        addPair(witnessKeys, frontier, binding.evidenceId);
        witnesses.push({
          evidenceId: binding.evidenceId,
          frontier,
          anchorId: state.anchorId,
          path: state.path.map((step) => ({ ...step })),
        });
      }
      const isApplicable = applicable(binding, minAuthority, asOf);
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
        const label = frontierMap.get(relation.relation);
        if (!label) continue;
        if (edges + 1 > maxClosureEdges) return fail();
        edges += 1;
        if (hasPair(seenStates, label, relation.to)) continue;
        if (!seenNodes.has(relation.to)) {
          if (seenNodes.size + 1 > maxClosureNodes) return fail();
          seenNodes.add(relation.to);
        }
        addPair(seenStates, label, relation.to);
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

  if (parsedLexical !== null) {
    const frontier = parsedLexical.frontier;
    const bucket = members.get(frontier)!;
    const ids = [...new Set(parsedLexical.evidenceIds)].sort();
    for (const evidenceId of ids) {
      if (bucket.has(evidenceId)) continue;
      if (bucket.size + 1 > maxFrontierEvidence) return fail();
      bucket.add(evidenceId);
      frontiers[frontier].push(evidenceId);
      witnesses.push({ evidenceId, frontier, anchorId: null, path: [] });
      const related = bindings.filter(
        (binding) => binding.evidenceId === evidenceId
      );
      if (related.length === 0) {
        admissions.push({
          evidenceId,
          frontier,
          applicable: true,
          requirements: [],
        });
      } else {
        for (const binding of related) {
          const ok = applicable(binding, minAuthority, asOf);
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
  if (a.evidenceId !== b.evidenceId)
    return a.evidenceId < b.evidenceId ? -1 : 1;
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
