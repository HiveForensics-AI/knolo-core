import { digest } from './canonicalize.js';
import type { AnchorSpec, WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

const ownProp = Object.prototype.hasOwnProperty;

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function safeOwnRead(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!ownProp.call(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function safeReadDenseArray(
  value: unknown
): { ok: true; items: unknown[] } | { ok: false } {
  try {
    if (!Array.isArray(value)) return { ok: false };
    const length = value.length;
    if (!Number.isInteger(length) || length < 0) return { ok: false };
    const items: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      if (!ownProp.call(value, index)) return { ok: false };
      items.push(value[index]);
    }
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}

function safeSetHas(
  nodeIds: unknown,
  token: string
): { ok: true; has: boolean } | { ok: false } {
  if (nodeIds === null || typeof nodeIds !== 'object') return { ok: false };
  try {
    if (nodeIds instanceof Set) {
      try {
        return { ok: true, has: Set.prototype.has.call(nodeIds, token) };
      } catch {
        // Proxy wrapping a Set: fall back to invoking .has
      }
    }
    const hasFn = (nodeIds as { has?: unknown }).has;
    if (typeof hasFn !== 'function') return { ok: false };
    return { ok: true, has: Boolean(hasFn.call(nodeIds, token)) };
  } catch {
    return { ok: false };
  }
}

function rejectedResolution(): {
  commitment: AnchorCommitment;
  rejected: true;
} {
  return {
    commitment: { mode: null, procedure: null, witness: null, nodes: [] },
    rejected: true,
  };
}

function normalizeWitnessArray(
  raw: unknown
): { ok: true; witness: WitnessRecord[] } | { ok: false } {
  const arr = safeReadDenseArray(raw);
  if (!arr.ok) return { ok: false };
  const witness: WitnessRecord[] = [];
  for (const item of arr.items) {
    if (!isObjectRecord(item)) return { ok: false };
    const nodeIdRead = safeOwnRead(item, 'nodeId');
    if (
      !nodeIdRead.ok ||
      !nodeIdRead.present ||
      typeof nodeIdRead.value !== 'string' ||
      nodeIdRead.value.length === 0
    ) {
      return { ok: false };
    }
    const copy: WitnessRecord = { nodeId: nodeIdRead.value };
    const termRead = safeOwnRead(item, 'queryTerm');
    if (!termRead.ok) return { ok: false };
    if (termRead.present && termRead.value !== undefined) {
      if (typeof termRead.value !== 'string') return { ok: false };
      copy.queryTerm = termRead.value;
    }
    witness.push(copy);
  }
  return { ok: true, witness };
}

export function anchorRoot(commitment: AnchorCommitment): string {
  if (!isObjectRecord(commitment)) {
    throw new TypeError('invalid anchor commitment');
  }
  const modeRead = safeOwnRead(commitment, 'mode');
  const procRead = safeOwnRead(commitment, 'procedure');
  const witnessRead = safeOwnRead(commitment, 'witness');
  const nodesRead = safeOwnRead(commitment, 'nodes');
  if (
    !modeRead.ok ||
    !modeRead.present ||
    !procRead.ok ||
    !procRead.present ||
    !witnessRead.ok ||
    !witnessRead.present ||
    !nodesRead.ok ||
    !nodesRead.present
  ) {
    throw new TypeError('invalid anchor commitment');
  }
  const mode = modeRead.value;
  if (mode !== 'recompute' && mode !== 'supplied' && mode !== null) {
    throw new TypeError('invalid anchor commitment mode');
  }
  const procedure = procRead.value;
  if (procedure !== null && typeof procedure !== 'string') {
    throw new TypeError('invalid anchor commitment procedure');
  }
  let witness: WitnessRecord[] | null = null;
  if (witnessRead.value !== null) {
    const normalized = normalizeWitnessArray(witnessRead.value);
    if (!normalized.ok) {
      throw new TypeError('invalid anchor commitment witness');
    }
    witness = normalized.witness;
  }
  const nodesArr = safeReadDenseArray(nodesRead.value);
  if (!nodesArr.ok) {
    throw new TypeError('invalid anchor commitment nodes');
  }
  const nodes: string[] = [];
  for (const entry of nodesArr.items) {
    if (typeof entry !== 'string') {
      throw new TypeError('invalid anchor commitment node id');
    }
    nodes.push(entry);
  }
  return digest({ mode, procedure, witness, nodes });
}

export function memberIdAnchors(
  query: string,
  nodeIds: ReadonlySet<string>
): string[] {
  if (typeof query !== 'string') return [];
  const probe = safeSetHas(nodeIds, '');
  if (!probe.ok) return [];
  const found = new Set<string>();
  for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
    if (token.length === 0) continue;
    const check = safeSetHas(nodeIds, token);
    if (!check.ok) return [];
    if (check.has) found.add(token);
  }
  return [...found].sort(compareText);
}

export function resolveAnchor(
  query: string,
  nodeIds: ReadonlySet<string>,
  anchor: AnchorSpec
): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  if (typeof query !== 'string') return rejectedResolution();
  if (!safeSetHas(nodeIds, '').ok) return rejectedResolution();
  if (!isObjectRecord(anchor)) return rejectedResolution();

  const modeRead = safeOwnRead(anchor, 'mode');
  if (!modeRead.ok || !modeRead.present) return rejectedResolution();

  if (modeRead.value === 'recompute') {
    const procRead = safeOwnRead(anchor, 'procedure');
    if (
      !procRead.ok ||
      !procRead.present ||
      typeof procRead.value !== 'string' ||
      procRead.value.length === 0
    ) {
      return rejectedResolution();
    }
    let nodes: string[] = [];
    if (procRead.value === 'member-id-v1') {
      const found = new Set<string>();
      for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
        if (token.length === 0) continue;
        const check = safeSetHas(nodeIds, token);
        if (!check.ok) return rejectedResolution();
        if (check.has) found.add(token);
      }
      nodes = [...found].sort(compareText);
    }
    return {
      commitment: {
        mode: 'recompute',
        procedure: procRead.value,
        witness: null,
        nodes,
      },
      rejected: false,
    };
  }

  if (modeRead.value === 'supplied') {
    const witnessRead = safeOwnRead(anchor, 'witness');
    if (!witnessRead.ok || !witnessRead.present) return rejectedResolution();
    const normalized = normalizeWitnessArray(witnessRead.value);
    if (!normalized.ok) return rejectedResolution();
    const witness = normalized.witness;
    witness.sort((a, b) => {
      if (a.nodeId !== b.nodeId) return compareText(a.nodeId, b.nodeId);
      const hasLeft = a.queryTerm !== undefined;
      const hasRight = b.queryTerm !== undefined;
      if (hasLeft !== hasRight) return hasLeft ? 1 : -1;
      return compareText(a.queryTerm ?? '', b.queryTerm ?? '');
    });
    const nodes = [...new Set(witness.map((record) => record.nodeId))].sort(
      compareText
    );
    let rejected = false;
    for (const id of nodes) {
      const check = safeSetHas(nodeIds, id);
      if (!check.ok) return rejectedResolution();
      if (!check.has) rejected = true;
    }
    return {
      commitment: { mode: 'supplied', procedure: null, witness, nodes },
      rejected,
    };
  }

  return rejectedResolution();
}
