import { digest } from './canonicalize.js';
import {
  FRONTIERS,
  type EvidenceBinding,
  type Frontier,
  type Graph,
  type Image,
  type KarIndexes,
  type Relation,
} from './types.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROOT = /^sha256-[0-9a-f]{64}$/;

export function isValidCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  // Date.UTC maps years 0-99 to 1900-1999, so set the year explicitly.
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isDenseArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) return false;
  }
  return true;
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export type PreparedImage = {
  image: Image;
  knowledgeRoot: string;
  texts: Map<string, string>;
};

export function prepareImage(input: unknown): PreparedImage | null {
  if (!isPlainRecord(input)) return null;
  const raw = input;
  if (!onlyKeys(raw, ['version', 'evidence'])) return null;
  if (raw.version !== 1 || !isDenseArray(raw.evidence)) return null;
  const evidence: { id: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const item of raw.evidence) {
    if (!isPlainRecord(item)) return null;
    const row = item as Record<string, unknown>;
    if (!onlyKeys(row, ['id', 'text'])) return null;
    if (typeof row.id !== 'string' || row.id.length === 0 || seen.has(row.id)) return null;
    if (typeof row.text !== 'string') return null;
    seen.add(row.id);
    evidence.push({ id: row.id, text: row.text });
  }
  evidence.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const image: Image = { version: 1, evidence };
  const texts = new Map(evidence.map((row) => [row.id, row.text]));
  return { image, knowledgeRoot: digest(image), texts };
}

function sortId<T extends { id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function prepareGraph(input: unknown): Graph | null {
  if (!isPlainRecord(input)) return null;
  const raw = input;
  if (!onlyKeys(raw, ['version', 'knowledgeRoot', 'provenance', 'nodes', 'relations', 'bindings'])) return null;
  if (raw.version !== 1 || typeof raw.knowledgeRoot !== 'string' || !ROOT.test(raw.knowledgeRoot)) return null;
  if (!isPlainRecord(raw.provenance)) return null;
  const provenanceRaw = raw.provenance;
  if (!onlyKeys(provenanceRaw, ['producer', 'note'])) return null;
  if (typeof provenanceRaw.producer !== 'string' || provenanceRaw.producer.length === 0) return null;
  if (provenanceRaw.note !== undefined && typeof provenanceRaw.note !== 'string') return null;
  if (!isDenseArray(raw.nodes) || !isDenseArray(raw.relations) || !isDenseArray(raw.bindings)) return null;

  const nodes: { id: string }[] = [];
  const nodeIds = new Set<string>();
  for (const item of raw.nodes) {
    if (!isPlainRecord(item)) return null;
    const row = item as Record<string, unknown>;
    if (!onlyKeys(row, ['id'])) return null;
    const id = row.id;
    if (typeof id !== 'string' || id.length === 0 || nodeIds.has(id)) return null;
    nodeIds.add(id);
    nodes.push({ id });
  }

  const relations: Graph['relations'] = [];
  const relationIds = new Set<string>();
  for (const item of raw.relations) {
    if (!isPlainRecord(item)) return null;
    const row = item as Record<string, unknown>;
    if (!onlyKeys(row, ['id', 'from', 'relation', 'to'])) return null;
    if (typeof row.id !== 'string' || row.id.length === 0 || relationIds.has(row.id)) return null;
    if (typeof row.from !== 'string' || !nodeIds.has(row.from)) return null;
    if (typeof row.to !== 'string' || !nodeIds.has(row.to)) return null;
    if (typeof row.relation !== 'string' || row.relation.length === 0) return null;
    relationIds.add(row.id);
    relations.push({ id: row.id, from: row.from, relation: row.relation, to: row.to });
  }

  const bindings: EvidenceBinding[] = [];
  const bindingIds = new Set<string>();
  for (const item of raw.bindings) {
    const binding = normalizeBinding(item, nodeIds, bindingIds);
    if (!binding) return null;
    bindingIds.add(binding.id);
    bindings.push(binding);
  }

  const provenance: Graph['provenance'] = { producer: provenanceRaw.producer };
  if (provenanceRaw.note !== undefined) provenance.note = provenanceRaw.note;
  return {
    version: 1,
    knowledgeRoot: raw.knowledgeRoot,
    provenance,
    nodes: sortId(nodes),
    relations: sortId(relations),
    bindings: sortId(bindings),
  };
}

function normalizeBinding(item: unknown, nodeIds: Set<string>, bindingIds: Set<string>): EvidenceBinding | null {
  if (!isPlainRecord(item)) return null;
  const row = item;
  if (!onlyKeys(row, ['id', 'nodeId', 'evidenceId', 'requirements', 'authority', 'unauthorized', 'validFrom', 'validUntil', 'provenance'])) return null;
  if (typeof row.id !== 'string' || row.id.length === 0 || bindingIds.has(row.id)) return null;
  if (typeof row.nodeId !== 'string' || !nodeIds.has(row.nodeId)) return null;
  if (typeof row.evidenceId !== 'string' || row.evidenceId.length === 0) return null;
  if (!isDenseArray(row.requirements)) return null;
  const requirements: string[] = [];
  const seenReq = new Set<string>();
  for (const requirement of row.requirements) {
    if (typeof requirement !== 'string' || requirement.length === 0 || seenReq.has(requirement)) return null;
    seenReq.add(requirement);
    requirements.push(requirement);
  }
  requirements.sort();
  const binding: EvidenceBinding = {
    id: row.id,
    nodeId: row.nodeId,
    evidenceId: row.evidenceId,
    requirements,
  };
  if (row.authority !== undefined) {
    if (typeof row.authority !== 'number' || !Number.isSafeInteger(row.authority) || Object.is(row.authority, -0)) return null;
    binding.authority = row.authority;
  }
  if (row.unauthorized !== undefined) {
    if (row.unauthorized !== true && row.unauthorized !== false) return null;
    if (row.unauthorized === true) binding.unauthorized = true;
  }
  if (row.validFrom !== undefined) {
    if (typeof row.validFrom !== 'string' || !isValidCalendarDate(row.validFrom)) return null;
    binding.validFrom = row.validFrom;
  }
  if (row.validUntil !== undefined) {
    if (typeof row.validUntil !== 'string' || !isValidCalendarDate(row.validUntil)) return null;
    binding.validUntil = row.validUntil;
  }
  if (row.provenance !== undefined) {
    if (typeof row.provenance !== 'string' || row.provenance.length === 0) return null;
    binding.provenance = row.provenance;
  }
  return binding;
}

export function isFrontier(value: unknown): value is Frontier {
  return typeof value === 'string' && (FRONTIERS as readonly string[]).includes(value);
}

export function semanticRootOf(graph: Graph): string {
  return digest({ knowledgeRoot: graph.knowledgeRoot, graph });
}

export function unresolvedEvidence(graph: Graph, texts: Map<string, string>): boolean {
  for (const binding of graph.bindings) {
    if (!texts.has(binding.evidenceId)) return true;
  }
  return false;
}

function pushGroup<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Build the immutable execution indexes for one prepared graph. */
export function buildKarIndexes(graph: Graph, texts: ReadonlyMap<string, string>): KarIndexes {
  const relationsByFrom = new Map<string, Relation[]>();
  for (const relation of graph.relations) pushGroup(relationsByFrom, relation.from, relation);
  for (const list of relationsByFrom.values()) {
    list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  const bindingsByNode = new Map<string, EvidenceBinding[]>();
  const bindingsByEvidence = new Map<string, EvidenceBinding[]>();
  for (const binding of graph.bindings) {
    pushGroup(bindingsByNode, binding.nodeId, binding);
    pushGroup(bindingsByEvidence, binding.evidenceId, binding);
  }

  const evidenceById = new Map<string, { id: string; text: string }>();
  for (const [id, text] of texts) evidenceById.set(id, { id, text });
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));

  return {
    evidenceById,
    nodeById,
    relationsByFrom,
    bindingsByNode,
    bindingsByEvidence,
  };
}
