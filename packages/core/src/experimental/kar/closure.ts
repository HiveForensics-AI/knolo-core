import { digest } from './canonicalize.js';
import { buildKarIndexes } from './graph.js';
import {
  FRONTIERS,
  emptyFrontiers,
  type EvidenceBinding,
  type Frontier,
  type Graph,
  type KarIndexes,
  type PathStep,
  type Plan,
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

const FRONTIER_SET = new Set<string>(FRONTIERS);
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;

function isRealMap(value: unknown): value is Map<unknown, unknown> {
  if (!value || typeof value !== 'object' || !MAP_SIZE_GETTER) return false;
  try {
    MAP_SIZE_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

const RESERVED_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
]);
const MAX_ARRAY_LEN = 500_000;
const DEEP_PATH = 1_024;
/** Every witness keeps its whole path, so a long chain with evidence at each node grows with its square. */
const MAX_DEEP_PATH_STEPS = 2_000_000;
const MAX_CLOSURE_NODES_CAP = 500_000;
const MAX_CLOSURE_EDGES_CAP = 500_000;
const MAX_FRONTIER_EVIDENCE_CAP = 500_000;

function codeUnitCompare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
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
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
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
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwn(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
  } catch {
    throw new TypeError(`Failed to read ${label}.`);
  }
}

function readNonNegativeSafeInt(value: unknown, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new TypeError(`${label} must be a non-negative safe integer.`);
  }
  return value;
}

function readArrayLength(
  value: unknown,
  label: string,
  maxLen: number
): number {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len: unknown;
  try {
    len = (value as readonly unknown[]).length;
  } catch {
    throw new TypeError(`Failed to read ${label} length.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  if (len > maxLen) {
    throw new RangeError(
      `${label} exceeds maximum allowed length of ${maxLen}.`
    );
  }
  return len;
}

function snapshotDenseArray<T>(
  value: unknown,
  label: string,
  maxLen: number
): T[] {
  const len = readArrayLength(value, label, maxLen);
  const arr = value as readonly T[];
  const out: T[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: number;
    let hasIdx: boolean;
    let item: T;
    let postLen: number;
    try {
      curLen = arr.length;
      if (curLen !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
      hasIdx = Object.prototype.hasOwnProperty.call(arr, i);
      if (!hasIdx) {
        throw new TypeError(`${label} must not contain sparse holes.`);
      }
      item = arr[i];
      postLen = arr.length;
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`Failed to read ${label}[${i}].`);
    }
    if (postLen !== len) {
      throw new TypeError(`${label} length mutated during snapshot.`);
    }
    out.push(item);
  }
  let finalLen: number;
  try {
    finalLen = arr.length;
  } catch {
    throw new TypeError(`Failed to verify ${label} length.`);
  }
  if (finalLen !== len) {
    throw new TypeError(`${label} length mutated during snapshot.`);
  }
  return out;
}

function snapshotStringArray(
  value: unknown,
  label: string,
  maxLen: number,
  nonEmpty: boolean
): string[] {
  const len = readArrayLength(value, label, maxLen);
  const arr = value as readonly unknown[];
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: number;
    let hasIdx: boolean;
    let item: unknown;
    let postLen: number;
    try {
      curLen = arr.length;
      if (curLen !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
      hasIdx = Object.prototype.hasOwnProperty.call(arr, i);
      if (!hasIdx) {
        throw new TypeError(`${label} must not contain sparse holes.`);
      }
      item = arr[i];
      postLen = arr.length;
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`Failed to read ${label}[${i}].`);
    }
    if (postLen !== len) {
      throw new TypeError(`${label} length mutated during snapshot.`);
    }
    if (typeof item !== 'string' || (nonEmpty && item.length === 0)) {
      throw new TypeError(
        nonEmpty
          ? `${label}[${i}] must be a non-empty string.`
          : `${label}[${i}] must be a string.`
      );
    }
    out.push(item);
  }
  let finalLen: number;
  try {
    finalLen = arr.length;
  } catch {
    throw new TypeError(`Failed to verify ${label} length.`);
  }
  if (finalLen !== len) {
    throw new TypeError(`${label} length mutated during snapshot.`);
  }
  return out;
}

function snapshotFrontierMap(value: unknown): Map<string, Frontier> {
  if (!isPlainObject(value)) {
    throw new TypeError('plan.frontierMap must be a plain object.');
  }
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    throw new TypeError('Failed to enumerate plan.frontierMap keys.');
  }
  if (keys.length > MAX_ARRAY_LEN) {
    throw new RangeError(
      `plan.frontierMap exceeds maximum allowed entries of ${MAX_ARRAY_LEN}.`
    );
  }
  const out = new Map<string, Frontier>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (RESERVED_KEYS.has(key)) {
      throw new TypeError(
        `plan.frontierMap must not contain reserved key "${key}".`
      );
    }
    const target = readOwn(value, key, `plan.frontierMap["${key}"]`);
    if (typeof target !== 'string' || !FRONTIER_SET.has(target)) {
      throw new TypeError(
        `plan.frontierMap["${key}"] must be a valid Frontier.`
      );
    }
    out.set(key, target as Frontier);
  }
  return out;
}

/**
 * Parent-pointer traversal state. The path is not stored.
 * The canonical witness path is rebuilt only when evidence is first admitted.
 */
type State = {
  nodeId: string;
  frontier: string;
  depth: number;
  anchorId: string;
  parent: State | null;
  arrivingRelationId: string | null;
  path: PathStep[] | null;
};

function applicable(
  binding: EvidenceBinding,
  minAuthority: number | null,
  asOf: string
): boolean {
  if (binding.unauthorized) return false;
  const authority = binding.authority;
  if (minAuthority !== null) {
    if (
      typeof authority !== 'number' ||
      !Number.isFinite(authority) ||
      authority < minAuthority
    ) {
      return false;
    }
  }
  const validFrom = binding.validFrom;
  if (validFrom !== undefined) {
    if (typeof validFrom !== 'string' || asOf < validFrom) return false;
  }
  const validUntil = binding.validUntil;
  if (validUntil !== undefined) {
    if (typeof validUntil !== 'string' || asOf >= validUntil) return false;
  }
  return true;
}

function stateOrder(a: State, b: State): number {
  if (a.frontier !== b.frontier) return codeUnitCompare(a.frontier, b.frontier);
  return codeUnitCompare(a.nodeId, b.nodeId);
}

function materializePath(state: State): PathStep[] {
  if (state.path) return state.path;
  const chain: State[] = [];
  let cursor: State | null = state;
  while (cursor) {
    chain.push(cursor);
    cursor = cursor.parent;
  }
  chain.reverse();
  const path: PathStep[] = [{ node: chain[0].nodeId }];
  for (let index = 1; index < chain.length; index += 1) {
    path.push({
      relation: chain[index].arrivingRelationId!,
      node: chain[index].nodeId,
    });
  }
  state.path = path;
  return path;
}

/**
 * Breadth-first closure over (node, frontier) states.
 * The arriving relation replaces the frontier. The first time a state is
 * reached is the canonical witness, because each layer is expanded in order.
 * `indexes` must be the session indexes for this same prepared graph.
 */
export function closeFrontiers(
  graph: Graph,
  plan: Plan,
  anchors: readonly string[],
  indexes?: KarIndexes
): ClosureOutcome {
  if (!isPlainObject(graph)) {
    throw new TypeError('graph must be a plain object.');
  }
  if (!isPlainObject(plan)) {
    throw new TypeError('plan must be a plain object.');
  }
  const rawBounds = readOwn(plan, 'bounds', 'plan.bounds');
  if (!isPlainObject(rawBounds)) {
    throw new TypeError('plan.bounds must be a plain object.');
  }
  const maxEvidenceBindings = readNonNegativeSafeInt(
    readOwn(
      rawBounds,
      'maxEvidenceBindings',
      'plan.bounds.maxEvidenceBindings'
    ),
    'plan.bounds.maxEvidenceBindings'
  );
  const maxAnchorNodes = readNonNegativeSafeInt(
    readOwn(rawBounds, 'maxAnchorNodes', 'plan.bounds.maxAnchorNodes'),
    'plan.bounds.maxAnchorNodes'
  );
  const maxClosureNodes = Math.min(
    readNonNegativeSafeInt(
      readOwn(rawBounds, 'maxClosureNodes', 'plan.bounds.maxClosureNodes'),
      'plan.bounds.maxClosureNodes'
    ),
    MAX_CLOSURE_NODES_CAP
  );
  const maxClosureEdges = Math.min(
    readNonNegativeSafeInt(
      readOwn(rawBounds, 'maxClosureEdges', 'plan.bounds.maxClosureEdges'),
      'plan.bounds.maxClosureEdges'
    ),
    MAX_CLOSURE_EDGES_CAP
  );
  const maxFrontierEvidence = Math.min(
    readNonNegativeSafeInt(
      readOwn(
        rawBounds,
        'maxFrontierEvidence',
        'plan.bounds.maxFrontierEvidence'
      ),
      'plan.bounds.maxFrontierEvidence'
    ),
    MAX_FRONTIER_EVIDENCE_CAP
  );

  const depth = readNonNegativeSafeInt(
    readOwn(plan, 'depth', 'plan.depth'),
    'plan.depth'
  );
  const asOf = readOwn(plan, 'asOf', 'plan.asOf');
  if (typeof asOf !== 'string') {
    throw new TypeError('plan.asOf must be a string.');
  }
  const rawMinAuthority = readOwn(plan, 'minAuthority', 'plan.minAuthority');
  let minAuthority: number | null;
  if (rawMinAuthority === null) {
    minAuthority = null;
  } else if (
    typeof rawMinAuthority === 'number' &&
    Number.isSafeInteger(rawMinAuthority) &&
    !Object.is(rawMinAuthority, -0)
  ) {
    minAuthority = rawMinAuthority;
  } else {
    throw new TypeError('plan.minAuthority must be a safe integer or null.');
  }

  const frontierMap = snapshotFrontierMap(
    readOwn(plan, 'frontierMap', 'plan.frontierMap')
  );

  const rawLexical = readOwn(plan, 'lexical', 'plan.lexical');
  let lexical: { frontier: Frontier; evidenceIds: string[] } | null = null;
  if (rawLexical !== null && rawLexical !== undefined) {
    if (!isPlainObject(rawLexical)) {
      throw new TypeError('plan.lexical must be a plain object or null.');
    }
    const lexFrontier = readOwn(
      rawLexical,
      'frontier',
      'plan.lexical.frontier'
    );
    if (typeof lexFrontier !== 'string' || !FRONTIER_SET.has(lexFrontier)) {
      throw new TypeError('plan.lexical.frontier must be a valid Frontier.');
    }
    const lexEvidenceIds = snapshotStringArray(
      readOwn(rawLexical, 'evidenceIds', 'plan.lexical.evidenceIds'),
      'plan.lexical.evidenceIds',
      MAX_ARRAY_LEN,
      false
    );
    lexical = {
      frontier: lexFrontier as Frontier,
      evidenceIds: lexEvidenceIds,
    };
  }

  const rawBindings = readOwn(graph, 'bindings', 'graph.bindings');
  const bindingsLength = readArrayLength(
    rawBindings,
    'graph.bindings',
    MAX_ARRAY_LEN
  );
  const anchorList = snapshotStringArray(
    anchors,
    'anchors',
    MAX_ARRAY_LEN,
    true
  );

  if (bindingsLength > maxEvidenceBindings) return { ok: false, edges: 0 };
  if (anchorList.length > maxAnchorNodes) return { ok: false, edges: 0 };

  const bindingsSnapshot = snapshotDenseArray<EvidenceBinding>(
    rawBindings,
    'graph.bindings',
    Math.min(maxEvidenceBindings, MAX_ARRAY_LEN)
  );
  if (bindingsSnapshot.length > maxEvidenceBindings) {
    return { ok: false, edges: 0 };
  }

  let outgoing: KarIndexes['relationsByFrom'];
  let byNode: KarIndexes['bindingsByNode'];
  let byEvidence: KarIndexes['bindingsByEvidence'];
  if (indexes !== undefined) {
    if (!isPlainObject(indexes)) {
      throw new TypeError('indexes must be a plain object when provided.');
    }
    const relMap = readOwn(
      indexes,
      'relationsByFrom',
      'indexes.relationsByFrom'
    );
    const nodeMap = readOwn(
      indexes,
      'bindingsByNode',
      'indexes.bindingsByNode'
    );
    const evMap = readOwn(
      indexes,
      'bindingsByEvidence',
      'indexes.bindingsByEvidence'
    );
    if (!isRealMap(relMap) || !isRealMap(nodeMap) || !isRealMap(evMap)) {
      throw new TypeError('indexes must provide Map instances.');
    }
    outgoing = relMap as KarIndexes['relationsByFrom'];
    byNode = nodeMap as KarIndexes['bindingsByNode'];
    byEvidence = evMap as KarIndexes['bindingsByEvidence'];
  } else {
    const provenance = readOwn(graph, 'provenance', 'graph.provenance');
    if (provenance !== undefined && !isPlainObject(provenance)) {
      throw new TypeError('graph.provenance must be a plain object.');
    }
    const nodesSnapshot = snapshotDenseArray<Graph['nodes'][number]>(
      readOwn(graph, 'nodes', 'graph.nodes'),
      'graph.nodes',
      MAX_ARRAY_LEN
    );
    const relationsSnapshot = snapshotDenseArray<Graph['relations'][number]>(
      readOwn(graph, 'relations', 'graph.relations'),
      'graph.relations',
      MAX_ARRAY_LEN
    );
    const graphSnapshot: Graph = {
      version: readOwn(graph, 'version', 'graph.version') as Graph['version'],
      knowledgeRoot: readOwn(
        graph,
        'knowledgeRoot',
        'graph.knowledgeRoot'
      ) as Graph['knowledgeRoot'],
      provenance: provenance as Graph['provenance'],
      nodes: nodesSnapshot,
      relations: relationsSnapshot,
      bindings: bindingsSnapshot,
    };
    const resolved = buildKarIndexes(graphSnapshot, new Map());
    outgoing = resolved.relationsByFrom;
    byNode = resolved.bindingsByNode;
    byEvidence = resolved.bindingsByEvidence;
  }

  const frontiers = emptyFrontiers();
  const members = new Map<string, Set<string>>();
  for (const frontier of FRONTIERS) members.set(frontier, new Set());
  const witnesses: Witness[] = [];
  const witnessKeys = new Set<string>();
  let deepPathSteps = 0;
  const admissions: Admission[] = [];

  const seenStates = new Set<string>();
  const seenNodes = new Set<string>();
  let edges = 0;
  let current: State[] = [];
  for (let i = 0; i < anchorList.length; i += 1) {
    const nodeId = anchorList[i];
    const stateKey = JSON.stringify([nodeId, '']);
    if (seenStates.has(stateKey)) continue;
    if (seenNodes.size + 1 > maxClosureNodes) return { ok: false, edges: 0 };
    seenStates.add(stateKey);
    seenNodes.add(nodeId);
    current.push({
      nodeId,
      frontier: '',
      depth: 0,
      anchorId: nodeId,
      parent: null,
      arrivingRelationId: null,
      path: null,
    });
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
      const key = JSON.stringify([frontier, binding.evidenceId]);
      if (!witnessKeys.has(key)) {
        witnessKeys.add(key);
        if (state.depth > DEEP_PATH) deepPathSteps += state.depth;
        if (deepPathSteps > MAX_DEEP_PATH_STEPS) {
          throw new RangeError(
            `Witness paths deeper than ${DEEP_PATH} exceed ${MAX_DEEP_PATH_STEPS} steps in total.`
          );
        }
        const path = materializePath(state);
        witnesses.push({
          evidenceId: binding.evidenceId,
          frontier,
          anchorId: state.anchorId,
          path: path.map((step) => ({ ...step })),
        });
      }
      const ok = applicable(binding, minAuthority, asOf);
      admissions.push({
        evidenceId: binding.evidenceId,
        frontier,
        applicable: ok,
        requirements: ok ? [...binding.requirements] : [],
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
        const key = JSON.stringify([relation.to, label]);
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
          parent: state,
          arrivingRelationId: relation.id,
          path: null,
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

  if (lexical) {
    const frontier = lexical.frontier;
    const bucket = members.get(frontier)!;
    const ids = [...new Set(lexical.evidenceIds)].sort(codeUnitCompare);
    for (const evidenceId of ids) {
      if (bucket.has(evidenceId)) continue;
      if (bucket.size + 1 > maxFrontierEvidence) return fail();
      bucket.add(evidenceId);
      frontiers[frontier].push(evidenceId);
      witnesses.push({ evidenceId, frontier, anchorId: null, path: [] });
      const related = byEvidence.get(evidenceId) ?? [];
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

  for (const frontier of FRONTIERS) frontiers[frontier].sort(codeUnitCompare);
  witnesses.sort(witnessOrder);
  return { ok: true, frontiers, witnesses, admissions, edges };
}

function witnessOrder(a: Witness, b: Witness): number {
  if (a.frontier !== b.frontier) return codeUnitCompare(a.frontier, b.frontier);
  if (a.evidenceId !== b.evidenceId)
    return codeUnitCompare(a.evidenceId, b.evidenceId);
  const left = a.anchorId ?? '';
  const right = b.anchorId ?? '';
  return codeUnitCompare(left, right);
}

export function frontierRoot(frontiers: Record<Frontier, string[]>): string {
  if (!isPlainObject(frontiers)) {
    throw new TypeError('frontiers must be a plain object.');
  }
  const snapshot = emptyFrontiers();
  for (const frontier of FRONTIERS) {
    snapshot[frontier] = snapshotStringArray(
      readOwn(frontiers, frontier, `frontiers.${frontier}`),
      `frontiers.${frontier}`,
      MAX_ARRAY_LEN,
      false
    );
  }
  return digest(snapshot);
}

export function frontierWitnessRoot(witnesses: readonly Witness[]): string {
  const len = readArrayLength(witnesses, 'witnesses', MAX_ARRAY_LEN);
  const snapshot: Witness[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: number;
    let hasIdx: boolean;
    let item: unknown;
    let postLen: number;
    try {
      curLen = witnesses.length;
      if (curLen !== len) {
        throw new TypeError('witnesses length mutated during snapshot.');
      }
      hasIdx = Object.prototype.hasOwnProperty.call(witnesses, i);
      if (!hasIdx) {
        throw new TypeError('witnesses must not contain sparse holes.');
      }
      item = witnesses[i];
      postLen = witnesses.length;
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`Failed to read witnesses[${i}].`);
    }
    if (postLen !== len) {
      throw new TypeError('witnesses length mutated during snapshot.');
    }
    if (!isPlainObject(item)) {
      throw new TypeError(`witnesses[${i}] must be a plain object.`);
    }
    const evidenceId = readOwn(
      item,
      'evidenceId',
      `witnesses[${i}].evidenceId`
    );
    if (typeof evidenceId !== 'string') {
      throw new TypeError(`witnesses[${i}].evidenceId must be a string.`);
    }
    const frontier = readOwn(item, 'frontier', `witnesses[${i}].frontier`);
    if (typeof frontier !== 'string' || !FRONTIER_SET.has(frontier)) {
      throw new TypeError(`witnesses[${i}].frontier must be a valid Frontier.`);
    }
    const anchorId = readOwn(item, 'anchorId', `witnesses[${i}].anchorId`);
    if (anchorId !== null && typeof anchorId !== 'string') {
      throw new TypeError(`witnesses[${i}].anchorId must be a string or null.`);
    }
    const rawPath = readOwn(item, 'path', `witnesses[${i}].path`);
    const pathLen = readArrayLength(
      rawPath,
      `witnesses[${i}].path`,
      MAX_CLOSURE_EDGES_CAP + 1
    );
    const pathArr = rawPath as readonly unknown[];
    const path: PathStep[] = [];
    for (let j = 0; j < pathLen; j += 1) {
      let step: unknown;
      try {
        if (pathArr.length !== pathLen) {
          throw new TypeError(
            `witnesses[${i}].path length mutated during snapshot.`
          );
        }
        if (!Object.prototype.hasOwnProperty.call(pathArr, j)) {
          throw new TypeError(
            `witnesses[${i}].path must not contain sparse holes.`
          );
        }
        step = pathArr[j];
        if (pathArr.length !== pathLen) {
          throw new TypeError(
            `witnesses[${i}].path length mutated during snapshot.`
          );
        }
      } catch (error) {
        if (error instanceof TypeError) throw error;
        throw new TypeError(`Failed to read witnesses[${i}].path[${j}].`);
      }
      if (!isPlainObject(step)) {
        throw new TypeError(
          `witnesses[${i}].path[${j}] must be a plain object.`
        );
      }
      const node = readOwn(step, 'node', `witnesses[${i}].path[${j}].node`);
      if (typeof node !== 'string') {
        throw new TypeError(
          `witnesses[${i}].path[${j}].node must be a string.`
        );
      }
      const relation = readOwn(
        step,
        'relation',
        `witnesses[${i}].path[${j}].relation`
      );
      if (relation !== undefined && typeof relation !== 'string') {
        throw new TypeError(
          `witnesses[${i}].path[${j}].relation must be a string when provided.`
        );
      }
      path.push(relation === undefined ? { node } : { node, relation });
    }
    snapshot.push({
      evidenceId,
      frontier: frontier as Frontier,
      anchorId,
      path,
    });
  }
  return digest(snapshot);
}
