import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
import { expandLabelToTerms } from './claim_graph.js';

export type GraphQueryExpandOptions = {
  maxExtraTerms?: number;
  predicates?: string[];
};

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readMaxExtraTerms(opts: Record<string, unknown>): number {
  if (!hasOwn(opts, 'maxExtraTerms') || opts.maxExtraTerms === undefined) {
    return 12;
  }
  const value = opts.maxExtraTerms;
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0)
  ) {
    throw new RangeError('Invalid maxExtraTerms option.');
  }
  return value < 1 ? 1 : value;
}

function readPredicates(opts: Record<string, unknown>): Set<string> {
  if (!hasOwn(opts, 'predicates') || opts.predicates === undefined) {
    return new Set(['defined_as', 'is', 'mentions', 'ref']);
  }
  const raw = opts.predicates;
  if (!Array.isArray(raw)) {
    throw new TypeError('predicates option must be an array of strings.');
  }
  const out = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    if (!hasOwn(raw, i) || typeof raw[i] !== 'string') {
      throw new TypeError('predicates option must contain only strings.');
    }
    out.add(normalize(raw[i]));
  }
  return out;
}

export function expandQueryWithGraph(
  pack: Pack,
  queryString: string,
  opts: GraphQueryExpandOptions = {}
): string {
  if (!isPlainObject(opts)) {
    throw new TypeError('Graph query expansion options must be an object.');
  }
  const maxExtraTerms = readMaxExtraTerms(opts);
  const predicates = readPredicates(opts);
  if (typeof queryString !== 'string') {
    throw new TypeError('Query string must be a string.');
  }
  const graph = pack.claimGraph;
  if (!graph || graph.nodes.length === 0 || graph.edges.length === 0)
    return queryString;

  const qTokens = tokenize(queryString).map((t) => t.term);
  if (qTokens.length === 0) return queryString;

  const qSet = new Set(qTokens);
  const candidateNodeIds = new Set<string>();
  const rawLabelToId = graph.index?.labelToId;
  const labelEntries = (
    isPlainObject(rawLabelToId)
      ? Object.entries(rawLabelToId).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      : []
  ).sort((a, b) => cmpStr(a[0], b[0]));

  for (const [labelNorm, nodeId] of labelEntries) {
    if (qSet.has(labelNorm)) candidateNodeIds.add(nodeId);
  }
  for (const token of [...qTokens].sort(cmpStr)) {
    for (const [labelNorm, nodeId] of labelEntries) {
      if (labelNorm.startsWith(token)) candidateNodeIds.add(nodeId);
      if (candidateNodeIds.size >= maxExtraTerms * 4) break;
    }
    if (candidateNodeIds.size >= maxExtraTerms * 4) break;
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const rawOutIdx = graph.index?.out;
  const outIdx = isPlainObject(rawOutIdx) ? rawOutIdx : undefined;
  const extraTerms = new Set<string>();

  const sortedNodeIds = [...candidateNodeIds].sort(cmpStr);
  for (const nodeId of sortedNodeIds) {
    const rawEdgeIds =
      outIdx && hasOwn(outIdx, nodeId) ? outIdx[nodeId] : undefined;
    if (!Array.isArray(rawEdgeIds)) continue;
    const edgeIds = [...rawEdgeIds]
      .filter((id): id is string => typeof id === 'string')
      .sort(cmpStr);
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
  return `${queryString} ${[...extraTerms].sort(cmpStr).join(' ')}`.trim();
}
