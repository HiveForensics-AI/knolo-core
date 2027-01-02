import { anchorRoot, resolveAnchor, type AnchorCommitment } from './anchor.js';
import { digest } from './canonicalize.js';
import {
  closeFrontiers,
  frontierRoot,
  frontierWitnessRoot,
} from './closure.js';
import { decisionRoot, evidenceSetRoot, selectCover } from './cover.js';
import {
  prepareGraph,
  prepareImage,
  semanticRootOf,
  unresolvedEvidence,
  type PreparedImage,
} from './graph.js';
import { validatePlan } from './plan.js';
import {
  KAR_VERSION,
  emptyFrontiers,
  type Decision,
  type EvidenceChoice,
  type Graph,
  type KarIndexes,
  type KarResult,
  type Status,
  type Witness,
  zeroCoverage,
} from './types.js';

const EMPTY_ANCHOR: AnchorCommitment = {
  mode: null,
  procedure: null,
  witness: null,
  nodes: [],
};

export type BoundInputs = {
  prepared: PreparedImage | null;
  graph: Graph | null;
  indexes: KarIndexes | null;
  imageInput: unknown;
  graphInput: unknown;
  query: unknown;
  planInput: unknown;
  /** Session-stable digests. Verification still recomputes them when it builds a session. */
  knowledgeRoot?: string;
  semanticRoot?: string;
};

/**
 * Frozen evaluation order. Indexes are execution-only.
 * Roots are hashed from the canonical objects, not from the indexes.
 */
function ownField<T = unknown>(
  record: Record<string, unknown>,
  key: string
): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record[key] as T)
    : undefined;
}

function safeDigest(value: unknown): string {
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    return digest({ unserializable: true, type: typeof value });
  }
  try {
    return digest(value);
  } catch {
    return digest({ unserializable: true, type: typeof value });
  }
}

const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;

function isRealMap(value: unknown): value is Map<unknown, unknown> {
  if (!value || typeof value !== 'object' || !mapSizeGetter) return false;
  try {
    mapSizeGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

const SHA256_ROOT_RE = /^sha256-[0-9a-f]{64}$/;

function isPreparedImage(value: unknown): value is PreparedImage {
  if (!isPlainObjectRecord(value)) return false;
  try {
    const rec = value as Record<string, unknown>;
    const root = ownField(rec, 'knowledgeRoot');
    return (
      typeof root === 'string' &&
      SHA256_ROOT_RE.test(root) &&
      isRealMap(ownField(rec, 'texts'))
    );
  } catch {
    return false;
  }
}

function isGraph(value: unknown): value is Graph {
  if (!isPlainObjectRecord(value)) return false;
  try {
    const rec = value as Record<string, unknown>;
    const root = ownField(rec, 'knowledgeRoot');
    const nodes = ownField(rec, 'nodes');
    const relations = ownField(rec, 'relations');
    const bindings = ownField(rec, 'bindings');
    if (
      typeof root !== 'string' ||
      !Array.isArray(nodes) ||
      !Array.isArray(relations) ||
      !Array.isArray(bindings)
    ) {
      return false;
    }
    for (let i = 0; i < nodes.length; i += 1) {
      if (!EXOTIC_HAS_OWN.call(nodes, i)) return false;
      const node = nodes[i];
      if (
        !isPlainObjectRecord(node) ||
        typeof ownField(node, 'id') !== 'string'
      ) {
        return false;
      }
    }
    for (let i = 0; i < relations.length; i += 1) {
      if (!EXOTIC_HAS_OWN.call(relations, i)) return false;
      const rel = relations[i];
      if (
        !isPlainObjectRecord(rel) ||
        typeof ownField(rel, 'id') !== 'string' ||
        typeof ownField(rel, 'from') !== 'string' ||
        typeof ownField(rel, 'relation') !== 'string' ||
        typeof ownField(rel, 'to') !== 'string'
      ) {
        return false;
      }
    }
    for (let i = 0; i < bindings.length; i += 1) {
      if (!EXOTIC_HAS_OWN.call(bindings, i)) return false;
      const binding = bindings[i];
      if (
        !isPlainObjectRecord(binding) ||
        typeof ownField(binding, 'id') !== 'string' ||
        typeof ownField(binding, 'nodeId') !== 'string' ||
        typeof ownField(binding, 'evidenceId') !== 'string' ||
        !Array.isArray(ownField(binding, 'requirements'))
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isKarIndexes(value: unknown): value is KarIndexes {
  if (!isPlainObjectRecord(value)) return false;
  try {
    const rec = value as Record<string, unknown>;
    return (
      isRealMap(ownField(rec, 'nodeById')) &&
      isRealMap(ownField(rec, 'relationsByFrom')) &&
      isRealMap(ownField(rec, 'bindingsByNode')) &&
      isRealMap(ownField(rec, 'bindingsByEvidence'))
    );
  } catch {
    return false;
  }
}

export function evaluateBound(input: BoundInputs): KarResult {
  const record: Record<string, unknown> = isPlainObjectRecord(input)
    ? input
    : {};
  const query = ownField(record, 'query');
  const planInput = ownField(record, 'planInput');
  const imageInput = ownField(record, 'imageInput');
  const graphInput = ownField(record, 'graphInput');
  const rawPrepared = ownField(record, 'prepared');
  const preparedImage = isPreparedImage(rawPrepared) ? rawPrepared : null;
  const rawGraph = ownField(record, 'graph');
  const graph = isGraph(rawGraph) ? rawGraph : null;
  const rawIndexes = ownField(record, 'indexes');
  const indexes = isKarIndexes(rawIndexes) ? rawIndexes : null;
  const rawSemanticRoot = ownField(record, 'semanticRoot');
  const providedSemanticRoot =
    typeof rawSemanticRoot === 'string' && SHA256_ROOT_RE.test(rawSemanticRoot)
      ? rawSemanticRoot
      : undefined;

  const queryRoot = digest(typeof query === 'string' ? query : null);
  let plan: ReturnType<typeof validatePlan> = null;
  let planThrew = false;
  try {
    plan = validatePlan(planInput);
  } catch {
    planThrew = true;
  }
  const planRoot = plan
    ? safeDigest(plan)
    : planThrew
      ? digest({ unserializable: true, type: typeof planInput })
      : safeDigest(planInput ?? null);
  const knowledgeRoot = preparedImage
    ? preparedImage.knowledgeRoot
    : safeDigest({ invalidImage: true, image: imageInput ?? null });
  const semanticRoot = graph
    ? (providedSemanticRoot ?? semanticRootOf(graph))
    : safeDigest({ invalid: true, graph: graphInput ?? null });

  const emit = (
    status: Status,
    evidenceIds: string[] = [],
    frontiers = emptyFrontiers(),
    witnesses: Witness[] = [],
    choices: EvidenceChoice[] = [],
    decision?: Decision,
    commitment: AnchorCommitment = EMPTY_ANCHOR
  ): KarResult => {
    const decided: Decision = decision
      ? { ...decision, status }
      : {
          status,
          profile: plan?.profile ?? '',
          cardinality: 0,
          coverage: plan ? requiredCoverage(plan) : zeroCoverage(),
        };
    const anchor = anchorRoot(commitment);
    const frontier = frontierRoot(frontiers);
    const witness = frontierWitnessRoot(witnesses);
    const evidence = evidenceSetRoot(choices);
    const decisionHash = decisionRoot(decided);
    const roots = {
      knowledgeRoot,
      semanticRoot,
      queryRoot,
      planRoot,
      anchorRoot: anchor,
      frontierRoot: frontier,
      frontierWitnessRoot: witness,
      evidenceSetRoot: evidence,
      decisionRoot: decisionHash,
      karRoot: digest({
        knowledgeRoot,
        semanticRoot,
        queryRoot,
        planRoot,
        anchorRoot: anchor,
        frontierRoot: frontier,
        evidenceSetRoot: evidence,
        decisionRoot: decisionHash,
      }),
    };
    return {
      version: KAR_VERSION,
      status,
      evidenceIds,
      choices,
      frontiers,
      witnesses,
      decision: decided,
      roots,
    };
  };

  if (!plan || typeof query !== 'string') return emit('PLAN_INVALID');
  if (!preparedImage || !graph) return emit('GRAPH_INVALID');
  if (
    graph.knowledgeRoot !== preparedImage.knowledgeRoot ||
    unresolvedEvidence(graph, preparedImage.texts)
  ) {
    return emit('GRAPH_NOT_BOUND');
  }
  if (plan.lexical) {
    for (const evidenceId of plan.lexical.evidenceIds) {
      if (!preparedImage.texts.has(evidenceId)) return emit('GRAPH_NOT_BOUND');
    }
  }

  const nodeIds =
    indexes?.nodeById ?? new Set(graph.nodes.map((node) => node.id));
  const resolved = resolveAnchor(query, nodeIds, plan.anchor);
  if (
    plan.anchor.mode === 'recompute' &&
    plan.anchor.procedure !== 'member-id-v1'
  ) {
    return emit(
      'PLAN_INVALID',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );
  }
  if (resolved.rejected)
    return emit(
      'ANCHOR_REJECTED',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );

  const closed = closeFrontiers(
    graph,
    plan,
    resolved.commitment.nodes,
    indexes ?? undefined
  );
  if (!closed.ok)
    return emit(
      'CLOSURE_BOUND_EXCEEDED',
      [],
      emptyFrontiers(),
      [],
      [],
      undefined,
      resolved.commitment
    );

  const cover = selectCover(plan, closed.admissions, preparedImage.texts);
  return emit(
    cover.status,
    cover.evidenceIds,
    closed.frontiers,
    closed.witnesses,
    cover.choices,
    cover.decision,
    resolved.commitment
  );
}

/** Research-shaped inputs. Builds indexes internally. Callers cannot supply indexes. */
export function evaluateKarProjection(
  imageInput: unknown,
  graphInput: unknown,
  query: unknown,
  planInput: unknown
): KarResult {
  const prepared = prepareImage(imageInput);
  const graph = prepareGraph(graphInput);
  return evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput,
    graphInput,
    query,
    planInput,
  });
}

function requiredCoverage(plan: NonNullable<ReturnType<typeof validatePlan>>) {
  const coverage = zeroCoverage();
  for (const frontier of Object.keys(coverage) as (keyof typeof coverage)[]) {
    coverage[frontier] = {
      covered: 0,
      required:
        plan.coverageMode === 'requirements'
          ? plan.requirements[frontier].length
          : 1,
    };
  }
  return coverage;
}
