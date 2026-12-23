import { digest } from './canonicalize.js';
import type { AnchorSpec, WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

export function anchorRoot(commitment: AnchorCommitment): string {
  return digest(commitment);
}

export function memberIdAnchors(query: string, nodeIds: ReadonlySet<string>): string[] {
  if (typeof query !== 'string' || !(nodeIds instanceof Set)) {
    return [];
  }
  const found = new Set<string>();
  for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
    if (token.length > 0 && nodeIds.has(token)) found.add(token);
  }
  return [...found].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function resolveAnchor(query: string, nodeIds: ReadonlySet<string>, anchor: AnchorSpec): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  if (!isPlainRecord(anchor) || !(nodeIds instanceof Set)) {
    return {
      commitment: { mode: null, procedure: null, witness: null, nodes: [] },
      rejected: true,
    };
  }
  const mode = ownProp(anchor, 'mode');
  if (mode === 'recompute') {
    const procedure = ownProp(anchor, 'procedure');
    if (typeof procedure !== 'string') {
      return {
        commitment: { mode: 'recompute', procedure: null, witness: null, nodes: [] },
        rejected: true,
      };
    }
    const nodes =
      procedure === 'member-id-v1' && typeof query === 'string'
        ? memberIdAnchors(query, nodeIds)
        : [];
    return {
      commitment: { mode: 'recompute', procedure, witness: null, nodes },
      rejected: false,
    };
  }
  if (mode !== 'supplied') {
    return {
      commitment: { mode: null, procedure: null, witness: null, nodes: [] },
      rejected: true,
    };
  }
  const rawWitness = ownProp(anchor, 'witness');
  if (!ARRAY_IS_ARRAY(rawWitness)) {
    return {
      commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
      rejected: true,
    };
  }
  const len = rawWitness.length;
  const witness: WitnessRecord[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, rawWitness, [i])) {
      return {
        commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
        rejected: true,
      };
    }
    const record = rawWitness[i];
    if (!isPlainRecord(record)) {
      return {
        commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
        rejected: true,
      };
    }
    const nodeId = ownProp(record, 'nodeId');
    if (typeof nodeId !== 'string' || nodeId.length === 0) {
      return {
        commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
        rejected: true,
      };
    }
    const copy: WitnessRecord = { nodeId };
    const queryTerm = ownProp(record, 'queryTerm');
    if (queryTerm !== undefined) {
      if (typeof queryTerm !== 'string') {
        return {
          commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
          rejected: true,
        };
      }
      copy.queryTerm = queryTerm;
    }
    witness.push(copy);
  }
  if (rawWitness.length !== len) {
    return {
      commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
      rejected: true,
    };
  }
  witness.sort((a, b) => {
    if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
    const left = a.queryTerm ?? '';
    const right = b.queryTerm ?? '';
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const nodes = [...new Set(witness.map((record) => record.nodeId))].sort();
  return {
    commitment: { mode: 'supplied', procedure: null, witness, nodes },
    rejected: nodes.some((id) => !nodeIds.has(id)),
  };
}
