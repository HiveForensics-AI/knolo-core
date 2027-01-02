import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_WEB_SLOTS = new WeakSet<object>();

type NodeUtilTypesSubset = {
  isNativeError?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    return proc?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;

const DIRECT_INDEX_SCAN_LIMIT = 256;

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isCanonicalArrayIndex(key: string, len: number): boolean {
  if (key.length === 0 || key.length > 10) return false;
  const idx = Number(key);
  return Number.isInteger(idx) && idx >= 0 && idx < len && String(idx) === key;
}

function hasWebBuiltinSlot(value: object): boolean {
  if (!URL_HREF && !URL_SEARCH_PARAMS_HAS) return false;
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        // not a URL
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        // not a URLSearchParams
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  return false;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (NODE_UTIL_TYPES?.isNativeError?.(value)) return true;
    if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isGeneratorObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isExternal?.(value)) return true;
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltinSlot(value)) return true;
    return false;
  } catch {
    return true;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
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
  if (!isArraySafe(evidence)) return [];
  try {
    const len = evidence.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len <= 0 ||
      Object.is(len, -0)
    ) {
      return [];
    }
    const unique = new Set<number>();
    if (len <= DIRECT_INDEX_SCAN_LIMIT) {
      for (let i = 0; i < len; i++) {
        if (!Object.is(evidence.length, len)) return [];
        if (!hasOwn(evidence, i)) continue;
        const n = evidence[i];
        if (!Object.is(evidence.length, len)) return [];
        if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) {
          unique.add(n === 0 ? 0 : n);
        }
      }
    } else {
      const keys = OBJ_GET_OWN_PROPERTY_NAMES(evidence);
      for (let k = 0; k < keys.length; k++) {
        const key = keys[k];
        if (!isCanonicalArrayIndex(key, len)) continue;
        if (!Object.is(evidence.length, len)) return [];
        if (!hasOwn(evidence, key)) continue;
        const n = evidence[key as unknown as number];
        if (!Object.is(evidence.length, len)) return [];
        if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) {
          unique.add(n === 0 ? 0 : n);
        }
      }
    }
    if (!Object.is(evidence.length, len)) return [];
    return Array.from(unique).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

function readValidatedEvidence(rawEvidence: unknown[]): number[] | null {
  const evLen = rawEvidence.length;
  if (
    typeof evLen !== 'number' ||
    !Number.isSafeInteger(evLen) ||
    evLen < 0 ||
    Object.is(evLen, -0)
  ) {
    return null;
  }
  if (
    evLen > 0 &&
    (!hasOwn(rawEvidence, 0) || !hasOwn(rawEvidence, evLen - 1))
  ) {
    return null;
  }
  const unique = new Set<number>();
  for (let i = 0; i < evLen; i++) {
    if (!Object.is(rawEvidence.length, evLen)) return null;
    if (!hasOwn(rawEvidence, i)) return null;
    const n = rawEvidence[i];
    if (!Object.is(rawEvidence.length, evLen)) return null;
    if (
      typeof n !== 'number' ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      Object.is(n, -0)
    ) {
      return null;
    }
    unique.add(n);
  }
  if (!Object.is(rawEvidence.length, evLen)) return null;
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
  for (const key of OBJ_KEYS(value)) {
    const entry = value[key];
    if (typeof entry !== 'string') return undefined;
    setOwn(props, key, entry);
  }
  return props;
}

export function validateClaimGraph(input: unknown): ClaimGraph | null {
  try {
    if (!isPlainObject(input)) return null;
    if (
      !hasOwn(input, 'version') ||
      !hasOwn(input, 'nodes') ||
      !hasOwn(input, 'edges')
    ) {
      return null;
    }
    const version = input.version;
    const rawNodes = input.nodes;
    const rawEdges = input.edges;
    if (version !== 1 || !isArraySafe(rawNodes) || !isArraySafe(rawEdges)) {
      return null;
    }
    const nodeLen = rawNodes.length;
    if (
      typeof nodeLen !== 'number' ||
      !Number.isSafeInteger(nodeLen) ||
      nodeLen < 0 ||
      Object.is(nodeLen, -0)
    ) {
      return null;
    }
    if (
      nodeLen > 0 &&
      (!hasOwn(rawNodes, 0) || !hasOwn(rawNodes, nodeLen - 1))
    ) {
      return null;
    }
    const nodes: ClaimNode[] = [];
    for (let i = 0; i < nodeLen; i++) {
      if (!Object.is(rawNodes.length, nodeLen)) return null;
      if (!hasOwn(rawNodes, i)) return null;
      const raw = rawNodes[i];
      if (!Object.is(rawNodes.length, nodeLen)) return null;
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
    if (!Object.is(rawNodes.length, nodeLen)) return null;
    const edgeLen = rawEdges.length;
    if (
      typeof edgeLen !== 'number' ||
      !Number.isSafeInteger(edgeLen) ||
      edgeLen < 0 ||
      Object.is(edgeLen, -0)
    ) {
      return null;
    }
    if (
      edgeLen > 0 &&
      (!hasOwn(rawEdges, 0) || !hasOwn(rawEdges, edgeLen - 1))
    ) {
      return null;
    }
    const edges: ClaimEdge[] = [];
    for (let i = 0; i < edgeLen; i++) {
      if (!Object.is(rawEdges.length, edgeLen)) return null;
      if (!hasOwn(rawEdges, i)) return null;
      const raw = rawEdges[i];
      if (!Object.is(rawEdges.length, edgeLen)) return null;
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
          if (!isArraySafe(rawEvidence)) return null;
          const evidence = readValidatedEvidence(rawEvidence);
          if (!evidence) return null;
          edge.evidence = evidence;
        }
      }
      if (hasOwn(raw, 'actor')) {
        const rawActor = raw.actor;
        if (rawActor !== undefined) {
          if (typeof rawActor !== 'string') return null;
          edge.actor = rawActor;
        }
      }
      if (hasOwn(raw, 'ts')) {
        const rawTs = raw.ts;
        if (rawTs !== undefined) {
          if (
            typeof rawTs !== 'number' ||
            !Number.isFinite(rawTs) ||
            Object.is(rawTs, -0)
          ) {
            return null;
          }
          edge.ts = rawTs;
        }
      }
      edges.push(edge);
    }
    if (!Object.is(rawEdges.length, edgeLen)) return null;
    return finalizeGraph({ version: 1, nodes, edges });
  } catch {
    return null;
  }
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
