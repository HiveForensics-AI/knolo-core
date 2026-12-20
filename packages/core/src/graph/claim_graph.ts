import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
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

const OBJECT_TO_STRING = Object.prototype.toString;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const EXOTIC_BRAND_CHECKS: readonly ((value: object) => void)[] = [
  (v) => Date.prototype.getTime.call(v),
  (v) => RegExp.prototype.exec.call(v, ''),
  (v) => Map.prototype.has.call(v, undefined),
  (v) => Set.prototype.has.call(v, undefined),
  (v) => WeakMap.prototype.has.call(v, {}),
  (v) => WeakSet.prototype.has.call(v, {}),
  (v) => Number.prototype.valueOf.call(v),
  (v) => String.prototype.valueOf.call(v),
  (v) => Boolean.prototype.valueOf.call(v),
  (v) => BigInt.prototype.valueOf.call(v),
  (v) => Symbol.prototype.valueOf.call(v),
];

function hasExoticInternalSlot(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  const isErrorFn = (Error as unknown as { isError?: (input: unknown) => boolean }).isError;
  if (typeof isErrorFn === 'function' && isErrorFn(value)) return true;
  if (!hasOwn(value, Symbol.toStringTag) && OBJECT_TO_STRING.call(value) !== '[object Object]') {
    return true;
  }
  for (const check of EXOTIC_BRAND_CHECKS) {
    try {
      check(value);
      return true;
    } catch {
      // expected TypeError on plain objects
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticInternalSlot(value);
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
  if (!hasOwn(input, 'version') || !hasOwn(input, 'nodes') || !hasOwn(input, 'edges')) {
    return null;
  }
  const version = input.version;
  const rawNodes = input.nodes;
  const rawEdges = input.edges;
  if (version !== 1 || !Array.isArray(rawNodes) || !Array.isArray(rawEdges)) {
    return null;
  }
  const nodes: ClaimNode[] = [];
  const nodeCount = rawNodes.length;
  for (let i = 0; i < nodeCount; i++) {
    if (!hasOwn(rawNodes, i)) return null;
    const raw = rawNodes[i];
    if (rawNodes.length !== nodeCount) return null;
    if (!isPlainObject(raw) || !hasOwn(raw, 'id') || !hasOwn(raw, 'label')) {
      return null;
    }
    const id = raw.id;
    const label = raw.label;
    if (typeof id !== 'string' || typeof label !== 'string') {
      return null;
    }
    const node: ClaimNode = { id, label };
    if (hasOwn(raw, 'props')) {
      const rawProps = raw.props;
      if (rawProps !== undefined) {
        const props = copyStringProps(rawProps);
        if (!props) return null;
        node.props = props;
      }
    }
    nodes.push(node);
  }
  const edges: ClaimEdge[] = [];
  const edgeCount = rawEdges.length;
  for (let i = 0; i < edgeCount; i++) {
    if (!hasOwn(rawEdges, i)) return null;
    const raw = rawEdges[i];
    if (rawEdges.length !== edgeCount) return null;
    if (
      !isPlainObject(raw) ||
      !hasOwn(raw, 'id') ||
      !hasOwn(raw, 'from') ||
      !hasOwn(raw, 'p') ||
      !hasOwn(raw, 'to')
    ) {
      return null;
    }
    const id = raw.id;
    const from = raw.from;
    const p = raw.p;
    const to = raw.to;
    if (
      typeof id !== 'string' ||
      typeof from !== 'string' ||
      typeof p !== 'string' ||
      typeof to !== 'string'
    ) {
      return null;
    }
    const edge: ClaimEdge = { id, from, p, to };
    if (hasOwn(raw, 'evidence')) {
      const rawEvidence = raw.evidence;
      if (rawEvidence !== undefined) {
        if (!Array.isArray(rawEvidence)) return null;
        edge.evidence = canonicalEvidence(rawEvidence as number[]);
      }
    }
    if (hasOwn(raw, 'actor')) {
      const actor = raw.actor;
      if (actor !== undefined) {
        if (typeof actor !== 'string') return null;
        edge.actor = actor;
      }
    }
    if (hasOwn(raw, 'ts')) {
      const ts = raw.ts;
      if (ts !== undefined) {
        if (typeof ts !== 'number' || !Number.isFinite(ts) || Object.is(ts, -0)) return null;
        edge.ts = ts;
      }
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
