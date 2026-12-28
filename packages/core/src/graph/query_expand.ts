import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
import { expandLabelToTerms } from './claim_graph.js';

export type GraphQueryExpandOptions = {
  maxExtraTerms?: number;
  predicates?: string[];
};

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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
  const rawLabelToId = graph.index?.labelToId;
  const labelEntries: [string, string][] = [];
  if (rawLabelToId && typeof rawLabelToId === 'object') {
    for (const labelNorm of Object.keys(rawLabelToId)) {
      const nodeId = rawLabelToId[labelNorm];
      if (typeof nodeId === 'string') labelEntries.push([labelNorm, nodeId]);
    }
    labelEntries.sort((a, b) => compareCodeUnits(a[0], b[0]));
  }

  for (const [labelNorm, nodeId] of labelEntries) {
    if (qSet.has(labelNorm)) candidateNodeIds.add(nodeId);
  }
  for (const token of [...qTokens].sort(compareCodeUnits)) {
    for (const [labelNorm, nodeId] of labelEntries) {
      if (labelNorm.startsWith(token)) candidateNodeIds.add(nodeId);
      if (candidateNodeIds.size >= maxExtraTerms * 4) break;
    }
    if (candidateNodeIds.size >= maxExtraTerms * 4) break;
  }

  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const rawOutIdx = graph.index?.out;
  const outIdx = rawOutIdx && typeof rawOutIdx === 'object' ? rawOutIdx : null;
  const extraTerms = new Set<string>();
  const expandedTargets = new Set<string>();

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
      if (!edge || expandedTargets.has(edge.to) || !predicates.has(normalize(edge.p))) continue;
      // Many documents can cite the same target. The first allowed edge
      // contributes all its terms, or exhausts the query's term budget.
      expandedTargets.add(edge.to);
      const target = graph.nodes.find((n) => n.id === edge.to);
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
