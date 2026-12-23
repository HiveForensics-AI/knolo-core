import { normalize, tokenize } from '../tokenize.js';
import type { Pack } from '../pack.runtime.js';

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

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

function isArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function hasErrorBrand(value: object): boolean {
  try {
    if (typeof ERROR_IS_ERROR === 'function') {
      return ERROR_IS_ERROR(value);
    }
    if (hasOwn(value, Symbol.toStringTag)) return false;
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return false;
    }
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
  } catch {
    return true;
  }
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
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
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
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
  try {
    if (!isArray(evidence)) return [];
    const len = evidence.length;
    if (typeof len !== 'number' || !Number.isSafeInteger(len) || len <= 0) {
      return [];
    }
    const unique = new Set<number>();
    for (let i = 0; i < len; i++) {
      if (!hasOwn(evidence, i)) continue;
      const n = evidence[i];
      if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) {
        unique.add(n === 0 ? 0 : n);
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

function snapshotValidatedEvidence(rawEvidence: unknown): number[] | null {
  try {
    if (!isArray(rawEvidence)) return null;
    const len = rawEvidence.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    const unique = new Set<number>();
    for (let i = 0; i < len; i++) {
      if (rawEvidence.length !== len) return null;
      if (!hasOwn(rawEvidence, i)) continue;
      const n = rawEvidence[i];
      if (rawEvidence.length !== len) return null;
      if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) {
        unique.add(n === 0 ? 0 : n);
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  } catch {
    return null;
  }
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
  try {
    return pack.claimGraph ?? null;
  } catch {
    return null;
  }
}

function copyStringProps(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) return undefined;
  try {
    const keys = Object.keys(value);
    const props: Record<string, string> = {};
    for (const key of keys) {
      if (!hasOwn(value, key)) return undefined;
      const entry = value[key];
      if (typeof entry !== 'string') return undefined;
      setOwn(props, key, entry);
    }
    return props;
  } catch {
    return undefined;
  }
}

export function validateClaimGraph(input: unknown): ClaimGraph | null {
  try {
    if (!isPlainObject(input)) return null;
    if (!hasOwn(input, 'version')) return null;
    const version = input.version;
    if (version !== 1) return null;

    if (!hasOwn(input, 'nodes')) return null;
    const rawNodes = input.nodes;
    if (!isArray(rawNodes)) return null;

    if (!hasOwn(input, 'edges')) return null;
    const rawEdges = input.edges;
    if (!isArray(rawEdges)) return null;

    const nodesLen = rawNodes.length;
    const edgesLen = rawEdges.length;
    if (
      typeof nodesLen !== 'number' ||
      !Number.isSafeInteger(nodesLen) ||
      nodesLen < 0 ||
      Object.is(nodesLen, -0) ||
      typeof edgesLen !== 'number' ||
      !Number.isSafeInteger(edgesLen) ||
      edgesLen < 0 ||
      Object.is(edgesLen, -0)
    ) {
      return null;
    }

    const nodes: ClaimNode[] = [];
    for (let i = 0; i < nodesLen; i++) {
      if (rawNodes.length !== nodesLen || !hasOwn(rawNodes, i)) return null;
      const raw = rawNodes[i];
      if (rawNodes.length !== nodesLen || !isPlainObject(raw)) return null;
      if (!hasOwn(raw, 'id')) return null;
      const id = raw.id;
      if (typeof id !== 'string') return null;

      if (!hasOwn(raw, 'label')) return null;
      const label = raw.label;
      if (typeof label !== 'string') return null;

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
    for (let i = 0; i < edgesLen; i++) {
      if (rawEdges.length !== edgesLen || !hasOwn(rawEdges, i)) return null;
      const raw = rawEdges[i];
      if (rawEdges.length !== edgesLen || !isPlainObject(raw)) return null;

      if (!hasOwn(raw, 'id')) return null;
      const id = raw.id;
      if (typeof id !== 'string') return null;

      if (!hasOwn(raw, 'from')) return null;
      const from = raw.from;
      if (typeof from !== 'string') return null;

      if (!hasOwn(raw, 'p')) return null;
      const p = raw.p;
      if (typeof p !== 'string') return null;

      if (!hasOwn(raw, 'to')) return null;
      const to = raw.to;
      if (typeof to !== 'string') return null;

      const edge: ClaimEdge = { id, from, p, to };
      if (hasOwn(raw, 'evidence')) {
        const rawEvidence = raw.evidence;
        if (rawEvidence !== undefined) {
          const ev = snapshotValidatedEvidence(rawEvidence);
          if (!ev) return null;
          edge.evidence = ev;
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
          if (typeof ts !== 'number' || !Number.isFinite(ts)) return null;
          edge.ts = Object.is(ts, -0) ? 0 : ts;
        }
      }
      edges.push(edge);
    }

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
