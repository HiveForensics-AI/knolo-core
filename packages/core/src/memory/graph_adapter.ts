import { computeEdgeId, computeNodeId, normalizeClaimLabel } from '../graph/claim_graph.js';
import type { ClaimOp } from '../graph/log.js';
import type { MemoryEngramV1, MemoryLinkV1 } from './engram.js';
import { validateMemoryLabels } from './label.js';

type ClaimNodeOp = Extract<ClaimOp, { op: 'upsert_node' }>;
type ClaimEdgeOp = Extract<ClaimOp, { op: 'add_edge' }>;

export function memoryToClaimOps(memory: MemoryEngramV1): ClaimOp[] {
  if (!memory || typeof memory !== 'object' || Array.isArray(memory)) {
    throw new Error('Memory engram must be an object.');
  }
  const memoryLabel = memoryNodeLabel(memory.id);
  if (!memoryLabel) {
    throw new Error('Memory id must be a non-empty string.');
  }
  if (!Number.isFinite(memory.ts)) {
    throw new Error('Memory timestamp must be a finite number.');
  }
  if (typeof memory.actor !== 'string') {
    throw new Error('Memory actor must be a string.');
  }
  if (!Array.isArray(memory.links)) {
    throw new Error('Memory links must be an array.');
  }

  const nodeOps = new Map<string, ClaimNodeOp>();
  const edgeOps = new Map<string, ClaimEdgeOp>();

  upsertNode(nodeOps, memoryLabel, memory.ts, memory.actor);

  for (const label of validateMemoryLabels(memory.labels)) {
    const entityLabel = normalizeClaimLabel(label);
    if (!entityLabel) continue;
    upsertNode(nodeOps, entityLabel, memory.ts, memory.actor);
    upsertEdge(edgeOps, memoryLabel, 'mentions', entityLabel, memory.ts, memory.actor);
  }

  for (const link of sortedLinks(memory.links)) {
    const relation = normalizeClaimLabel(link.relation);
    if (!relation) continue;

    const targetLabel = memoryNodeLabel(link.to);
    if (!targetLabel) continue;
    upsertNode(nodeOps, targetLabel, link.ts, link.actor);
    upsertEdge(edgeOps, memoryLabel, relation, targetLabel, link.ts, link.actor);
  }

  return [...nodeOps.values(), ...edgeOps.values()];
}

function memoryNodeLabel(id: string): string {
  if (typeof id !== 'string') return '';
  const normalizedId = normalizeClaimLabel(id);
  if (!normalizedId) return '';
  return normalizeClaimLabel(`memory ${normalizedId}`);
}

function upsertNode(
  nodeOps: Map<string, ClaimNodeOp>,
  label: string,
  ts: number,
  actor: string
): void {
  if (!label) return;
  const id = computeNodeId(label);
  if (nodeOps.has(id)) return;
  nodeOps.set(id, {
    op: 'upsert_node',
    id,
    label,
    ts,
    actor,
  });
}

function upsertEdge(
  edgeOps: Map<string, ClaimEdgeOp>,
  fromLabel: string,
  relation: string,
  toLabel: string,
  ts: number,
  actor: string
): void {
  if (!fromLabel || !relation || !toLabel) return;

  const from = computeNodeId(fromLabel);
  const to = computeNodeId(toLabel);
  const id = computeEdgeId(from, relation, to);
  if (edgeOps.has(id)) return;

  edgeOps.set(id, {
    op: 'add_edge',
    from,
    p: relation,
    to,
    ts,
    actor,
  });
}

function sortedLinks(memoryLinks: ReadonlyArray<MemoryLinkV1>): MemoryLinkV1[] {
  const copy = [...memoryLinks];
  for (const link of copy) {
    if (!link || typeof link !== 'object' || Array.isArray(link)) {
      throw new Error('Memory link must be an object.');
    }
    if (!Number.isFinite(link.ts)) {
      throw new Error('Memory link timestamp must be a finite number.');
    }
    if (
      typeof link.actor !== 'string' ||
      typeof link.relation !== 'string' ||
      typeof link.to !== 'string' ||
      typeof link.id !== 'string'
    ) {
      throw new Error('Memory link fields must be strings.');
    }
  }
  return copy.sort((a, b) =>
    a.ts - b.ts ||
    compareText(a.actor, b.actor) ||
    compareText(a.relation, b.relation) ||
    compareText(a.to, b.to) ||
    compareText(a.id, b.id)
  );
}

// The first link supplies provenance for duplicate nodes and edges on every host.
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
