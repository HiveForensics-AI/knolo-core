import { types } from 'node:util';
import { digest } from './canonicalize.js';
import {
  FRONTIERS,
  type EvidenceBinding,
  type Frontier,
  type Graph,
  type Image,
} from './types.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ROOT = /^sha256-[0-9a-f]{64}$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};

function hasExoticBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {}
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
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}
const REFLECT_OWN_KEYS = Reflect.ownKeys;

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function isNonNegSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0
  );
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    if (!isNonNegSafeInt(len)) return null;
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
    ) {
      return null;
    }
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) return null;
      out.push(value[i]);
    }
    if (!Object.is(value.length, len)) return null;
    return out;
  } catch {
    return null;
  }
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDay =
    month === 2 ? (isLeap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= maxDay;
}

function onlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  try {
    const ownKeys = REFLECT_OWN_KEYS(value);
    const enumKeys = OBJ_KEYS(value);
    if (ownKeys.length !== enumKeys.length) return false;
    return enumKeys.every((key) => allowed.includes(key));
  } catch {
    return false;
  }
}

export type PreparedImage = {
  image: Image;
  knowledgeRoot: string;
  texts: Map<string, string>;
};

export function prepareImage(input: unknown): PreparedImage | null {
  try {
    if (!isPlainRecord(input)) return null;
    if (!onlyKeys(input, ['version', 'evidence'])) return null;
    const version = ownProp(input, 'version');
    const rawEvidence = snapshotDenseArray(ownProp(input, 'evidence'));
    if (version !== 1 || !rawEvidence) return null;
    const evidence: { id: string; text: string }[] = [];
    const seen = new Set<string>();
    for (const item of rawEvidence) {
      if (!isPlainRecord(item)) return null;
      if (!onlyKeys(item, ['id', 'text'])) return null;
      const id = ownProp(item, 'id');
      const text = ownProp(item, 'text');
      if (typeof id !== 'string' || id.length === 0 || seen.has(id)) {
        return null;
      }
      if (typeof text !== 'string') return null;
      seen.add(id);
      evidence.push({ id, text });
    }
    evidence.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const image: Image = { version: 1, evidence };
    const texts = new Map(evidence.map((row) => [row.id, row.text]));
    return { image, knowledgeRoot: digest(image), texts };
  } catch {
    return null;
  }
}

function sortId<T extends { id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function prepareGraph(input: unknown): Graph | null {
  try {
    if (!isPlainRecord(input)) return null;
    if (
      !onlyKeys(input, [
        'version',
        'knowledgeRoot',
        'provenance',
        'nodes',
        'relations',
        'bindings',
      ])
    ) {
      return null;
    }
    const version = ownProp(input, 'version');
    const knowledgeRoot = ownProp(input, 'knowledgeRoot');
    const provenanceRaw = ownProp(input, 'provenance');
    if (
      version !== 1 ||
      typeof knowledgeRoot !== 'string' ||
      !ROOT.test(knowledgeRoot)
    ) {
      return null;
    }
    if (!isPlainRecord(provenanceRaw)) return null;
    if (!onlyKeys(provenanceRaw, ['producer', 'note'])) return null;
    const producer = ownProp(provenanceRaw, 'producer');
    const note = ownProp(provenanceRaw, 'note');
    if (typeof producer !== 'string' || producer.length === 0) return null;
    if (note !== undefined && typeof note !== 'string') return null;
    const rawNodes = snapshotDenseArray(ownProp(input, 'nodes'));
    const rawRelations = snapshotDenseArray(ownProp(input, 'relations'));
    const rawBindings = snapshotDenseArray(ownProp(input, 'bindings'));
    if (!rawNodes || !rawRelations || !rawBindings) return null;

    const nodes: { id: string }[] = [];
    const nodeIds = new Set<string>();
    for (const item of rawNodes) {
      if (!isPlainRecord(item)) return null;
      if (!onlyKeys(item, ['id'])) return null;
      const id = ownProp(item, 'id');
      if (typeof id !== 'string' || id.length === 0 || nodeIds.has(id)) {
        return null;
      }
      nodeIds.add(id);
      nodes.push({ id });
    }

    const relations: Graph['relations'] = [];
    const relationIds = new Set<string>();
    for (const item of rawRelations) {
      if (!isPlainRecord(item)) return null;
      if (!onlyKeys(item, ['id', 'from', 'relation', 'to'])) return null;
      const id = ownProp(item, 'id');
      const from = ownProp(item, 'from');
      const relation = ownProp(item, 'relation');
      const to = ownProp(item, 'to');
      if (typeof id !== 'string' || id.length === 0 || relationIds.has(id)) {
        return null;
      }
      if (typeof from !== 'string' || !nodeIds.has(from)) return null;
      if (typeof to !== 'string' || !nodeIds.has(to)) return null;
      if (typeof relation !== 'string' || relation.length === 0) return null;
      relationIds.add(id);
      relations.push({ id, from, relation, to });
    }

    const bindings: EvidenceBinding[] = [];
    const bindingIds = new Set<string>();
    for (const item of rawBindings) {
      const binding = normalizeBinding(item, nodeIds, bindingIds);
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
  } catch {
    return null;
  }
}

function normalizeBinding(
  item: unknown,
  nodeIds: Set<string>,
  bindingIds: Set<string>
): EvidenceBinding | null {
  if (!isPlainRecord(item)) return null;
  if (
    !onlyKeys(item, [
      'id',
      'nodeId',
      'evidenceId',
      'requirements',
      'authority',
      'unauthorized',
      'validFrom',
      'validUntil',
      'provenance',
    ])
  ) {
    return null;
  }
  const id = ownProp(item, 'id');
  const nodeId = ownProp(item, 'nodeId');
  const evidenceId = ownProp(item, 'evidenceId');
  const rawReqs = snapshotDenseArray(ownProp(item, 'requirements'));
  if (typeof id !== 'string' || id.length === 0 || bindingIds.has(id)) {
    return null;
  }
  if (typeof nodeId !== 'string' || !nodeIds.has(nodeId)) return null;
  if (typeof evidenceId !== 'string' || evidenceId.length === 0) return null;
  if (!rawReqs) return null;
  const requirements: string[] = [];
  const seenReq = new Set<string>();
  for (const requirement of rawReqs) {
    if (
      typeof requirement !== 'string' ||
      requirement.length === 0 ||
      seenReq.has(requirement)
    ) {
      return null;
    }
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
  const authority = ownProp(item, 'authority');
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
  const unauthorized = ownProp(item, 'unauthorized');
  if (unauthorized !== undefined) {
    if (unauthorized !== true && unauthorized !== false) return null;
    if (unauthorized === true) binding.unauthorized = true;
  }
  const validFrom = ownProp(item, 'validFrom');
  if (validFrom !== undefined) {
    if (!isValidIsoDate(validFrom)) return null;
    binding.validFrom = validFrom;
  }
  const validUntil = ownProp(item, 'validUntil');
  if (validUntil !== undefined) {
    if (!isValidIsoDate(validUntil)) return null;
    binding.validUntil = validUntil;
  }
  if (
    binding.validFrom !== undefined &&
    binding.validUntil !== undefined &&
    binding.validFrom >= binding.validUntil
  ) {
    return null;
  }
  const provenance = ownProp(item, 'provenance');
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
