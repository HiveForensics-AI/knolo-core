import { digest } from './canonicalize.js';
import { KarError, type AnchorSpec, type WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function assertNodeIds(nodeIds: unknown): { has(id: string): boolean } {
  if (
    !nodeIds ||
    typeof nodeIds !== 'object' ||
    typeof (nodeIds as { has?: unknown }).has !== 'function'
  ) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR nodeIds must expose a has() lookup.');
  }
  return nodeIds as { has(id: string): boolean };
}

function validateWitnessRecords(rawWitness: unknown): WitnessRecord[] {
  if (!Array.isArray(rawWitness)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR supplied anchor witness must be an array.');
  }
  const witness: WitnessRecord[] = [];
  for (let i = 0; i < rawWitness.length; i += 1) {
    if (!hasOwn(rawWitness, i)) {
      throw new KarError('KAR_PLAN_INVALID', 'KAR supplied anchor witness must not contain sparse holes.');
    }
    const record = rawWitness[i];
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw new KarError('KAR_PLAN_INVALID', 'KAR witness record must be an object.');
    }
    const rec = record as Record<string, unknown>;
    const nodeId = hasOwn(rec, 'nodeId') ? rec.nodeId : undefined;
    if (typeof nodeId !== 'string') {
      throw new KarError('KAR_PLAN_INVALID', 'KAR witness record nodeId must be a string.');
    }
    const copy: WitnessRecord = { nodeId };
    if (hasOwn(rec, 'queryTerm') && rec.queryTerm !== undefined) {
      if (typeof rec.queryTerm !== 'string') {
        throw new KarError('KAR_PLAN_INVALID', 'KAR witness record queryTerm must be a string.');
      }
      copy.queryTerm = rec.queryTerm;
    }
    witness.push(copy);
  }
  return witness;
}

export function anchorRoot(commitment: AnchorCommitment): string {
  if (!commitment || typeof commitment !== 'object' || Array.isArray(commitment)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor commitment must be an object.');
  }
  const rec = commitment as Record<string, unknown>;
  const mode = hasOwn(rec, 'mode') ? rec.mode : undefined;
  if (mode !== 'recompute' && mode !== 'supplied' && mode !== null) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor commitment mode must be "recompute", "supplied", or null.');
  }
  const procedure = hasOwn(rec, 'procedure') ? rec.procedure : undefined;
  if (procedure !== null && typeof procedure !== 'string') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor commitment procedure must be a string or null.');
  }
  const rawWitness = hasOwn(rec, 'witness') ? rec.witness : undefined;
  const witness = rawWitness === null ? null : validateWitnessRecords(rawWitness);
  const rawNodes = hasOwn(rec, 'nodes') ? rec.nodes : undefined;
  if (!Array.isArray(rawNodes)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor commitment nodes must be an array.');
  }
  const nodes: string[] = [];
  for (let i = 0; i < rawNodes.length; i += 1) {
    if (!hasOwn(rawNodes, i) || typeof rawNodes[i] !== 'string') {
      throw new KarError('KAR_PLAN_INVALID', 'KAR anchor commitment nodes must be a dense string array.');
    }
    nodes.push(rawNodes[i]);
  }
  return digest({ mode, procedure, witness, nodes });
}

export function memberIdAnchors(query: string, nodeIds: { has(id: string): boolean }): string[] {
  if (typeof query !== 'string') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR query must be a string.');
  }
  const lookup = assertNodeIds(nodeIds);
  const found = new Set<string>();
  for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
    if (token.length > 0 && lookup.has(token)) found.add(token);
  }
  return [...found].sort();
}

export function resolveAnchor(query: string, nodeIds: { has(id: string): boolean }, anchor: AnchorSpec): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  const lookup = assertNodeIds(nodeIds);
  if (!anchor || typeof anchor !== 'object' || Array.isArray(anchor)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor must be an object.');
  }
  const mode = hasOwn(anchor, 'mode') ? (anchor as Record<string, unknown>).mode : undefined;
  if (mode === 'recompute') {
    const procedure = hasOwn(anchor, 'procedure') ? (anchor as Record<string, unknown>).procedure : undefined;
    if (typeof procedure !== 'string') {
      throw new KarError('KAR_PLAN_INVALID', 'KAR recompute anchor procedure must be a string.');
    }
    const nodes = procedure === 'member-id-v1' ? memberIdAnchors(query, lookup) : [];
    return {
      commitment: { mode: 'recompute', procedure, witness: null, nodes },
      rejected: false,
    };
  }
  if (mode !== 'supplied') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor mode must be "recompute" or "supplied".');
  }
  const rawWitness = hasOwn(anchor, 'witness') ? (anchor as Record<string, unknown>).witness : undefined;
  const witness = validateWitnessRecords(rawWitness);
  witness.sort((a, b) => {
    if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
    const aHas = a.queryTerm !== undefined ? 1 : 0;
    const bHas = b.queryTerm !== undefined ? 1 : 0;
    if (aHas !== bHas) return aHas - bHas;
    const left = a.queryTerm ?? '';
    const right = b.queryTerm ?? '';
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const nodes = [...new Set(witness.map((record) => record.nodeId))].sort();
  return {
    commitment: { mode: 'supplied', procedure: null, witness, nodes },
    rejected: nodes.some((id) => !lookup.has(id)),
  };
}
