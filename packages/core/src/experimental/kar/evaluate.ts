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

/**
 * Frozen evaluation order. Indexes are execution-only.
 * Roots are hashed from the canonical objects, not from the indexes.
 */
function ownField<T = unknown>(record: Record<string, unknown>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? (record[key] as T) : undefined;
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

function isPreparedImage(value: unknown): value is PreparedImage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return typeof rec.knowledgeRoot === 'string' && rec.texts instanceof Map;
}

function isGraph(value: unknown): value is Graph {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.knowledgeRoot === 'string' &&
    Array.isArray(rec.nodes) &&
    Array.isArray(rec.relations) &&
    Array.isArray(rec.bindings)
  );
}

function isKarIndexes(value: unknown): value is KarIndexes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return rec.nodeById instanceof Map && rec.relationsByFrom instanceof Map;
}

export function evaluateBound(input: BoundInputs): KarResult {
  const record: Record<string, unknown> =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as unknown as Record<string, unknown>)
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
  const rawKnowledgeRoot = ownField(record, 'knowledgeRoot');
  const providedKnowledgeRoot =
    typeof rawKnowledgeRoot === 'string' && rawKnowledgeRoot.length > 0 ? rawKnowledgeRoot : undefined;
  const rawSemanticRoot = ownField(record, 'semanticRoot');
  const providedSemanticRoot =
    typeof rawSemanticRoot === 'string' && rawSemanticRoot.length > 0 ? rawSemanticRoot : undefined;

  const queryRoot = digest(typeof query === 'string' ? query : null);
  const planRoot = safeDigest(planInput ?? null);
  const knowledgeRoot = providedKnowledgeRoot
    ?? (preparedImage ? preparedImage.knowledgeRoot : safeDigest({ invalidImage: true, image: imageInput ?? null }));
  const semanticRoot = providedSemanticRoot
    ?? (graph ? semanticRootOf(graph) : safeDigest({ invalid: true, graph: graphInput ?? null }));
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

const UNSERIALIZABLE_PROJECTION_INPUT: unknown = { unserializable: 0n };
function isErrorBrand(value: object): boolean {
  const errorIsError = (Error as unknown as { isError?: (v: unknown) => boolean }).isError;
  if (typeof errorIsError === 'function' && errorIsError(value)) return true;
  if (value instanceof Error) return true;
  try {
    if (Object.prototype.toString.call(value) === '[object Error]') return true;
  } catch {
    return true;
  }
  if (typeof errorIsError !== 'function' && typeof structuredClone === 'function') {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

const MAX_PROJECTION_ARRAY_LENGTH = 1_000_000;

function snapshotProjectionValue(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    throw new TypeError('Unsupported projection input value.');
  }
  if (seen.has(value)) {
    throw new TypeError('Circular projection input.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const length = value.length;
      if (!Number.isSafeInteger(length) || length < 0 || length > MAX_PROJECTION_ARRAY_LENGTH) {
        throw new TypeError('Invalid array length in projection input.');
      }
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        if (value.length !== length) {
          throw new TypeError('Projection input array mutated during snapshot.');
        }
        const element = Object.prototype.hasOwnProperty.call(value, i)
          ? snapshotProjectionValue(value[i], seen)
          : null;
        if (value.length !== length) {
          throw new TypeError('Projection input array mutated during snapshot.');
        }
        Object.defineProperty(out, i, {
          value: element,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if ((proto !== Object.prototype && proto !== null) || isErrorBrand(value)) {
      throw new TypeError('Unsupported non-plain object in projection input.');
    }
    const record = value as Record<string, unknown>;
    const out = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      Object.defineProperty(out, key, {
        value: snapshotProjectionValue(record[key], seen),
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

function snapshotProjectionInput(value: unknown): unknown {
  try {
    return snapshotProjectionValue(value, new Set());
  } catch {
    return UNSERIALIZABLE_PROJECTION_INPUT;
  }
}

/** Research-shaped inputs. Builds indexes internally. Callers cannot supply indexes. */
export function evaluateKarProjection(imageInput: unknown, graphInput: unknown, query: unknown, planInput: unknown): KarResult {
  const imageSnapshot = snapshotProjectionInput(imageInput);
  const graphSnapshot = snapshotProjectionInput(graphInput);
  const prepared = prepareImage(imageSnapshot);
  const graph = prepareGraph(graphSnapshot);
  return evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput: imageSnapshot,
    graphInput: graphSnapshot,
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
