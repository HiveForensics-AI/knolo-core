import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { digest } from './canonicalize.js';
import { KarError, type AnchorSpec, type WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(record: object, key: PropertyKey): boolean {
  return HAS_OWN.call(record, key);
}

function hasErrorBrand(value: object): boolean {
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
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return hasBuiltInSlot(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function assertNodeIds(nodeIds: unknown): { has(id: string): boolean } {
  if (!nodeIds || typeof nodeIds !== 'object') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  const hasFn = (nodeIds as { has?: unknown }).has;
  if (typeof hasFn !== 'function') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  return {
    has(id: string): boolean {
      return Boolean(hasFn.call(nodeIds, id));
    },
  };
}

function validateWitnessRecords(rawWitness: unknown): WitnessRecord[] {
  if (!Array.isArray(rawWitness)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor witness must be an array.'
    );
  }
  const length = rawWitness.length;
  const witness: WitnessRecord[] = [];
  for (let i = 0; i < length; i += 1) {
    if (rawWitness.length !== length) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    if (!hasOwn(rawWitness, i)) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness must not contain sparse holes.'
      );
    }
    const record = rawWitness[i];
    if (rawWitness.length !== length) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    if (!isPlainRecord(record)) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record must be an object.'
      );
    }
    const rec = record;
    const nodeId = hasOwn(rec, 'nodeId') ? rec.nodeId : undefined;
    if (rawWitness.length !== length) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    if (typeof nodeId !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record nodeId must be a string.'
      );
    }
    const copy: WitnessRecord = { nodeId };
    const queryTerm = hasOwn(rec, 'queryTerm') ? rec.queryTerm : undefined;
    if (rawWitness.length !== length) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    if (queryTerm !== undefined) {
      if (typeof queryTerm !== 'string') {
        throw new KarError(
          'KAR_PLAN_INVALID',
          'KAR witness record queryTerm must be a string.'
        );
      }
      copy.queryTerm = queryTerm;
    }
    witness.push(copy);
  }
  if (rawWitness.length !== length) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor witness mutated during validation.'
    );
  }
  return witness;
}

export function anchorRoot(commitment: AnchorCommitment): string {
  if (!isPlainRecord(commitment)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment must be an object.'
    );
  }
  const rec = commitment;
  const mode = hasOwn(rec, 'mode') ? rec.mode : undefined;
  if (mode !== 'recompute' && mode !== 'supplied' && mode !== null) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment mode must be "recompute", "supplied", or null.'
    );
  }
  const procedure = hasOwn(rec, 'procedure') ? rec.procedure : undefined;
  if (procedure !== null && typeof procedure !== 'string') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment procedure must be a string or null.'
    );
  }
  const rawWitness = hasOwn(rec, 'witness') ? rec.witness : undefined;
  const witness =
    rawWitness === null ? null : validateWitnessRecords(rawWitness);
  const rawNodes = hasOwn(rec, 'nodes') ? rec.nodes : undefined;
  if (!Array.isArray(rawNodes)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment nodes must be an array.'
    );
  }
  const nodeLength = rawNodes.length;
  const nodes: string[] = [];
  for (let i = 0; i < nodeLength; i += 1) {
    if (rawNodes.length !== nodeLength) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes mutated during validation.'
      );
    }
    if (!hasOwn(rawNodes, i)) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes must be a dense string array.'
      );
    }
    const node: unknown = rawNodes[i];
    if (rawNodes.length !== nodeLength) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes mutated during validation.'
      );
    }
    if (typeof node !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes must be a dense string array.'
      );
    }
    nodes.push(node);
  }
  if (rawNodes.length !== nodeLength) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment nodes mutated during validation.'
    );
  }
  if (
    mode === null &&
    (procedure !== null || witness !== null || nodes.length !== 0)
  ) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR null anchor commitment must have null procedure, null witness, and empty nodes.'
    );
  }
  if (
    mode === 'recompute' &&
    (typeof procedure !== 'string' || witness !== null)
  ) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR recompute anchor commitment must have string procedure and null witness.'
    );
  }
  if (mode === 'supplied' && (procedure !== null || witness === null)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor commitment must have null procedure and witness array.'
    );
  }
  return digest({ mode, procedure, witness, nodes });
}

export function memberIdAnchors(
  query: string,
  nodeIds: { has(id: string): boolean }
): string[] {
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

export function resolveAnchor(
  query: string,
  nodeIds: { has(id: string): boolean },
  anchor: AnchorSpec
): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  if (typeof query !== 'string') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR query must be a string.');
  }
  const lookup = assertNodeIds(nodeIds);
  if (!isPlainRecord(anchor)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor must be an object.');
  }
  const mode = hasOwn(anchor, 'mode')
    ? (anchor as Record<string, unknown>).mode
    : undefined;
  if (mode === 'recompute') {
    const procedure = hasOwn(anchor, 'procedure')
      ? (anchor as Record<string, unknown>).procedure
      : undefined;
    if (typeof procedure !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR recompute anchor procedure must be a string.'
      );
    }
    const nodes =
      procedure === 'member-id-v1' ? memberIdAnchors(query, lookup) : [];
    return {
      commitment: { mode: 'recompute', procedure, witness: null, nodes },
      rejected: false,
    };
  }
  if (mode !== 'supplied') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor mode must be "recompute" or "supplied".'
    );
  }
  const rawWitness = hasOwn(anchor, 'witness')
    ? (anchor as Record<string, unknown>).witness
    : undefined;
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
