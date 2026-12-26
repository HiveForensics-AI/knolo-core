import type { Pack } from '../pack.runtime.js';
import {
  canonicalEvidence,
  computeEdgeId,
  computeNodeId,
  finalizeGraph,
  normalizeClaimLabel,
} from './claim_graph.js';
import type { ClaimEdge, ClaimGraph, ClaimNode } from './claim_graph.js';
function cmpStr(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;

function snapshotUint8Array(data: unknown): Uint8Array {
  if (!data || typeof data !== 'object' || !ArrayBuffer.isView(data) || !TYPED_ARRAY_TAG_GETTER) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  try {
    if (TYPED_ARRAY_TAG_GETTER.call(data) !== 'Uint8Array') {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    const backing = TYPED_ARRAY_BUFFER_GETTER ? (TYPED_ARRAY_BUFFER_GETTER.call(data) as ArrayBufferLike) : (data as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(data)) : (data as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(data)) : (data as Uint8Array).byteLength;
    let isShared = false;
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
      try {
        SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(backing);
        isShared = true;
      } catch {
        // Not a SharedArrayBuffer.
      }
    }
    if (!isShared) {
      if (ARRAY_BUFFER_DETACHED_GETTER?.call(backing) === true) {
        throw new Error('Invalid ClaimGraphLog payload');
      }
      const backingLength = Number(ARRAY_BUFFER_BYTE_LENGTH_GETTER!.call(backing));
      if (byteOffset + byteLength > backingLength) {
        throw new Error('Invalid ClaimGraphLog payload');
      }
    }
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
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

export function createGraphLog(): ClaimGraphLog {
  return { version: 1, ops: [] };
}

export function appendOp(log: ClaimGraphLog, op: ClaimOp): ClaimGraphLog {
  return { version: 1, ops: [...log.ops, op] };
}

export function mergeClaimGraphLogs(a: ClaimGraphLog, b: ClaimGraphLog): ClaimGraphLog {
  return { version: 1, ops: [...a.ops, ...b.ops].sort(compareOps) };
}

export function serializeClaimGraphLog(log: ClaimGraphLog): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ version: 1, ops: [...log.ops].sort(compareOps) }));
}

export function deserializeClaimGraphLog(data: Uint8Array): ClaimGraphLog {
  const bytes = snapshotUint8Array(data);
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    (parsed as { version?: unknown }).version !== 1 ||
    !Array.isArray((parsed as { ops?: unknown }).ops)
  ) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const rawOps = (parsed as { ops: unknown[] }).ops;
  const validatedOps: ClaimOp[] = [];
  for (let i = 0; i < rawOps.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawOps, i)) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    validatedOps.push(validateClaimOp(rawOps[i]));
  }
  return { version: 1, ops: validatedOps.sort(compareOps) };
}

export function applyClaimGraphLog(
  graphOrPack: ClaimGraph | Pack,
  log: ClaimGraphLog
): ClaimGraph {
  const baseGraph = isPack(graphOrPack)
    ? graphOrPack.claimGraph ?? { version: 1 as const, nodes: [], edges: [] }
    : graphOrPack;

  const nodeById = new Map<string, ClaimNode>(baseGraph.nodes.map((n) => [n.id, { ...n, props: n.props ? { ...n.props } : undefined }]));
  const edgeById = new Map<string, ClaimEdge>(
    baseGraph.edges.map((e) => [e.id, { ...e, evidence: canonicalEvidence(e.evidence) }])
  );

  const nodeStamp = new Map<string, [number, string]>();
  const addStamp = new Map<string, [number, string]>();
  for (const [edgeId, edge] of edgeById) {
    if (typeof edge.ts === 'number' && Number.isFinite(edge.ts)) {
      addStamp.set(edgeId, [
        edge.ts,
        typeof edge.actor === 'string' ? edge.actor : '',
      ]);
    }
  }
  const tombstoneStamp = new Map<string, [number, string]>();

  for (const op of [...log.ops].sort(compareOps)) {
    if (op.op === 'upsert_node') {
      const label = normalizeClaimLabel(op.label);
      const id = op.id || computeNodeId(label);
      const prev = nodeStamp.get(id);
      if (!prev || compareStamp([op.ts, op.actor], prev) >= 0) {
        nodeStamp.set(id, [op.ts, op.actor]);
        nodeById.set(id, { id, label, props: op.props ? { ...op.props } : undefined });
      }
      continue;
    }

    if (op.op === 'add_edge') {
      const evidence = canonicalEvidence(op.evidence);
      const edgeId = computeEdgeId(op.from, op.p, op.to, evidence);
      const prevAdd = addStamp.get(edgeId);
      const existing = edgeById.get(edgeId);
      const mergedEvidence = canonicalEvidence([...(existing?.evidence ?? []), ...evidence]);
      if (!prevAdd || compareStamp([op.ts, op.actor], prevAdd) >= 0) {
        addStamp.set(edgeId, [op.ts, op.actor]);
        edgeById.set(edgeId, {
          id: edgeId,
          from: op.from,
          p: op.p,
          to: op.to,
          evidence: mergedEvidence,
          actor: op.actor,
          ts: op.ts,
        });
      } else if (existing) {
        edgeById.set(edgeId, {
          ...existing,
          evidence: mergedEvidence,
        });
      }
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

  return finalizeGraph({ version: 1, nodes: [...nodeById.values()], edges: [...edgeById.values()] });
}

function validateClaimOp(raw: unknown): ClaimOp {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  const rec = raw as Record<string, unknown>;
  const op = rec.op;
  const ts = rec.ts;
  const actor = rec.actor;
  if (
    typeof ts !== 'number' ||
    !Number.isFinite(ts) ||
    Object.is(ts, -0) ||
    typeof actor !== 'string'
  ) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  if (op === 'upsert_node') {
    if (
      typeof rec.label !== 'string' ||
      (rec.id !== undefined && typeof rec.id !== 'string')
    ) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    if (rec.props !== undefined) {
      if (!rec.props || typeof rec.props !== 'object' || Array.isArray(rec.props)) {
        throw new Error('Invalid ClaimGraphLog payload');
      }
      for (const v of Object.values(rec.props as Record<string, unknown>)) {
        if (typeof v !== 'string') {
          throw new Error('Invalid ClaimGraphLog payload');
        }
      }
    }
    return rec as ClaimOp;
  }
  if (op === 'add_edge') {
    if (
      typeof rec.from !== 'string' ||
      typeof rec.p !== 'string' ||
      typeof rec.to !== 'string'
    ) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    if (rec.evidence !== undefined) {
      if (!Array.isArray(rec.evidence)) {
        throw new Error('Invalid ClaimGraphLog payload');
      }
      for (const ev of rec.evidence) {
        if (typeof ev !== 'number' || !Number.isFinite(ev)) {
          throw new Error('Invalid ClaimGraphLog payload');
        }
      }
    }
    return rec as ClaimOp;
  }
  if (op === 'tombstone_edge') {
    if (typeof rec.edgeId !== 'string') {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    return rec as ClaimOp;
  }
  throw new Error('Invalid ClaimGraphLog payload');
}

function compareOps(a: ClaimOp, b: ClaimOp): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  const actorCmp = cmpStr(a.actor, b.actor);
  if (actorCmp !== 0) return actorCmp;
  return cmpStr(stableSerializeOp(a), stableSerializeOp(b));
}

function stableSerializeOp(op: ClaimOp): string {
  if (op.op === 'upsert_node') {
    return `upsert_node|${op.id || ''}|${normalizeClaimLabel(op.label)}|${JSON.stringify(op.props || {})}`;
  }
  if (op.op === 'add_edge') {
    return `add_edge|${op.from}|${op.p}|${op.to}|${canonicalEvidence(op.evidence).join(',')}`;
  }
  return `tombstone_edge|${op.edgeId}`;
}

function compareStamp(a: [number, string], b: [number, string]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  return compareText(a[1], b[1]);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPack(input: ClaimGraph | Pack): input is Pack {
  return Boolean((input as Pack).meta && (input as Pack).blocks);
}
