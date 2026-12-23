import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}
function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type ClaimNode = {
  id: string;
  label: string;
  props?: Record<string, string>;
};

export type ClaimEdge = {
  id: string;
  from: string;
  p: string;
  to: string;
  evidence?: number[];
  actor?: string;
  ts?: number;
};

export type ClaimGraph = {
  version: 1;
  nodes: ClaimNode[];
  edges: ClaimEdge[];
  index?: {
    labelToId?: Record<string, string>;
    out?: Record<string, string[]>;
    in?: Record<string, string[]>;
  };
};

export function normalizeClaimLabel(label: string, maxLen = 200): string {
  const compact = normalize(label).replace(/\s+/g, ' ').trim();
  if (!Number.isFinite(maxLen)) {
    return maxLen === Infinity ? compact : '';
  }
  let limit = Math.trunc(maxLen);
  if (limit <= 0) return '';
  if (limit >= compact.length) return compact;
  const lastCode = compact.charCodeAt(limit - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    const nextCode = compact.charCodeAt(limit);
    if (nextCode >= 0xdc00 && nextCode <= 0xdfff) {
      limit -= 1;
    }
  }
  return compact.slice(0, limit).trimEnd();
}

export function computeNodeId(label: string): string {
  return `n_${hash32Hex(normalizeClaimLabel(label))}`;
}

export function computeEdgeId(
  from: string,
  p: string,
  to: string,
  evidence?: number[]
): string {
  const evidenceCsv = canonicalEvidence(evidence).join(',');
  return `e_${hash32Hex(`${from}\n${p}\n${to}\n${evidenceCsv}`)}`;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value);
}

function setOwn<T>(obj: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function pushEdge(
  adj: Record<string, string[]>,
  key: string,
  edgeId: string
): void {
  let list: string[];
  if (hasOwn(adj, key)) {
    list = adj[key];
  } else {
    list = [];
    setOwn(adj, key, list);
  }
  list.push(edgeId);
}

export function canonicalEvidence(evidence?: number[]): number[] {
  if (!Array.isArray(evidence) || evidence.length === 0) return [];
  const unique = new Set<number>();
  for (let i = 0; i < evidence.length; i++) {
    if (!hasOwn(evidence, i)) continue;
    const n = evidence[i];
    if (Number.isInteger(n) && n >= 0) unique.add(n === 0 ? 0 : n);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function buildGraphIndex(graph: ClaimGraph): ClaimGraph['index'] {
  const labelToId: Record<string, string> = {};
  const out: Record<string, string[]> = {};
  const inbound: Record<string, string[]> = {};

  for (const node of graph.nodes) {
    setOwn(labelToId, normalizeClaimLabel(node.label), node.id);
  }
  for (const edge of graph.edges) {
    pushEdge(out, edge.from, edge.id);
    pushEdge(inbound, edge.to, edge.id);
  }
  for (const key of Object.keys(out)) out[key].sort(cmpStr);
  for (const key of Object.keys(inbound)) inbound[key].sort(cmpStr);

  return { labelToId, out, in: inbound };
}

export function finalizeGraph(graph: ClaimGraph): ClaimGraph {
  const nodes = [...graph.nodes].sort((a, b) => cmpStr(a.id, b.id));
  const edges = [...graph.edges]
    .map((e) => ({ ...e, evidence: canonicalEvidence(e.evidence) }))
    .sort((a, b) => cmpStr(a.id, b.id));
  const out: ClaimGraph = { version: 1, nodes, edges };
  out.index = buildGraphIndex(out);
  return out;
}

export function getClaimGraph(pack: Pack): ClaimGraph | null {
  return pack.claimGraph ?? null;
}

function copyStringProps(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) return undefined;
  const props: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (typeof entry !== 'string') return undefined;
    setOwn(props, key, entry);
  }
  return props;
}

export function validateClaimGraph(input: unknown): ClaimGraph | null {
  if (!isPlainObject(input)) return null;
  if (
    !hasOwn(input, 'version') ||
    input.version !== 1 ||
    !hasOwn(input, 'nodes') ||
    !Array.isArray(input.nodes) ||
    !hasOwn(input, 'edges') ||
    !Array.isArray(input.edges)
  ) {
    return null;
  }
  const nodes: ClaimNode[] = [];
  for (let i = 0; i < input.nodes.length; i++) {
    if (!hasOwn(input.nodes, i)) return null;
    const raw = input.nodes[i];
    if (
      !isPlainObject(raw) ||
      !hasOwn(raw, 'id') ||
      typeof raw.id !== 'string' ||
      !hasOwn(raw, 'label') ||
      typeof raw.label !== 'string'
    ) {
      return null;
    }
    const node: ClaimNode = { id: raw.id, label: raw.label };
    if (hasOwn(raw, 'props') && raw.props !== undefined) {
      const props = copyStringProps(raw.props);
      if (!props) return null;
      node.props = props;
    }
    nodes.push(node);
  }
  const edges: ClaimEdge[] = [];
  for (let i = 0; i < input.edges.length; i++) {
    if (!hasOwn(input.edges, i)) return null;
    const raw = input.edges[i];
    if (
      !isPlainObject(raw) ||
      !hasOwn(raw, 'id') ||
      typeof raw.id !== 'string' ||
      !hasOwn(raw, 'from') ||
      typeof raw.from !== 'string' ||
      !hasOwn(raw, 'p') ||
      typeof raw.p !== 'string' ||
      !hasOwn(raw, 'to') ||
      typeof raw.to !== 'string'
    ) {
      return null;
    }
    const edge: ClaimEdge = {
      id: raw.id,
      from: raw.from,
      p: raw.p,
      to: raw.to,
    };
    if (hasOwn(raw, 'evidence') && raw.evidence !== undefined) {
      if (!Array.isArray(raw.evidence)) return null;
      edge.evidence = canonicalEvidence(raw.evidence as number[]);
    }
    if (hasOwn(raw, 'actor') && raw.actor !== undefined) {
      if (typeof raw.actor !== 'string') return null;
      edge.actor = raw.actor;
    }
    if (hasOwn(raw, 'ts') && raw.ts !== undefined) {
      if (typeof raw.ts !== 'number' || !Number.isFinite(raw.ts)) return null;
      edge.ts = raw.ts;
    }
    edges.push(edge);
  }
  return finalizeGraph({ version: 1, nodes, edges });
}

export function expandLabelToTerms(label: string): string[] {
  return tokenize(normalizeClaimLabel(label)).map((t) => t.term);
}

function hash32Hex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
