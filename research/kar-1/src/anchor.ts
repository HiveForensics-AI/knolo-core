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
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function isRealSet(value: unknown): value is ReadonlySet<string> {
  if (!value || typeof value !== 'object') return false;
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch {}
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {}
  try { REFLECT_APPLY(BOXED_BOOLEAN_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_NUMBER_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_STRING_VALUE_OF, value, []); return true; } catch {}
  try { REFLECT_APPLY(BOXED_SYMBOL_VALUE_OF, value, []); return true; } catch {}
  if (BOXED_BIGINT_VALUE_OF) {
    try { REFLECT_APPLY(BOXED_BIGINT_VALUE_OF, value, []); return true; } catch {}
  }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch {
      return true;
    }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch {}
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]); return true; } catch {}
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    if (hasBuiltinBrand(value)) return false;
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
  if (typeof query !== 'string' || !isRealSet(nodeIds)) {
    return [];
  }
  const found = new Set<string>();
  for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
    if (token.length > 0 && REFLECT_APPLY(SET_HAS, nodeIds, [token])) found.add(token);
  }
  return [...found].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function resolveAnchor(query: string, nodeIds: ReadonlySet<string>, anchor: AnchorSpec): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  const rejectEmpty = () => ({
    commitment: { mode: null, procedure: null, witness: null, nodes: [] } as AnchorCommitment,
    rejected: true,
  });
  if (!isPlainRecord(anchor) || !isRealSet(nodeIds)) {
    return rejectEmpty();
  }
  let mode: unknown;
  try {
    mode = ownProp(anchor, 'mode');
  } catch {
    return rejectEmpty();
  }
  if (mode === 'recompute') {
    let procedure: unknown;
    try {
      procedure = ownProp(anchor, 'procedure');
    } catch {
      return {
        commitment: { mode: 'recompute', procedure: null, witness: null, nodes: [] },
        rejected: true,
      };
    }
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
    return rejectEmpty();
  }
  let rawWitness: unknown;
  let isWitnessArray = false;
  try {
    rawWitness = ownProp(anchor, 'witness');
    isWitnessArray = ARRAY_IS_ARRAY(rawWitness);
  } catch {
    isWitnessArray = false;
  }
  if (!isWitnessArray) {
    return {
      commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
      rejected: true,
    };
  }
  const witnessArr = rawWitness as unknown[];
  const witness: WitnessRecord[] = [];
  try {
    const len = witnessArr.length;
    if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
      return {
        commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
        rejected: true,
      };
    }
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, witnessArr, [i])) {
        return {
          commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
          rejected: true,
        };
      }
      const record = witnessArr[i];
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
    if (witnessArr.length !== len) {
      return {
        commitment: { mode: 'supplied', procedure: null, witness: [], nodes: [] },
        rejected: true,
      };
    }
  } catch {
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
