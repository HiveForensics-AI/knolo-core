import { refusePendingPack } from '../utils/pending_pack.js';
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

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

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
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
  let len: number;
  try {
    len = evidence.length;
  } catch {
    return [];
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len <= 0 ||
    Object.is(len, -0)
  ) {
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
  refusePendingPack(pack);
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
    const nodes: ClaimNode[] = [];
    for (let i = 0; i < nodeLen; i++) {
      if (!hasOwn(rawNodes, i)) return null;
      const raw = rawNodes[i];
      if (rawNodes.length !== nodeLen) return null;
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
    const edgeLen = rawEdges.length;
    if (
      typeof edgeLen !== 'number' ||
      !Number.isSafeInteger(edgeLen) ||
      edgeLen < 0 ||
      Object.is(edgeLen, -0)
    ) {
      return null;
    }
    const edges: ClaimEdge[] = [];
    for (let i = 0; i < edgeLen; i++) {
      if (!hasOwn(rawEdges, i)) return null;
      const raw = rawEdges[i];
      if (rawEdges.length !== edgeLen) return null;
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
          edge.evidence = canonicalEvidence(rawEvidence as number[]);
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
