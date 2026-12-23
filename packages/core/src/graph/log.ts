import type { Pack } from '../pack.runtime.js';
import {
  canonicalEvidence,
  computeEdgeId,
  computeNodeId,
  finalizeGraph,
  normalizeClaimLabel,
} from './claim_graph.js';
import type { ClaimEdge, ClaimGraph, ClaimNode } from './claim_graph.js';
function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type ClaimOp =
  | {
      op: 'upsert_node';
      id?: string;
      label: string;
      props?: Record<string, string>;
      ts: number;
      actor: string;
    }
  | {
      op: 'add_edge';
      from: string;
      p: string;
      to: string;
      evidence?: number[];
      ts: number;
      actor: string;
    }
  | {
      op: 'tombstone_edge';
      edgeId: string;
      ts: number;
      actor: string;
    };

export type ClaimGraphLog = { version: 1; ops: ClaimOp[] };

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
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
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function readOwnField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwn(obj, key) ? obj[key] : undefined;
}

function defineOwnDataProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return false;
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true)
        return true;
    } catch {
      // SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown): Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  let tag: unknown;
  try {
    tag = Reflect.apply(TYPED_ARRAY_TAG, value, []);
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  if (tag !== 'Uint8Array') {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : (value as Uint8Array).buffer;
  if (isDetachedArrayBuffer(buffer)) {
    throw new Error('Invalid ClaimGraphLog payload: detached ArrayBuffer');
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : (value as Uint8Array).byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : (value as Uint8Array).byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error('Invalid ClaimGraphLog payload: detached ArrayBuffer');
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function hasOwnProtoKeyRecursive(value: unknown, depth = 0): boolean {
  if (depth > 64 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (hasOwn(value, i) && hasOwnProtoKeyRecursive(value[i], depth + 1))
        return true;
    }
    return false;
  }
  if (hasOwn(value, '__proto__')) return true;
  for (const key of Object.keys(value)) {
    if (
      hasOwnProtoKeyRecursive(
        (value as Record<string, unknown>)[key],
        depth + 1
      )
    )
      return true;
  }
  return false;
}

function snapshotStringProps(raw: unknown): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  if (!isPlainRecord(raw) || hasOwn(raw, '__proto__')) {
    throw new Error('Invalid ClaimOp props');
  }
  const out: Record<string, string> = {};
  for (const key of Object.keys(raw)) {
    const val = raw[key];
    if (typeof val !== 'string') {
      throw new Error('Invalid ClaimOp props');
    }
    defineOwnDataProperty(out, key, val);
  }
  return out;
}

function snapshotEvidence(raw: unknown): number[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error('Invalid ClaimOp evidence');
  }
  const len = raw.length;
  const out: number[] = [];
  for (let i = 0; i < len; i += 1) {
    if (raw.length !== len || !hasOwn(raw, i)) {
      throw new Error('Invalid ClaimOp evidence');
    }
    const val = raw[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error('Invalid ClaimOp evidence');
    }
    out.push(Object.is(val, -0) ? 0 : val);
  }
  if (raw.length !== len) {
    throw new Error('Invalid ClaimOp evidence');
  }
  return out;
}

function normalizeClaimOp(input: unknown): ClaimOp {
  if (!isPlainRecord(input) || hasOwn(input, '__proto__')) {
    throw new Error('Invalid ClaimOp');
  }
  const kind = readOwnField(input, 'op');
  const rawTs = readOwnField(input, 'ts');
  const actor = readOwnField(input, 'actor');
  if (
    typeof rawTs !== 'number' ||
    !Number.isFinite(rawTs) ||
    typeof actor !== 'string'
  ) {
    throw new Error('Invalid ClaimOp');
  }
  const ts = Object.is(rawTs, -0) ? 0 : rawTs;

  if (kind === 'upsert_node') {
    const rawId = readOwnField(input, 'id');
    const label = readOwnField(input, 'label');
    const props = snapshotStringProps(readOwnField(input, 'props'));
    if (
      (rawId !== undefined && typeof rawId !== 'string') ||
      typeof label !== 'string'
    ) {
      throw new Error('Invalid ClaimOp');
    }
    return {
      op: 'upsert_node',
      ...(rawId !== undefined ? { id: rawId } : {}),
      label,
      ...(props !== undefined ? { props } : {}),
      ts,
      actor,
    };
  }
  if (kind === 'add_edge') {
    const from = readOwnField(input, 'from');
    const p = readOwnField(input, 'p');
    const to = readOwnField(input, 'to');
    const evidence = snapshotEvidence(readOwnField(input, 'evidence'));
    if (
      typeof from !== 'string' ||
      typeof p !== 'string' ||
      typeof to !== 'string'
    ) {
      throw new Error('Invalid ClaimOp');
    }
    return {
      op: 'add_edge',
      from,
      p,
      to,
      ...(evidence !== undefined ? { evidence } : {}),
      ts,
      actor,
    };
  }
  if (kind === 'tombstone_edge') {
    const edgeId = readOwnField(input, 'edgeId');
    if (typeof edgeId !== 'string') {
      throw new Error('Invalid ClaimOp');
    }
    return { op: 'tombstone_edge', edgeId, ts, actor };
  }
  throw new Error('Invalid ClaimOp');
}

function normalizeClaimGraphLog(input: unknown): ClaimGraphLog {
  if (!isPlainRecord(input) || hasOwn(input, '__proto__')) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const version = readOwnField(input, 'version');
  const rawOps = readOwnField(input, 'ops');
  if (version !== 1 || !Array.isArray(rawOps)) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const len = rawOps.length;
  const ops: ClaimOp[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawOps.length !== len || !hasOwn(rawOps, i)) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    ops.push(normalizeClaimOp(rawOps[i]));
  }
  if (rawOps.length !== len) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  return { version: 1, ops };
}

export function createGraphLog(): ClaimGraphLog {
  return { version: 1, ops: [] };
}

export function appendOp(log: ClaimGraphLog, op: ClaimOp): ClaimGraphLog {
  const normalized = normalizeClaimGraphLog(log);
  const nextOp = normalizeClaimOp(op);
  return { version: 1, ops: [...normalized.ops, nextOp] };
}

export function mergeClaimGraphLogs(
  a: ClaimGraphLog,
  b: ClaimGraphLog
): ClaimGraphLog {
  const left = normalizeClaimGraphLog(a);
  const right = normalizeClaimGraphLog(b);
  return { version: 1, ops: [...left.ops, ...right.ops].sort(compareOps) };
}

export function serializeClaimGraphLog(log: ClaimGraphLog): Uint8Array {
  const normalized = normalizeClaimGraphLog(log);
  return new TextEncoder().encode(
    JSON.stringify({ version: 1, ops: [...normalized.ops].sort(compareOps) })
  );
}

export function deserializeClaimGraphLog(data: Uint8Array): ClaimGraphLog {
  const bytes = copyIntrinsicUint8Array(data);
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  if (hasOwnProtoKeyRecursive(parsed)) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const normalized = normalizeClaimGraphLog(parsed);
  return { version: 1, ops: normalized.ops.sort(compareOps) };
}

export function applyClaimGraphLog(
  graphOrPack: ClaimGraph | Pack,
  log: ClaimGraphLog
): ClaimGraph {
  if (!isPlainRecord(graphOrPack)) {
    throw new Error('Invalid ClaimGraph or Pack input');
  }
  const normalizedLog = normalizeClaimGraphLog(log);
  const baseGraph = isPack(graphOrPack)
    ? hasOwn(graphOrPack, 'claimGraph') && graphOrPack.claimGraph !== undefined
      ? graphOrPack.claimGraph
      : { version: 1 as const, nodes: [], edges: [] }
    : graphOrPack;
  if (
    !isPlainRecord(baseGraph) ||
    !Array.isArray(baseGraph.nodes) ||
    !Array.isArray(baseGraph.edges)
  ) {
    throw new Error('Invalid base ClaimGraph');
  }

  const nodeById = new Map<string, ClaimNode>();
  const nodesLen = baseGraph.nodes.length;
  for (let i = 0; i < nodesLen; i += 1) {
    if (baseGraph.nodes.length !== nodesLen || !hasOwn(baseGraph.nodes, i)) {
      throw new Error('Invalid base ClaimGraph nodes');
    }
    const n = baseGraph.nodes[i];
    if (!isPlainRecord(n)) throw new Error('Invalid base ClaimGraph node');
    const id = readOwnField(n, 'id');
    const label = readOwnField(n, 'label');
    const props = snapshotStringProps(readOwnField(n, 'props'));
    if (typeof id !== 'string' || typeof label !== 'string') {
      throw new Error('Invalid base ClaimGraph node');
    }
    nodeById.set(id, { id, label, ...(props !== undefined ? { props } : {}) });
  }

  const edgeById = new Map<string, ClaimEdge>();
  const edgesLen = baseGraph.edges.length;
  for (let i = 0; i < edgesLen; i += 1) {
    if (baseGraph.edges.length !== edgesLen || !hasOwn(baseGraph.edges, i)) {
      throw new Error('Invalid base ClaimGraph edges');
    }
    const e = baseGraph.edges[i];
    if (!isPlainRecord(e)) throw new Error('Invalid base ClaimGraph edge');
    const id = readOwnField(e, 'id');
    const from = readOwnField(e, 'from');
    const p = readOwnField(e, 'p');
    const to = readOwnField(e, 'to');
    const evidence = canonicalEvidence(
      snapshotEvidence(readOwnField(e, 'evidence'))
    );
    const actor = readOwnField(e, 'actor');
    const ts = readOwnField(e, 'ts');
    if (
      typeof id !== 'string' ||
      typeof from !== 'string' ||
      typeof p !== 'string' ||
      typeof to !== 'string'
    ) {
      throw new Error('Invalid base ClaimGraph edge');
    }
    edgeById.set(id, {
      id,
      from,
      p,
      to,
      evidence,
      ...(typeof actor === 'string' ? { actor } : {}),
      ...(typeof ts === 'number' && Number.isFinite(ts)
        ? { ts: Object.is(ts, -0) ? 0 : ts }
        : {}),
    });
  }

  const nodeStamp = new Map<string, [number, string]>();
  const addStamp = new Map<string, [number, string]>();
  const tombstoneStamp = new Map<string, [number, string]>();

  for (const op of [...normalizedLog.ops].sort(compareOps)) {
    if (op.op === 'upsert_node') {
      const label = normalizeClaimLabel(op.label);
      const id = op.id || computeNodeId(label);
      const prev = nodeStamp.get(id);
      if (!prev || compareStamp([op.ts, op.actor], prev) >= 0) {
        nodeStamp.set(id, [op.ts, op.actor]);
        nodeById.set(id, {
          id,
          label,
          props: op.props ? { ...op.props } : undefined,
        });
      }
      continue;
    }

    if (op.op === 'add_edge') {
      const evidence = canonicalEvidence(op.evidence);
      const edgeId = computeEdgeId(op.from, op.p, op.to, evidence);
      const prevAdd = addStamp.get(edgeId);
      if (!prevAdd || compareStamp([op.ts, op.actor], prevAdd) >= 0) {
        addStamp.set(edgeId, [op.ts, op.actor]);
      }
      const existing = edgeById.get(edgeId);
      const mergedEvidence = canonicalEvidence([
        ...(existing?.evidence ?? []),
        ...evidence,
      ]);
      edgeById.set(edgeId, {
        id: edgeId,
        from: op.from,
        p: op.p,
        to: op.to,
        evidence: mergedEvidence,
        actor: op.actor,
        ts: op.ts,
      });
      continue;
    }

    const prev = tombstoneStamp.get(op.edgeId);
    if (!prev || compareStamp([op.ts, op.actor], prev) >= 0) {
      tombstoneStamp.set(op.edgeId, [op.ts, op.actor]);
    }
  }

  for (const [edgeId, edge] of edgeById) {
    const add = addStamp.get(edgeId) ?? [-Infinity, ''];
    const tomb = tombstoneStamp.get(edgeId);
    if (tomb && compareStamp(tomb, add) > 0) {
      edgeById.delete(edgeId);
      continue;
    }
    if (!nodeById.has(edge.from)) {
      nodeById.set(edge.from, { id: edge.from, label: edge.from });
    }
    if (!nodeById.has(edge.to)) {
      nodeById.set(edge.to, { id: edge.to, label: edge.to });
    }
  }

  return finalizeGraph({
    version: 1,
    nodes: [...nodeById.values()],
    edges: [...edgeById.values()],
  });
}

function compareOps(a: ClaimOp, b: ClaimOp): number {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  const actorCmp = cmpStr(a.actor, b.actor);
  if (actorCmp !== 0) return actorCmp;
  return cmpStr(stableSerializeOp(a), stableSerializeOp(b));
}

function canonicalPropsString(props?: Record<string, string>): string {
  if (!props) return '{}';
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(props).sort(cmpStr)) {
    defineOwnDataProperty(sorted, key, props[key]);
  }
  return JSON.stringify(sorted);
}

function stableSerializeOp(op: ClaimOp): string {
  if (op.op === 'upsert_node') {
    return `upsert_node|${op.id || ''}|${normalizeClaimLabel(op.label)}|${canonicalPropsString(op.props)}`;
  }
  if (op.op === 'add_edge') {
    return `add_edge|${op.from}|${op.p}|${op.to}|${canonicalEvidence(op.evidence).join(',')}`;
  }
  return `tombstone_edge|${op.edgeId}`;
}

function compareStamp(a: [number, string], b: [number, string]): number {
  if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
  return cmpStr(a[1], b[1]);
}

function isPack(input: ClaimGraph | Pack): input is Pack {
  if (!isPlainRecord(input)) return false;
  const rec = input as unknown as Record<string, unknown>;
  return (
    isPlainRecord(readOwnField(rec, 'meta')) &&
    Boolean(readOwnField(rec, 'blocks'))
  );
}
