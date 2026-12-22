import { evaluateBound } from './evaluate.js';
import { buildKarIndexes, prepareGraph, prepareImage, semanticRootOf, unresolvedEvidence, type PreparedImage } from './graph.js';
import { validatePlan } from './plan.js';
import {
  KAR_API,
  KAR_VERSION,
  KarError,
  karStatusCode,
  type Graph,
  type Image,
  type KarEvaluation,
  type KarImageIdentity,
  type KarIndexes,
  type KarResult,
  type KarSelectedEvidence,
  type Plan,
} from './types.js';
import { validateKarSidecar } from './validate.js';
import { projectKnowledgeImage, openKarImage, type KarImageInput } from './v5.js';

export type KarSession = {
  readonly experimental: true;
  readonly kind: 'v5' | 'projection';
  readonly image: KarImageIdentity;
  readonly graph: Graph;
  readonly projection: Image;
  readonly texts: ReadonlyMap<string, string>;
  readonly evidenceById: KarIndexes['evidenceById'];
  readonly nodeById: KarIndexes['nodeById'];
  readonly relationsByFrom: KarIndexes['relationsByFrom'];
  readonly bindingsByNode: KarIndexes['bindingsByNode'];
  readonly indexes: KarIndexes;
  readonly objects: ReadonlyMap<string, { id: string; text: string; source?: string; metadata?: Record<string, unknown> }>;
  readonly roots: {
    stateRoot: string | null;
    knowledgeRoot: string;
    semanticRoot: string;
    objectRoot: string | null;
    commitDigest: string | null;
  };
};

/**
 * Compile a session from a mounted V5 image and a CEG sidecar.
 * Indexes are built once. verifyKar does not accept this object.
 */
export function createKarSession(input: { image: KarImageInput; graph: unknown }): KarSession {
  const mounted = openKarImage(input.image);
  const sidecar = validateKarSidecar(input.graph);
  if (!sidecar.ok) throw new KarError(sidecar.errors[0].code, sidecar.errors[0].message, sidecar.errors);
  const projected = projectKnowledgeImage(mounted);
  const binding = bindingError(sidecar.value, projected);
  if (binding) throw new KarError(binding.code, binding.message, [binding]);
  if (unresolvedEvidence(sidecar.value.graph, projected.texts)) {
    const issue = {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'graph.bindings',
      message: 'The committed evidence graph names evidence that is not in this image.',
    };
    throw new KarError(issue.code, issue.message, [issue]);
  }
  return finishSession('v5', projected, sidecar.value.graph, {
    stateRoot: projected.stateRoot,
    objectRoot: projected.objectRoot,
    commitDigest: projected.commitDigest,
    objects: projected.objects,
  });
}

/**
 * Session over a research projection image and a CEG.
 * Used by conformance and by the scaling benchmark. V5 developers use createKarSession.
 */
export function createKarProjectionSession(input: { image: unknown; graph: unknown }): KarSession {
  const prepared = prepareImage(input.image);
  const graph = prepareGraph(input.graph);
  if (!prepared || !graph) {
    throw new KarError('KAR_GRAPH_INVALID', 'The projection image or committed evidence graph is not valid.');
  }
  if (graph.knowledgeRoot !== prepared.knowledgeRoot || unresolvedEvidence(graph, prepared.texts)) {
    throw new KarError('KAR_GRAPH_NOT_BOUND', 'The committed evidence graph is not bound to this projection.');
  }
  return finishSession('projection', prepared, graph, {
    stateRoot: null,
    objectRoot: null,
    commitDigest: null,
    objects: new Map([...prepared.texts].map(([id, text]) => [id, { id, text }])),
  });
}

function bindingError(
  sidecar: { stateRoot: string; objectRoot: string; commitDigest: string; knowledgeRoot: string },
  projected: { stateRoot: string; objectRoot: string; commitDigest: string; knowledgeRoot: string },
): { code: string; path: string; message: string } | null {
  if (sidecar.stateRoot !== projected.stateRoot) {
    return { code: 'KAR_GRAPH_NOT_BOUND', path: 'stateRoot', message: 'Sidecar stateRoot does not match the mounted V5 image.' };
  }
  if (sidecar.objectRoot !== projected.objectRoot) {
    return { code: 'KAR_GRAPH_NOT_BOUND', path: 'objectRoot', message: 'Sidecar objectRoot does not match the mounted V5 image.' };
  }
  if (sidecar.commitDigest !== projected.commitDigest) {
    return { code: 'KAR_GRAPH_NOT_BOUND', path: 'commitDigest', message: 'Sidecar commitDigest does not match the mounted V5 image.' };
  }
  if (sidecar.knowledgeRoot !== projected.knowledgeRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'knowledgeRoot',
      message: 'Sidecar knowledgeRoot does not match the frozen KAR projection of this image.',
    };
  }
  return null;
}

function finishSession(
  kind: 'v5' | 'projection',
  prepared: PreparedImage,
  graph: Graph,
  identity: {
    stateRoot: string | null;
    objectRoot: string | null;
    commitDigest: string | null;
    objects: Map<string, { id: string; text: string; source?: string; metadata?: Record<string, unknown> }>;
  },
): KarSession {
  const indexes = buildKarIndexes(graph, prepared.texts);
  const image: KarImageIdentity = {
    stateRoot: identity.stateRoot,
    knowledgeRoot: prepared.knowledgeRoot,
    objectRoot: identity.objectRoot,
    commitDigest: identity.commitDigest,
  };
  return {
    experimental: true,
    kind,
    image,
    graph,
    projection: prepared.image,
    texts: prepared.texts,
    evidenceById: indexes.evidenceById,
    nodeById: indexes.nodeById,
    relationsByFrom: indexes.relationsByFrom,
    bindingsByNode: indexes.bindingsByNode,
    indexes,
    objects: identity.objects,
    roots: {
      stateRoot: image.stateRoot,
      knowledgeRoot: image.knowledgeRoot,
      semanticRoot: semanticRootOf(graph),
      objectRoot: image.objectRoot,
      commitDigest: image.commitDigest,
    },
  };
}

const MAX_PLAN_DEPTH = 32;
const UNSERIALIZABLE_PLAN = new Error('Invalid KAR plan input.');

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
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

function isPlainPlanObject(value: unknown): value is Record<string, unknown> {
  if (!isObjectRecord(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    const plainProto =
      proto === Object.prototype ||
      proto === null ||
      (Object.getPrototypeOf(proto) === null && OBJECT_TO_STRING.call(value) === '[object Object]');
    if (!plainProto) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function snapshotPlanInput(value: unknown, active: Set<object>, depth: number): { ok: true; value: unknown } | { ok: false } {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  }
  if (typeof value !== 'object') {
    return { ok: false };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) {
    return { ok: false };
  }
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return { ok: false };
  }
  if (isArr) {
    const array = value as unknown[];
    active.add(array);
    try {
      const len = array.length;
      const copy: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (array.length !== len) return { ok: false };
        if (!Object.prototype.hasOwnProperty.call(array, i)) return { ok: false };
        let item: unknown;
        try {
          item = array[i];
        } catch {
          return { ok: false };
        }
        if (array.length !== len) return { ok: false };
        const child = snapshotPlanInput(item, active, depth + 1);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      if (array.length !== len) return { ok: false };
      return { ok: true, value: copy };
    } catch {
      return { ok: false };
    } finally {
      active.delete(array);
    }
  }
  if (!isPlainPlanObject(value)) {
    return { ok: false };
  }
  active.add(value);
  const copy: Record<string, unknown> = {};
  try {
    for (const key of Object.keys(value)) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlanInput(raw, active, depth + 1);
      if (!child.ok) return child;
      Object.defineProperty(copy, key, {
        value: child.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { ok: true, value: copy };
  } catch {
    return { ok: false };
  } finally {
    active.delete(value);
  }
}

function snapshotPlanForEvaluate(rawPlan: unknown): unknown {
  const snap = snapshotPlanInput(rawPlan, new Set(), 0);
  if (snap.ok) return snap.value;
  if (typeof rawPlan === 'function' || typeof rawPlan === 'symbol' || typeof rawPlan === 'bigint' || typeof rawPlan === 'number') {
    return rawPlan;
  }
  return UNSERIALIZABLE_PLAN;
}

export function evaluateKar(session: KarSession, input: { proposition: string; plan: unknown }): KarEvaluation {
  const propositionField = isObjectRecord(input) ? readOwnField(input, 'proposition') : { ok: false as const };
  const planField = isObjectRecord(input) ? readOwnField(input, 'plan') : { ok: false as const };
  const rawProposition = propositionField.ok && propositionField.present ? propositionField.value : undefined;
  const rawPlan = planField.ok && planField.present ? planField.value : undefined;
  const planInput = snapshotPlanForEvaluate(rawPlan);
  const plan = validatePlan(planInput);
  const certificate = evaluateBound({
    prepared: { image: session.projection, knowledgeRoot: session.image.knowledgeRoot, texts: session.texts as Map<string, string> },
    graph: session.graph,
    indexes: session.indexes,
    imageInput: session.projection,
    graphInput: session.graph,
    query: rawProposition,
    planInput,
    knowledgeRoot: session.image.knowledgeRoot,
    semanticRoot: session.roots.semanticRoot,
  });
  return toEvaluation(session, rawProposition as string, plan, certificate);
}

export function toEvaluation(session: KarSession, proposition: string, plan: Plan | null, certificate: KarResult): KarEvaluation {
  const choiceById = new Map(certificate.choices.map((choice) => [choice.evidenceId, choice]));
  const selectedEvidence: KarSelectedEvidence[] = certificate.evidenceIds.map((id) => {
    const object = session.objects.get(id);
    const row: KarSelectedEvidence = {
      id,
      frontiers: choiceById.get(id)?.frontiers ?? [],
    };
    const text = object?.text ?? session.texts.get(id);
    if (text !== undefined) row.text = text;
    if (object?.source !== undefined) row.source = object.source;
    if (object?.metadata !== undefined) row.metadata = object.metadata;
    return row;
  });
  return {
    experimental: true,
    api: KAR_API,
    version: KAR_VERSION,
    status: certificate.status,
    code: karStatusCode(certificate.status),
    proposition,
    plan,
    image: session.image,
    frontiers: certificate.frontiers,
    selectedEvidence,
    witnesses: certificate.witnesses,
    certificate,
  };
}
