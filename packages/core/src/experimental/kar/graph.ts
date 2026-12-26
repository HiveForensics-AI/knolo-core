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
import { PROMISE_THEN } from '../../utils/promise_then.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROOT = /^sha256-[0-9a-f]{64}$/;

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
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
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
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function snapshotPlainWithAllowedKeys(
  value: unknown,
  allowed: readonly string[]
): Record<string, unknown> | null {
  if (!isPlainRecord(value)) return null;
  try {
    const keys = Object.keys(value);
    const out: Record<string, unknown> = Object.create(null);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (!allowed.includes(key)) return null;
      Object.defineProperty(out, key, {
        value: value[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } catch {
    return null;
  }
}

function readDenseArray(value: unknown): unknown[] | null {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return null;
  }
  if (!isArr) return null;
  try {
    const arr = value as unknown[];
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    if (Object.keys(arr).length < len) return null;
    const items: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) return null;
      items.push(arr[i]);
      if (arr.length !== len) return null;
    }
    return items;
  } catch {
    return null;
  }
}

export function isValidCalendarDate(value: string): boolean {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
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

export type PreparedImage = {
  image: Image;
  knowledgeRoot: string;
  texts: Map<string, string>;
};

export function prepareImage(input: unknown): PreparedImage | null {
  const raw = snapshotPlainWithAllowedKeys(input, ['version', 'evidence']);
  if (!raw) return null;
  if (raw.version !== 1) return null;
  const rawEvidence = readDenseArray(raw.evidence);
  if (!rawEvidence) return null;
  const evidence: { id: string; text: string }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawEvidence.length; i += 1) {
    const row = snapshotPlainWithAllowedKeys(rawEvidence[i], ['id', 'text']);
    if (!row) return null;
    const id = row.id;
    const text = row.text;
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) return null;
    if (typeof text !== 'string') return null;
    seen.add(id);
    evidence.push({ id, text });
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
  const raw = snapshotPlainWithAllowedKeys(input, [
    'version',
    'knowledgeRoot',
    'provenance',
    'nodes',
    'relations',
    'bindings',
  ]);
  if (!raw) return null;
  const version = raw.version;
  const knowledgeRoot = raw.knowledgeRoot;
  if (
    version !== 1 ||
    typeof knowledgeRoot !== 'string' ||
    !ROOT.test(knowledgeRoot)
  )
    return null;
  const provenanceRaw = snapshotPlainWithAllowedKeys(raw.provenance, [
    'producer',
    'note',
  ]);
  if (!provenanceRaw) return null;
  const producer = provenanceRaw.producer;
  const note = provenanceRaw.note;
  if (typeof producer !== 'string' || producer.length === 0) return null;
  if (note !== undefined && typeof note !== 'string') return null;
  const rawNodes = readDenseArray(raw.nodes);
  const rawRelations = readDenseArray(raw.relations);
  const rawBindings = readDenseArray(raw.bindings);
  if (!rawNodes || !rawRelations || !rawBindings) return null;

  const nodes: { id: string }[] = [];
  const nodeIds = new Set<string>();
  for (let i = 0; i < rawNodes.length; i += 1) {
    const row = snapshotPlainWithAllowedKeys(rawNodes[i], ['id']);
    if (!row) return null;
    const id = row.id;
    if (typeof id !== 'string' || id.length === 0 || nodeIds.has(id))
      return null;
    nodeIds.add(id);
    nodes.push({ id });
  }

  const relations: Graph['relations'] = [];
  const relationIds = new Set<string>();
  for (let i = 0; i < rawRelations.length; i += 1) {
    const row = snapshotPlainWithAllowedKeys(rawRelations[i], [
      'id',
      'from',
      'relation',
      'to',
    ]);
    if (!row) return null;
    const id = row.id;
    const from = row.from;
    const to = row.to;
    const relation = row.relation;
    if (typeof id !== 'string' || id.length === 0 || relationIds.has(id))
      return null;
    if (typeof from !== 'string' || !nodeIds.has(from)) return null;
    if (typeof to !== 'string' || !nodeIds.has(to)) return null;
    if (typeof relation !== 'string' || relation.length === 0) return null;
    relationIds.add(id);
    relations.push({ id, from, relation, to });
  }

  const bindings: EvidenceBinding[] = [];
  const bindingIds = new Set<string>();
  for (let i = 0; i < rawBindings.length; i += 1) {
    const binding = normalizeBinding(rawBindings[i], nodeIds, bindingIds);
    if (!binding) return null;
    bindingIds.add(binding.id);
    bindings.push(binding);
  }

  const provenance: Graph['provenance'] = { producer };
  if (note !== undefined) provenance.note = note;
  return {
    version: 1,
    knowledgeRoot,
    provenance,
    nodes: sortId(nodes),
    relations: sortId(relations),
    bindings: sortId(bindings),
  };
}

function normalizeBinding(
  item: unknown,
  nodeIds: Set<string>,
  bindingIds: Set<string>
): EvidenceBinding | null {
  const row = snapshotPlainWithAllowedKeys(item, [
    'id',
    'nodeId',
    'evidenceId',
    'requirements',
    'authority',
    'unauthorized',
    'validFrom',
    'validUntil',
    'provenance',
  ]);
  if (!row) return null;
  const id = row.id;
  const nodeId = row.nodeId;
  const evidenceId = row.evidenceId;
  if (typeof id !== 'string' || id.length === 0 || bindingIds.has(id))
    return null;
  if (typeof nodeId !== 'string' || !nodeIds.has(nodeId)) return null;
  if (typeof evidenceId !== 'string' || evidenceId.length === 0) return null;
  const rawReqs = readDenseArray(row.requirements);
  if (!rawReqs) return null;
  const requirements: string[] = [];
  const seenReq = new Set<string>();
  for (let i = 0; i < rawReqs.length; i += 1) {
    const requirement = rawReqs[i];
    if (
      typeof requirement !== 'string' ||
      requirement.length === 0 ||
      seenReq.has(requirement)
    )
      return null;
    seenReq.add(requirement);
    requirements.push(requirement);
  }
  requirements.sort();
  const binding: EvidenceBinding = {
    id,
    nodeId,
    evidenceId,
    requirements,
  };
  const authority = row.authority;
  if (authority !== undefined) {
    if (
      typeof authority !== 'number' ||
      !Number.isSafeInteger(authority) ||
      Object.is(authority, -0)
    ) {
      return null;
    }
    binding.authority = authority;
  }
  const unauthorized = row.unauthorized;
  if (unauthorized !== undefined) {
    if (unauthorized !== true && unauthorized !== false) return null;
    if (unauthorized === true) binding.unauthorized = true;
  }
  const validFrom = row.validFrom;
  if (validFrom !== undefined) {
    if (typeof validFrom !== 'string' || !isValidCalendarDate(validFrom))
      return null;
    binding.validFrom = validFrom;
  }
  const validUntil = row.validUntil;
  if (validUntil !== undefined) {
    if (typeof validUntil !== 'string' || !isValidCalendarDate(validUntil))
      return null;
    binding.validUntil = validUntil;
  }
  const provenance = row.provenance;
  if (provenance !== undefined) {
    if (typeof provenance !== 'string' || provenance.length === 0) return null;
    binding.provenance = provenance;
  }
  return binding;
}

export function isFrontier(value: unknown): value is Frontier {
  return (
    typeof value === 'string' &&
    (FRONTIERS as readonly string[]).includes(value)
  );
}

export function semanticRootOf(graph: Graph): string {
  return digest({ knowledgeRoot: graph.knowledgeRoot, graph });
}

export function unresolvedEvidence(
  graph: Graph,
  texts: Map<string, string>
): boolean {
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
export function buildKarIndexes(
  graph: Graph,
  texts: ReadonlyMap<string, string>
): KarIndexes {
  const relationsByFrom = new Map<string, Relation[]>();
  for (const relation of graph.relations)
    pushGroup(relationsByFrom, relation.from, relation);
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
