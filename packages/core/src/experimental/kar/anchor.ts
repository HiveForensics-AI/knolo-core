import { digest } from './canonicalize.js';
import { KarError, type AnchorSpec, type WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

type OwnRead =
  { present: false; value: undefined } | { present: true; value: unknown };

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isObjectSafe(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function readOwnProperty(
  target: object,
  key: PropertyKey,
  errMsg: string
): OwnRead {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errMsg);
  }
  if (!desc) return { present: false, value: undefined };
  if (Object.prototype.hasOwnProperty.call(desc, 'value')) {
    return { present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return { present: true, value: Reflect.apply(desc.get, target, []) };
    } catch {
      throw new KarError('KAR_PLAN_INVALID', errMsg);
    }
  }
  return { present: true, value: undefined };
}

function readArrayLength(arr: unknown[], errMsg: string): number {
  const res = readOwnProperty(arr, 'length', errMsg);
  if (!res.present) {
    throw new KarError('KAR_PLAN_INVALID', errMsg);
  }
  const len = res.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > 0xffffffff
  ) {
    throw new KarError('KAR_PLAN_INVALID', errMsg);
  }
  return len;
}

function assertNodeIds(nodeIds: unknown): { has(id: string): boolean } {
  if (!nodeIds || typeof nodeIds !== 'object') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  let hasFn: unknown;
  try {
    hasFn = (nodeIds as { has?: unknown }).has;
  } catch {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  if (typeof hasFn !== 'function') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  return {
    has(id: string): boolean {
      try {
        return Boolean(Reflect.apply(hasFn, nodeIds, [id]));
      } catch {
        throw new KarError(
          'KAR_PLAN_INVALID',
          'KAR nodeIds.has() threw during lookup.'
        );
      }
    },
  };
}

function validateWitnessRecords(rawWitness: unknown): WitnessRecord[] {
  if (!isArraySafe(rawWitness)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor witness must be an array.'
    );
  }
  const length = readArrayLength(
    rawWitness,
    'KAR supplied anchor witness length is invalid.'
  );
  const witness: WitnessRecord[] = [];
  for (let i = 0; i < length; i += 1) {
    if (
      readArrayLength(
        rawWitness,
        'KAR supplied anchor witness length is invalid.'
      ) !== length
    ) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    const elem = readOwnProperty(
      rawWitness,
      i,
      'KAR supplied anchor witness element could not be read.'
    );
    if (!elem.present) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness must not contain sparse holes.'
      );
    }
    if (
      readArrayLength(
        rawWitness,
        'KAR supplied anchor witness length is invalid.'
      ) !== length
    ) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR supplied anchor witness mutated during validation.'
      );
    }
    const record = elem.value;
    if (!isObjectSafe(record)) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record must be an object.'
      );
    }
    const nodeIdRead = readOwnProperty(
      record,
      'nodeId',
      'KAR witness record nodeId could not be read.'
    );
    const nodeId = nodeIdRead.present ? nodeIdRead.value : undefined;
    if (typeof nodeId !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record nodeId must be a string.'
      );
    }
    const copy: WitnessRecord = { nodeId };
    const queryTermRead = readOwnProperty(
      record,
      'queryTerm',
      'KAR witness record queryTerm could not be read.'
    );
    const queryTerm = queryTermRead.present ? queryTermRead.value : undefined;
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
  if (
    readArrayLength(
      rawWitness,
      'KAR supplied anchor witness length is invalid.'
    ) !== length
  ) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor witness mutated during validation.'
    );
  }
  return witness;
}

export function anchorRoot(commitment: AnchorCommitment): string {
  if (!isObjectSafe(commitment)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment must be an object.'
    );
  }
  const modeRead = readOwnProperty(
    commitment,
    'mode',
    'KAR anchor commitment mode could not be read.'
  );
  const mode = modeRead.present ? modeRead.value : undefined;
  if (mode !== 'recompute' && mode !== 'supplied' && mode !== null) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment mode must be "recompute", "supplied", or null.'
    );
  }
  const procedureRead = readOwnProperty(
    commitment,
    'procedure',
    'KAR anchor commitment procedure could not be read.'
  );
  const procedure = procedureRead.present ? procedureRead.value : undefined;
  if (procedure !== null && typeof procedure !== 'string') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment procedure must be a string or null.'
    );
  }
  const witnessRead = readOwnProperty(
    commitment,
    'witness',
    'KAR anchor commitment witness could not be read.'
  );
  const rawWitness = witnessRead.present ? witnessRead.value : undefined;
  const witness =
    rawWitness === null ? null : validateWitnessRecords(rawWitness);
  const nodesRead = readOwnProperty(
    commitment,
    'nodes',
    'KAR anchor commitment nodes could not be read.'
  );
  const rawNodes = nodesRead.present ? nodesRead.value : undefined;
  if (!isArraySafe(rawNodes)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment nodes must be an array.'
    );
  }
  const nodeLength = readArrayLength(
    rawNodes,
    'KAR anchor commitment nodes length is invalid.'
  );
  const nodes: string[] = [];
  for (let i = 0; i < nodeLength; i += 1) {
    if (
      readArrayLength(
        rawNodes,
        'KAR anchor commitment nodes length is invalid.'
      ) !== nodeLength
    ) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes mutated during validation.'
      );
    }
    const elem = readOwnProperty(
      rawNodes,
      i,
      'KAR anchor commitment node could not be read.'
    );
    if (!elem.present) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes must be a dense string array.'
      );
    }
    if (
      readArrayLength(
        rawNodes,
        'KAR anchor commitment nodes length is invalid.'
      ) !== nodeLength
    ) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes mutated during validation.'
      );
    }
    const node: unknown = elem.value;
    if (typeof node !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes must be a dense string array.'
      );
    }
    nodes.push(node);
  }
  if (
    readArrayLength(
      rawNodes,
      'KAR anchor commitment nodes length is invalid.'
    ) !== nodeLength
  ) {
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
  return [...found].sort(compareUtf16);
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
  if (!isObjectSafe(anchor)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor must be an object.');
  }
  const modeRead = readOwnProperty(
    anchor,
    'mode',
    'KAR anchor mode could not be read.'
  );
  const mode = modeRead.present ? modeRead.value : undefined;
  if (mode === 'recompute') {
    const procRead = readOwnProperty(
      anchor,
      'procedure',
      'KAR recompute anchor procedure could not be read.'
    );
    const procedure = procRead.present ? procRead.value : undefined;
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
  const witnessRead = readOwnProperty(
    anchor,
    'witness',
    'KAR supplied anchor witness could not be read.'
  );
  const rawWitness = witnessRead.present ? witnessRead.value : undefined;
  const witness = validateWitnessRecords(rawWitness);
  witness.sort((a, b) => {
    if (a.nodeId !== b.nodeId) return compareUtf16(a.nodeId, b.nodeId);
    const aHas = a.queryTerm !== undefined ? 1 : 0;
    const bHas = b.queryTerm !== undefined ? 1 : 0;
    if (aHas !== bHas) return aHas - bHas;
    return compareUtf16(a.queryTerm ?? '', b.queryTerm ?? '');
  });
  const nodes = [...new Set(witness.map((record) => record.nodeId))].sort(
    compareUtf16
  );
  return {
    commitment: { mode: 'supplied', procedure: null, witness, nodes },
    rejected: nodes.some((id) => !lookup.has(id)),
  };
}
