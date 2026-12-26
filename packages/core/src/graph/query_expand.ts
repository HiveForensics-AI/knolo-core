import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
import {
  expandLabelToTerms,
  type ClaimEdge,
  type ClaimGraph,
  type ClaimNode,
} from './claim_graph.js';

export type GraphQueryExpandOptions = {
  maxExtraTerms?: number;
  predicates?: string[];
};

type GraphLookupCache = {
  nodesRef: ClaimNode[];
  nodesLen: number;
  edgesRef: ClaimEdge[];
  edgesLen: number;
  labelToIdRef: Record<string, string> | undefined;
  nodeById: Map<string, ClaimNode>;
  edgeById: Map<string, ClaimEdge>;
  labelEntries: [string, string][];
};

const graphLookupCache = new WeakMap<ClaimGraph, GraphLookupCache>();

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function lowerBound(entries: [string, string][], target: string): number {
  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (entries[mid][0] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function getGraphLookup(graph: ClaimGraph): GraphLookupCache {
  const rawLabelToId = graph.index?.labelToId;
  const labelToIdRef =
    rawLabelToId && typeof rawLabelToId === 'object' ? rawLabelToId : undefined;
  const cached = graphLookupCache.get(graph);
  if (
    cached &&
    cached.nodesRef === graph.nodes &&
    cached.nodesLen === graph.nodes.length &&
    cached.edgesRef === graph.edges &&
    cached.edgesLen === graph.edges.length &&
    cached.labelToIdRef === labelToIdRef
  ) {
    return cached;
  }

  const labelEntries: [string, string][] = [];
  if (labelToIdRef) {
    const keys = Object.keys(labelToIdRef);
    for (let i = 0; i < keys.length; i++) {
      const labelNorm = keys[i];
      const nodeId = labelToIdRef[labelNorm];
      if (typeof nodeId === 'string') labelEntries.push([labelNorm, nodeId]);
    }
    labelEntries.sort((a, b) => compareCodeUnits(a[0], b[0]));
  }

  const nodeById = new Map<string, ClaimNode>();
  for (let i = 0; i < graph.nodes.length; i++) {
    const node = graph.nodes[i];
    if (node && !nodeById.has(node.id)) {
      nodeById.set(node.id, node);
    }
  }

  const edgeById = new Map<string, ClaimEdge>();
  for (let i = 0; i < graph.edges.length; i++) {
    const edge = graph.edges[i];
    if (edge) {
      edgeById.set(edge.id, edge);
    }
  }

  const entry: GraphLookupCache = {
    nodesRef: graph.nodes,
    nodesLen: graph.nodes.length,
    edgesRef: graph.edges,
    edgesLen: graph.edges.length,
    labelToIdRef,
    nodeById,
    edgeById,
    labelEntries,
  };
  graphLookupCache.set(graph, entry);
  return entry;
}

export function expandQueryWithGraph(
  pack: Pack,
  queryString: string,
  opts: GraphQueryExpandOptions = {}
): string {
  const graph = pack.claimGraph;
  if (!graph || graph.nodes.length === 0 || graph.edges.length === 0)
    return queryString;

  const rawMax = opts.maxExtraTerms;
  const maxExtraTerms =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(1, Math.trunc(rawMax))
      : 12;
  const predicates = new Set(
    (opts.predicates ?? ['defined_as', 'is', 'mentions', 'ref']).map((p) =>
      normalize(p)
    )
  );
  const qTokens = tokenize(queryString).map((t) => t.term);
  if (qTokens.length === 0) return queryString;

  const qSet = new Set(qTokens);
  const candidateNodeIds = new Set<string>();
  const candidateCap = maxExtraTerms * 4;
  const { labelToIdRef, labelEntries, nodeById, edgeById } =
    getGraphLookup(graph);

  if (labelToIdRef) {
    for (const token of qSet) {
      if (hasOwn(labelToIdRef, token)) {
        const nodeId = labelToIdRef[token];
        if (typeof nodeId === 'string') candidateNodeIds.add(nodeId);
      }
    }
  }

  if (labelEntries.length > 0 && candidateNodeIds.size < candidateCap) {
    const sortedTokens = [...qSet].sort(compareCodeUnits);
    for (let t = 0; t < sortedTokens.length; t++) {
      const token = sortedTokens[t];
      let idx = lowerBound(labelEntries, token);
      while (idx < labelEntries.length) {
        const [labelNorm, nodeId] = labelEntries[idx];
        if (!labelNorm.startsWith(token)) break;
        candidateNodeIds.add(nodeId);
        if (candidateNodeIds.size >= candidateCap) break;
        idx += 1;
      }
      if (candidateNodeIds.size >= candidateCap) break;
    }
  }

  const rawOutIdx = graph.index?.out;
  const outIdx = rawOutIdx && typeof rawOutIdx === 'object' ? rawOutIdx : null;
  const extraTerms = new Set<string>();

  const sortedNodeIds = [...candidateNodeIds].sort(compareCodeUnits);
  for (const nodeId of sortedNodeIds) {
    const rawEdgeIds =
      outIdx !== null && hasOwn(outIdx, nodeId) ? outIdx[nodeId] : undefined;
    const edgeIds: string[] = [];
    if (Array.isArray(rawEdgeIds)) {
      for (let i = 0; i < rawEdgeIds.length; i++) {
        if (!hasOwn(rawEdgeIds, i)) continue;
        const edgeId = rawEdgeIds[i];
        if (typeof edgeId === 'string') edgeIds.push(edgeId);
      }
      edgeIds.sort(compareCodeUnits);
    }
    for (const edgeId of edgeIds) {
      const edge = edgeById.get(edgeId);
      if (!edge || !predicates.has(normalize(edge.p))) continue;
      const target = nodeById.get(edge.to);
      if (!target) continue;
      for (const term of expandLabelToTerms(target.label)) {
        if (!qSet.has(term)) extraTerms.add(term);
        if (extraTerms.size >= maxExtraTerms) break;
      }
      if (extraTerms.size >= maxExtraTerms) break;
    }
    if (extraTerms.size >= maxExtraTerms) break;
  }

  if (extraTerms.size === 0) return queryString;
  return `${queryString} ${[...extraTerms].sort(compareCodeUnits).join(' ')}`.trim();
}
