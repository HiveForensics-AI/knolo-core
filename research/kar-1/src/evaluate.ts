import { createHash } from 'node:crypto';
import { types } from 'node:util';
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
} from './graph.js';
import { validatePlan } from './plan.js';
import {
  KAR_VERSION,
  emptyFrontiers,
  zeroCoverage,
  type Decision,
  type EvidenceChoice,
  type KarResult,
  type Status,
  type Witness,
} from './types.js';

const MAX_UNTRUSTED_DEPTH = 128;
const MAX_UNTRUSTED_NODES = 100_000;

export const EMPTY_ANCHOR: AnchorCommitment = Object.freeze({
  mode: null,
  procedure: null,
  witness: null,
  nodes: Object.freeze([]) as unknown as string[],
});

interface SnapshotBudget {
  remaining: number;
}

type SnapshotResult = { ok: true; value: unknown } | { ok: false };

function snapshotUntrustedInner(
  value: unknown,
  seen: Set<object>,
  depth: number,
  state: SnapshotBudget
): SnapshotResult {
  if (state.remaining <= 0) return { ok: false };
  state.remaining -= 1;

  if (value === null) return { ok: true, value: null };
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return { ok: true, value };
  if (kind === 'number') {
    if (!Number.isFinite(value)) return { ok: false };
    return { ok: true, value: Object.is(value, -0) ? 0 : value };
  }
  if (
    value === undefined ||
    kind === 'function' ||
    kind === 'symbol' ||
    kind === 'bigint'
  ) {
    return { ok: false };
  }

  if (depth > MAX_UNTRUSTED_DEPTH) return { ok: false };

  const obj = value as object;
  if (seen.has(obj)) return { ok: false };

  if (types.isProxy(obj)) return { ok: false };
  if (types.isStringObject(obj)) return { ok: false };

  let isArray: boolean;
  try {
    isArray = Array.isArray(obj);
  } catch {
    return { ok: false };
  }

  let isView = false;
  try {
    isView = ArrayBuffer.isView(obj);
  } catch {
    return { ok: false };
  }
  if (isView) return { ok: false };

  seen.add(obj);
  try {
    if (isArray) {
      const arr = obj as unknown[];
      let len: number;
      try {
        len = arr.length;
      } catch {
        return { ok: false };
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        len > state.remaining
      ) {
        return { ok: false };
      }
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let hasIndex: boolean;
        try {
          hasIndex = Object.prototype.hasOwnProperty.call(arr, i);
        } catch {
          return { ok: false };
        }
        if (!hasIndex) return { ok: false };
        let item: unknown;
        try {
          item = arr[i];
        } catch {
          return { ok: false };
        }
        const snapped = snapshotUntrustedInner(item, seen, depth + 1, state);
        if (!snapped.ok) return { ok: false };
        out.push(snapped.value);
      }
      return { ok: true, value: out };
    }

    const record = obj as Record<string, unknown>;
    let keys: string[];
    try {
      keys = Object.keys(record);
    } catch {
      return { ok: false };
    }
    if (keys.length > state.remaining) return { ok: false };

    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let prop: unknown;
      try {
        prop = record[key];
      } catch {
        return { ok: false };
      }
      if (prop === undefined) {
        if (state.remaining <= 0) return { ok: false };
        state.remaining -= 1;
        Object.defineProperty(out, key, {
          value: undefined,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        continue;
      }
      const snapped = snapshotUntrustedInner(prop, seen, depth + 1, state);
      if (!snapped.ok) return { ok: false };
      Object.defineProperty(out, key, {
        value: snapped.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(obj);
  }
}

function snapshotUntrustedJson(value: unknown): SnapshotResult {
  return snapshotUntrustedInner(value, new Set<object>(), 0, {
    remaining: MAX_UNTRUSTED_NODES,
  });
}

function snapshotNullableUntrusted(value: unknown): SnapshotResult {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  return snapshotUntrustedJson(value);
}

function unserializableDigest(inputRole: 'plan' | 'image' | 'graph'): string {
  return `sha256-${createHash('sha256').update(`kar-1:unserializable:${inputRole}`).digest('hex')}`;
}

function safeDigestSnapshot(
  snapshot: unknown,
  inputRole: 'plan' | 'image' | 'graph',
  wrap?: (snapped: unknown) => unknown
): { ok: boolean; root: string } {
  try {
    const payload = wrap ? wrap(snapshot) : snapshot;
    return {
      ok: true,
      root: digest(payload),
    };
  } catch {
    return {
      ok: false,
      root: unserializableDigest(inputRole),
    };
  }
}

function safePrepareImage(
  imageInput: unknown
): ReturnType<typeof prepareImage> {
  try {
    return prepareImage(imageInput);
  } catch {
    return null;
  }
}

function safePrepareGraph(
  graphInput: unknown
): ReturnType<typeof prepareGraph> {
  try {
    return prepareGraph(graphInput);
  } catch {
    return null;
  }
}

function safeValidatePlan(planInput: unknown): ReturnType<typeof validatePlan> {
  try {
    return validatePlan(planInput);
  } catch {
    return null;
  }
}

export function evaluate(
  imageInput: unknown,
  graphInput: unknown,
  query: unknown,
  planInput: unknown
): KarResult {
  const queryRoot = digest(typeof query === 'string' ? query : null);

  const planSnap = snapshotNullableUntrusted(planInput);
  const planDigest = planSnap.ok
    ? safeDigestSnapshot(planSnap.value, 'plan')
    : { ok: false, root: unserializableDigest('plan') };
  const planRoot = planDigest.root;
  const plan =
    planSnap.ok && planDigest.ok ? safeValidatePlan(planSnap.value) : null;

  const imageSnap = snapshotNullableUntrusted(imageInput);
  const preparedImage = imageSnap.ok ? safePrepareImage(imageSnap.value) : null;
  const knowledgeRoot = preparedImage
    ? preparedImage.knowledgeRoot
    : imageSnap.ok
      ? safeDigestSnapshot(imageSnap.value, 'image', (image) => ({
          invalidImage: true,
          image,
        })).root
      : unserializableDigest('image');

  const graphSnap = snapshotNullableUntrusted(graphInput);
  const graph = graphSnap.ok ? safePrepareGraph(graphSnap.value) : null;
  const semanticRoot = graph
    ? semanticRootOf(graph)
    : graphSnap.ok
      ? safeDigestSnapshot(graphSnap.value, 'graph', (rawGraph) => ({
          invalid: true,
          graph: rawGraph,
        })).root
      : unserializableDigest('graph');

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

  const nodeIds = new Set(graph.nodes.map((node) => node.id));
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

  const closed = closeFrontiers(graph, plan, resolved.commitment.nodes);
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
