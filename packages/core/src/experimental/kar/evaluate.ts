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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/**
 * Frozen evaluation order. Indexes are execution-only.
 * Roots are hashed from the canonical objects, not from the indexes.
 */
export function evaluateBound(input: BoundInputs): KarResult {
  if (!isPlainRecord(input)) {
    throw new TypeError('evaluateBound requires a plain BoundInputs object.');
  }
  const query = ownProp(input, 'query');
  const planInput = ownProp(input, 'planInput');
  const preparedImage = (ownProp(input, 'prepared') ?? null) as PreparedImage | null;
  const graph = (ownProp(input, 'graph') ?? null) as Graph | null;
  const indexes = (ownProp(input, 'indexes') ?? null) as KarIndexes | null;
  const imageInput = ownProp(input, 'imageInput');
  const graphInput = ownProp(input, 'graphInput');
  const rawKnowledgeRoot = ownProp(input, 'knowledgeRoot');
  const rawSemanticRoot = ownProp(input, 'semanticRoot');
  if (rawKnowledgeRoot !== undefined && (typeof rawKnowledgeRoot !== 'string' || rawKnowledgeRoot.trim().length === 0)) {
    throw new TypeError('evaluateBound knowledgeRoot must be a non-empty string when provided.');
  }
  if (rawSemanticRoot !== undefined && (typeof rawSemanticRoot !== 'string' || rawSemanticRoot.trim().length === 0)) {
    throw new TypeError('evaluateBound semanticRoot must be a non-empty string when provided.');
  }

  const queryRoot = digest(typeof query === 'string' ? query : null);
  const planRoot = digest(planInput ?? null);
  const knowledgeRoot = rawKnowledgeRoot
    ?? (preparedImage ? preparedImage.knowledgeRoot : digest({ invalidImage: true, image: imageInput ?? null }));
  const semanticRoot = rawSemanticRoot
    ?? (graph ? semanticRootOf(graph) : digest({ invalid: true, graph: graphInput ?? null }));
  const plan = validatePlan(planInput);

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
