import { anchorRoot, resolveAnchor, type AnchorCommitment } from './anchor.js';
import { digest } from './canonicalize.js';
import { closeFrontiers, frontierRoot, frontierWitnessRoot } from './closure.js';
import { decisionRoot, evidenceSetRoot, selectCover } from './cover.js';
import { prepareGraph, prepareImage, semanticRootOf, unresolvedEvidence, type PreparedImage } from './graph.js';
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

const EMPTY_ANCHOR: AnchorCommitment = { mode: null, procedure: null, witness: null, nodes: [] };
const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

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
function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField<T = unknown>(record: Record<string, unknown>, key: string): T | undefined {
  return hasOwn(record, key) ? (record[key] as T) : undefined;
}

function isStrictDigest(value: unknown): value is string {
  return typeof value === 'string' && STRICT_DIGEST_RE.test(value);
}

function safeDigest(value: unknown): string {
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    return digest({ unserializable: true, type: typeof value });
  }
  try {
    return digest(value);
  } catch {
    return digest({ unserializable: true, type: typeof value });
  }
}

function snapshotPlanInput(
  value: unknown,
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: cloneJsonLike(value, new Set()) };
  } catch {
    return { ok: false };
  }
}

function cloneJsonLike(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    throw new TypeError('Non-JSON plan value.');
  }
  if (typeof value !== 'object') {
    throw new TypeError('Unsupported plan value.');
  }
  if (seen.has(value)) {
    throw new TypeError('Circular plan value.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const length = value.length;
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        const element = hasOwn(value, i) ? cloneJsonLike(value[i], seen) : undefined;
        Object.defineProperty(out, i, {
          value: element,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    const record = value as Record<string, unknown>;
    const out = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      Object.defineProperty(out, key, {
        value: cloneJsonLike(record[key], seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function isDenseObjectArray(value: unknown): value is Record<string, unknown>[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i)) return false;
    const item = value[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  }
  return true;
}

function isPreparedImage(value: unknown): value is PreparedImage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  const knowledgeRoot = ownField(rec, 'knowledgeRoot');
  const texts = ownField(rec, 'texts');
  return isStrictDigest(knowledgeRoot) && texts instanceof Map;
}

function isGraph(value: unknown): value is Graph {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  const knowledgeRoot = ownField(rec, 'knowledgeRoot');
  const nodes = ownField(rec, 'nodes');
  const relations = ownField(rec, 'relations');
  const bindings = ownField(rec, 'bindings');
  return (
    isStrictDigest(knowledgeRoot) &&
    isDenseObjectArray(nodes) &&
    nodes.every((node) => typeof ownField(node, 'id') === 'string') &&
    isDenseObjectArray(relations) &&
    isDenseObjectArray(bindings)
  );
}

function isKarIndexes(value: unknown): value is KarIndexes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    ownField(rec, 'nodeById') instanceof Map &&
    ownField(rec, 'relationsByFrom') instanceof Map &&
    ownField(rec, 'bindingsByNode') instanceof Map &&
    ownField(rec, 'bindingsByEvidence') instanceof Map &&
    ownField(rec, 'evidenceById') instanceof Map
  );
}

export function evaluateBound(input: BoundInputs): KarResult {
  const record: Record<string, unknown> =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as unknown as Record<string, unknown>)
      : {};
  const query = ownField(record, 'query');
  const rawPlanInput = ownField(record, 'planInput');
  const imageInput = ownField(record, 'imageInput');
  const graphInput = ownField(record, 'graphInput');
  const rawPrepared = ownField(record, 'prepared');
  const preparedImage = isPreparedImage(rawPrepared) ? rawPrepared : null;
  const rawGraph = ownField(record, 'graph');
  const graph = isGraph(rawGraph) ? rawGraph : null;
  const rawIndexes = ownField(record, 'indexes');
  const indexes = isKarIndexes(rawIndexes) ? rawIndexes : null;
  const rawSemanticRoot = ownField(record, 'semanticRoot');
  const providedSemanticRoot = isStrictDigest(rawSemanticRoot) ? rawSemanticRoot : undefined;

  const planSnapshot = snapshotPlanInput(rawPlanInput);
  const queryRoot = digest(typeof query === 'string' ? query : null);
  const planRoot = planSnapshot.ok
    ? safeDigest(planSnapshot.value ?? null)
    : safeDigest(rawPlanInput ?? null);
  const knowledgeRoot = preparedImage
    ? preparedImage.knowledgeRoot
    : safeDigest({ invalidImage: true, image: imageInput ?? null });
  let semanticRoot: string;
  if (graph) {
    if (providedSemanticRoot) {
      semanticRoot = providedSemanticRoot;
    } else {
      try {
        semanticRoot = semanticRootOf(graph);
      } catch {
        semanticRoot = safeDigest({ invalid: true, graph: graphInput ?? null });
      }
    }
  } else {
    semanticRoot = safeDigest({ invalid: true, graph: graphInput ?? null });
  }
  const plan = planSnapshot.ok ? validatePlan(planSnapshot.value) : null;

  const emit = (
    status: Status,
    evidenceIds: string[] = [],
    frontiers = emptyFrontiers(),
    witnesses: Witness[] = [],
    choices: EvidenceChoice[] = [],
    decision?: Decision,
    commitment: AnchorCommitment = EMPTY_ANCHOR,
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
  if (graph.knowledgeRoot !== preparedImage.knowledgeRoot || unresolvedEvidence(graph, preparedImage.texts)) {
    return emit('GRAPH_NOT_BOUND');
  }
  if (plan.lexical) {
    for (const evidenceId of plan.lexical.evidenceIds) {
      if (!preparedImage.texts.has(evidenceId)) return emit('GRAPH_NOT_BOUND');
    }
  }

  const nodeIds = indexes?.nodeById ?? new Set(graph.nodes.map((node) => node.id));
  const resolved = resolveAnchor(query, nodeIds, plan.anchor);
  if (plan.anchor.mode === 'recompute' && plan.anchor.procedure !== 'member-id-v1') {
    return emit('PLAN_INVALID', [], emptyFrontiers(), [], [], undefined, resolved.commitment);
  }
  if (resolved.rejected) return emit('ANCHOR_REJECTED', [], emptyFrontiers(), [], [], undefined, resolved.commitment);

  const closed = closeFrontiers(graph, plan, resolved.commitment.nodes, indexes ?? undefined);
  if (!closed.ok) return emit('CLOSURE_BOUND_EXCEEDED', [], emptyFrontiers(), [], [], undefined, resolved.commitment);

  const cover = selectCover(plan, closed.admissions, preparedImage.texts);
  return emit(cover.status, cover.evidenceIds, closed.frontiers, closed.witnesses, cover.choices, cover.decision, resolved.commitment);
}

/** Research-shaped inputs. Builds indexes internally. Callers cannot supply indexes. */
export function evaluateKarProjection(imageInput: unknown, graphInput: unknown, query: unknown, planInput: unknown): KarResult {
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
      required: plan.coverageMode === 'requirements' ? plan.requirements[frontier].length : 1,
    };
  }
  return coverage;
}
