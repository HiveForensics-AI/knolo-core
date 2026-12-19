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
const MAX_ARRAY_LEN = 500_000;
const MAX_REQUIREMENTS = 50_000;

function codeUnitCompare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function onlyOwnKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(value);
  } catch {
    return false;
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (typeof key !== 'string' || !allowed.includes(key)) return false;
  }
  return true;
}

function tryReadOwn(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    const value = Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function trySnapshotArray(value: unknown, maxLen: number): unknown[] | null {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return null;
  }
  if (!isArr) return null;
  let len: unknown;
  try {
    len = (value as readonly unknown[]).length;
  } catch {
    return null;
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen
  ) {
    return null;
  }
  const arr = value as readonly unknown[];
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (arr.length !== len) return null;
      if (!Object.prototype.hasOwnProperty.call(arr, i)) return null;
      const item = arr[i];
      if (arr.length !== len) return null;
      out.push(item);
    } catch {
      return null;
    }
  }
  try {
    if (arr.length !== len) return null;
  } catch {
    return null;
  }
  return out;
}

function readOwnOrThrow(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
  } catch {
    throw new TypeError(`Failed to read ${label}.`);
  }
}

function snapshotDenseArrayOrThrow<T>(
  value: unknown,
  label: string,
  maxLen: number
): T[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len: unknown;
  try {
    len = (value as readonly unknown[]).length;
  } catch {
    throw new TypeError(`Failed to read ${label} length.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  if (len > maxLen) {
    throw new RangeError(
      `${label} exceeds maximum allowed length of ${maxLen}.`
    );
  }
  const arr = value as readonly unknown[];
  const out: T[] = [];
  for (let i = 0; i < len; i += 1) {
    let item: unknown;
    try {
      if (arr.length !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
      if (!Object.prototype.hasOwnProperty.call(arr, i)) {
        throw new TypeError(`${label} must not contain sparse holes.`);
      }
      item = arr[i];
      if (arr.length !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`Failed to read ${label}[${i}].`);
    }
    out.push(item as T);
  }
  try {
    if (arr.length !== len) {
      throw new TypeError(`${label} length mutated during snapshot.`);
    }
  } catch (error) {
    if (error instanceof TypeError) throw error;
    throw new TypeError(`Failed to verify ${label} length.`);
  }
  return out;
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
  if (!isPlainObject(input)) return null;
  if (!onlyOwnKeys(input, ['version', 'evidence'])) return null;
  const versionRead = tryReadOwn(input, 'version');
  const evidenceRead = tryReadOwn(input, 'evidence');
  if (!versionRead.ok || !evidenceRead.ok || versionRead.value !== 1)
    return null;
  const rawEvidence = trySnapshotArray(evidenceRead.value, MAX_ARRAY_LEN);
  if (!rawEvidence) return null;

  const evidence: { id: string; text: string }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawEvidence.length; i += 1) {
    const item = rawEvidence[i];
    if (!isPlainObject(item)) return null;
    if (!onlyOwnKeys(item, ['id', 'text'])) return null;
    const idRead = tryReadOwn(item, 'id');
    const textRead = tryReadOwn(item, 'text');
    if (!idRead.ok || !textRead.ok) return null;
    const id = idRead.value;
    const text = textRead.value;
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) return null;
    if (typeof text !== 'string') return null;
    seen.add(id);
    evidence.push({ id, text });
  }
  evidence.sort((a, b) => codeUnitCompare(a.id, b.id));
  const image: Image = { version: 1, evidence };
  const texts = new Map(evidence.map((row) => [row.id, row.text]));
  return { image, knowledgeRoot: digest(image), texts };
}

function sortId<T extends { id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => codeUnitCompare(a.id, b.id));
}

export function prepareGraph(input: unknown): Graph | null {
  if (!isPlainObject(input)) return null;
  if (
    !onlyOwnKeys(input, [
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
  const versionRead = tryReadOwn(input, 'version');
  const knowledgeRootRead = tryReadOwn(input, 'knowledgeRoot');
  const provenanceRead = tryReadOwn(input, 'provenance');
  const nodesRead = tryReadOwn(input, 'nodes');
  const relationsRead = tryReadOwn(input, 'relations');
  const bindingsRead = tryReadOwn(input, 'bindings');
  if (
    !versionRead.ok ||
    !knowledgeRootRead.ok ||
    !provenanceRead.ok ||
    !nodesRead.ok ||
    !relationsRead.ok ||
    !bindingsRead.ok
  ) {
    return null;
  }
  if (
    versionRead.value !== 1 ||
    typeof knowledgeRootRead.value !== 'string' ||
    !ROOT.test(knowledgeRootRead.value)
  ) {
    return null;
  }
  if (!isPlainObject(provenanceRead.value)) return null;
  if (!onlyOwnKeys(provenanceRead.value, ['producer', 'note'])) return null;
  const producerRead = tryReadOwn(provenanceRead.value, 'producer');
  const noteRead = tryReadOwn(provenanceRead.value, 'note');
  if (!producerRead.ok || !noteRead.ok) return null;
  if (typeof producerRead.value !== 'string' || producerRead.value.length === 0)
    return null;
  if (noteRead.value !== undefined && typeof noteRead.value !== 'string')
    return null;

  const rawNodes = trySnapshotArray(nodesRead.value, MAX_ARRAY_LEN);
  const rawRelations = trySnapshotArray(relationsRead.value, MAX_ARRAY_LEN);
  const rawBindings = trySnapshotArray(bindingsRead.value, MAX_ARRAY_LEN);
  if (!rawNodes || !rawRelations || !rawBindings) return null;

  const nodes: { id: string }[] = [];
  const nodeIds = new Set<string>();
  for (let i = 0; i < rawNodes.length; i += 1) {
    const item = rawNodes[i];
    if (!isPlainObject(item)) return null;
    if (!onlyOwnKeys(item, ['id'])) return null;
    const idRead = tryReadOwn(item, 'id');
    if (!idRead.ok) return null;
    const id = idRead.value;
    if (typeof id !== 'string' || id.length === 0 || nodeIds.has(id))
      return null;
    nodeIds.add(id);
    nodes.push({ id });
  }

  const relations: Graph['relations'] = [];
  const relationIds = new Set<string>();
  for (let i = 0; i < rawRelations.length; i += 1) {
    const item = rawRelations[i];
    if (!isPlainObject(item)) return null;
    if (!onlyOwnKeys(item, ['id', 'from', 'relation', 'to'])) return null;
    const idRead = tryReadOwn(item, 'id');
    const fromRead = tryReadOwn(item, 'from');
    const relRead = tryReadOwn(item, 'relation');
    const toRead = tryReadOwn(item, 'to');
    if (!idRead.ok || !fromRead.ok || !relRead.ok || !toRead.ok) return null;
    const id = idRead.value;
    const from = fromRead.value;
    const relation = relRead.value;
    const to = toRead.value;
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

  const provenance: Graph['provenance'] = { producer: producerRead.value };
  if (noteRead.value !== undefined) provenance.note = noteRead.value;
  return {
    version: 1,
    knowledgeRoot: knowledgeRootRead.value,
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
  if (!isPlainObject(item)) return null;
  if (
    !onlyOwnKeys(item, [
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
  const idRead = tryReadOwn(item, 'id');
  const nodeIdRead = tryReadOwn(item, 'nodeId');
  const evidenceIdRead = tryReadOwn(item, 'evidenceId');
  const reqsRead = tryReadOwn(item, 'requirements');
  const authRead = tryReadOwn(item, 'authority');
  const unauthRead = tryReadOwn(item, 'unauthorized');
  const fromRead = tryReadOwn(item, 'validFrom');
  const untilRead = tryReadOwn(item, 'validUntil');
  const provRead = tryReadOwn(item, 'provenance');
  if (
    !idRead.ok ||
    !nodeIdRead.ok ||
    !evidenceIdRead.ok ||
    !reqsRead.ok ||
    !authRead.ok ||
    !unauthRead.ok ||
    !fromRead.ok ||
    !untilRead.ok ||
    !provRead.ok
  ) {
    return null;
  }

  const id = idRead.value;
  const nodeId = nodeIdRead.value;
  const evidenceId = evidenceIdRead.value;
  if (typeof id !== 'string' || id.length === 0 || bindingIds.has(id))
    return null;
  if (typeof nodeId !== 'string' || !nodeIds.has(nodeId)) return null;
  if (typeof evidenceId !== 'string' || evidenceId.length === 0) return null;

  const rawRequirements = trySnapshotArray(reqsRead.value, MAX_REQUIREMENTS);
  if (!rawRequirements) return null;
  const requirements: string[] = [];
  const seenReq = new Set<string>();
  for (let i = 0; i < rawRequirements.length; i += 1) {
    const requirement = rawRequirements[i];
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
  requirements.sort(codeUnitCompare);

  const binding: EvidenceBinding = {
    id,
    nodeId,
    evidenceId,
    requirements,
  };
  if (authRead.value !== undefined) {
    if (
      typeof authRead.value !== 'number' ||
      !Number.isSafeInteger(authRead.value) ||
      Object.is(authRead.value, -0)
    ) {
      return null;
    }
    binding.authority = authRead.value;
  }
  if (unauthRead.value !== undefined) {
    if (unauthRead.value !== true && unauthRead.value !== false) return null;
    if (unauthRead.value === true) binding.unauthorized = true;
  }
  if (fromRead.value !== undefined) {
    if (
      typeof fromRead.value !== 'string' ||
      !isValidCalendarDate(fromRead.value)
    )
      return null;
    binding.validFrom = fromRead.value;
  }
  if (untilRead.value !== undefined) {
    if (
      typeof untilRead.value !== 'string' ||
      !isValidCalendarDate(untilRead.value)
    )
      return null;
    binding.validUntil = untilRead.value;
  }
  if (provRead.value !== undefined) {
    if (typeof provRead.value !== 'string' || provRead.value.length === 0)
      return null;
    binding.provenance = provRead.value;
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
  if (!isPlainObject(graph)) {
    throw new TypeError('graph must be a plain object.');
  }
  const knowledgeRoot = readOwnOrThrow(
    graph,
    'knowledgeRoot',
    'graph.knowledgeRoot'
  );
  if (typeof knowledgeRoot !== 'string') {
    throw new TypeError('graph.knowledgeRoot must be a string.');
  }
  let keys: string[];
  try {
    keys = Object.keys(graph);
  } catch {
    throw new TypeError('Failed to enumerate graph keys.');
  }
  const graphSnapshot: Record<string, unknown> = {};
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const value =
      key === 'knowledgeRoot'
        ? knowledgeRoot
        : readOwnOrThrow(graph, key, `graph.${key}`);
    Object.defineProperty(graphSnapshot, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return digest({ knowledgeRoot, graph: graphSnapshot });
}

export function unresolvedEvidence(
  graph: Graph,
  texts: Map<string, string>
): boolean {
  if (!isPlainObject(graph)) {
    throw new TypeError('graph must be a plain object.');
  }
  if (!(texts instanceof Map)) {
    throw new TypeError('texts must be a Map.');
  }
  for (const [id, text] of Map.prototype.entries.call(texts)) {
    if (typeof id !== 'string' || typeof text !== 'string') {
      throw new TypeError(
        'texts entries must map string ids to string values.'
      );
    }
  }
  const bindings = snapshotDenseArrayOrThrow<EvidenceBinding>(
    readOwnOrThrow(graph, 'bindings', 'graph.bindings'),
    'graph.bindings',
    MAX_ARRAY_LEN
  );
  for (let i = 0; i < bindings.length; i += 1) {
    const binding = bindings[i];
    if (!isPlainObject(binding)) {
      throw new TypeError(`graph.bindings[${i}] must be a plain object.`);
    }
    const evidenceId = readOwnOrThrow(
      binding,
      'evidenceId',
      `graph.bindings[${i}].evidenceId`
    );
    if (typeof evidenceId !== 'string') {
      throw new TypeError(`graph.bindings[${i}].evidenceId must be a string.`);
    }
    if (!Map.prototype.has.call(texts, evidenceId)) return true;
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
  if (!isPlainObject(graph)) {
    throw new TypeError('graph must be a plain object.');
  }
  if (!(texts instanceof Map)) {
    throw new TypeError('texts must be a Map.');
  }
  const relations = snapshotDenseArrayOrThrow<Relation>(
    readOwnOrThrow(graph, 'relations', 'graph.relations'),
    'graph.relations',
    MAX_ARRAY_LEN
  );
  const bindings = snapshotDenseArrayOrThrow<EvidenceBinding>(
    readOwnOrThrow(graph, 'bindings', 'graph.bindings'),
    'graph.bindings',
    MAX_ARRAY_LEN
  );
  const nodes = snapshotDenseArrayOrThrow<Graph['nodes'][number]>(
    readOwnOrThrow(graph, 'nodes', 'graph.nodes'),
    'graph.nodes',
    MAX_ARRAY_LEN
  );

  const groupedRelations = new Map<
    string,
    Array<{ id: string; relation: Relation }>
  >();
  for (let i = 0; i < relations.length; i += 1) {
    const relation = relations[i];
    if (!isPlainObject(relation)) {
      throw new TypeError(`graph.relations[${i}] must be a plain object.`);
    }
    const from = readOwnOrThrow(relation, 'from', `graph.relations[${i}].from`);
    if (typeof from !== 'string') {
      throw new TypeError(`graph.relations[${i}].from must be a string.`);
    }
    const id = readOwnOrThrow(relation, 'id', `graph.relations[${i}].id`);
    if (typeof id !== 'string') {
      throw new TypeError(`graph.relations[${i}].id must be a string.`);
    }
    pushGroup(groupedRelations, from, { id, relation });
  }
  const relationsByFrom = new Map<string, Relation[]>();
  for (const [from, pairs] of groupedRelations.entries()) {
    pairs.sort((a, b) => codeUnitCompare(a.id, b.id));
    const sorted: Relation[] = [];
    for (let i = 0; i < pairs.length; i += 1) {
      sorted.push(pairs[i].relation);
    }
    relationsByFrom.set(from, sorted);
  }

  const bindingsByNode = new Map<string, EvidenceBinding[]>();
  const bindingsByEvidence = new Map<string, EvidenceBinding[]>();
  for (let i = 0; i < bindings.length; i += 1) {
    const binding = bindings[i];
    if (!isPlainObject(binding)) {
      throw new TypeError(`graph.bindings[${i}] must be a plain object.`);
    }
    const nodeId = readOwnOrThrow(
      binding,
      'nodeId',
      `graph.bindings[${i}].nodeId`
    );
    if (typeof nodeId !== 'string') {
      throw new TypeError(`graph.bindings[${i}].nodeId must be a string.`);
    }
    const evidenceId = readOwnOrThrow(
      binding,
      'evidenceId',
      `graph.bindings[${i}].evidenceId`
    );
    if (typeof evidenceId !== 'string') {
      throw new TypeError(`graph.bindings[${i}].evidenceId must be a string.`);
    }
    pushGroup(bindingsByNode, nodeId, binding);
    pushGroup(bindingsByEvidence, evidenceId, binding);
  }

  const evidenceById = new Map<string, { id: string; text: string }>();
  for (const [id, text] of Map.prototype.entries.call(texts)) {
    if (typeof id !== 'string' || typeof text !== 'string') {
      throw new TypeError(
        'texts entries must map string ids to string values.'
      );
    }
    evidenceById.set(id, { id, text });
  }

  const nodeById = new Map<string, Graph['nodes'][number]>();
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!isPlainObject(node)) {
      throw new TypeError(`graph.nodes[${i}] must be a plain object.`);
    }
    const id = readOwnOrThrow(node, 'id', `graph.nodes[${i}].id`);
    if (typeof id !== 'string') {
      throw new TypeError(`graph.nodes[${i}].id must be a string.`);
    }
    nodeById.set(id, node);
  }

  return {
    evidenceById,
    nodeById,
    relationsByFrom,
    bindingsByNode,
    bindingsByEvidence,
  };
}
