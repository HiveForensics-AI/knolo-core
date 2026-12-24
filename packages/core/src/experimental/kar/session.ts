import { evaluateBound } from './evaluate.js';
import {
  buildKarIndexes,
  prepareGraph,
  prepareImage,
  semanticRootOf,
  unresolvedEvidence,
  type PreparedImage,
} from './graph.js';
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
import {
  projectKnowledgeImage,
  openKarImage,
  type KarImageInput,
} from './v5.js';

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
  readonly objects: ReadonlyMap<
    string,
    {
      id: string;
      text: string;
      source?: string;
      metadata?: Record<string, unknown>;
    }
  >;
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
export function createKarSession(input: {
  image: KarImageInput;
  graph: unknown;
}): KarSession {
  const mounted = openKarImage(input.image);
  const sidecar = validateKarSidecar(input.graph);
  if (!sidecar.ok)
    throw new KarError(
      sidecar.errors[0].code,
      sidecar.errors[0].message,
      sidecar.errors
    );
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
export function createKarProjectionSession(input: {
  image: unknown;
  graph: unknown;
}): KarSession {
  if (!isPlainPlanObject(input)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection session input must be a plain object.'
    );
  }
  const imageField = readOwnField(input, 'image');
  const graphField = readOwnField(input, 'graph');
  if (
    !imageField.ok ||
    !imageField.present ||
    !graphField.ok ||
    !graphField.present
  ) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection image or committed evidence graph is not valid.'
    );
  }
  const prepared = prepareImage(imageField.value);
  const graph = prepareGraph(graphField.value);
  if (!prepared || !graph) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection image or committed evidence graph is not valid.'
    );
  }
  if (
    graph.knowledgeRoot !== prepared.knowledgeRoot ||
    unresolvedEvidence(graph, prepared.texts)
  ) {
    throw new KarError(
      'KAR_GRAPH_NOT_BOUND',
      'The committed evidence graph is not bound to this projection.'
    );
  }
  return finishSession('projection', prepared, graph, {
    stateRoot: null,
    objectRoot: null,
    commitDigest: null,
    objects: new Map(
      [...prepared.texts].map(([id, text]) => [id, { id, text }])
    ),
  });
}

function bindingError(
  sidecar: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  },
  projected: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  }
): { code: string; path: string; message: string } | null {
  if (sidecar.stateRoot !== projected.stateRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'stateRoot',
      message: 'Sidecar stateRoot does not match the mounted V5 image.',
    };
  }
  if (sidecar.objectRoot !== projected.objectRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'objectRoot',
      message: 'Sidecar objectRoot does not match the mounted V5 image.',
    };
  }
  if (sidecar.commitDigest !== projected.commitDigest) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'commitDigest',
      message: 'Sidecar commitDigest does not match the mounted V5 image.',
    };
  }
  if (sidecar.knowledgeRoot !== projected.knowledgeRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'knowledgeRoot',
      message:
        'Sidecar knowledgeRoot does not match the frozen KAR projection of this image.',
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
    objects: Map<
      string,
      {
        id: string;
        text: string;
        source?: string;
        metadata?: Record<string, unknown>;
      }
    >;
  }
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
// The same cap as for a closure. A valid plan can list every evidence id.
const MAX_PLAN_NODES = 500_000;
// Each object costs about 15 built-in slot checks, so objects keep a lower cap.
const MAX_PLAN_OBJECTS = 25_000;
const UNSERIALIZABLE_PLAN = new Error('Invalid KAR plan input.');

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

function hasIntrinsicSlotBrand(value: object): boolean {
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

function isPlainPlanObject(
  value: unknown,
  slotSafe?: WeakSet<object>
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (ERROR_IS_ERROR) {
      if (ERROR_IS_ERROR(value)) return false;
    }
    if (value instanceof Error) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (slotSafe && slotSafe.has(value)) return true;
    if (hasIntrinsicSlotBrand(value)) return false;
    if (slotSafe) slotSafe.add(value);
    return true;
  } catch {
    return false;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

interface PlanSnapshotBudget {
  visited: number;
  objects: number;
  slotSafe: WeakSet<object>;
}

function snapshotPlanInput(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: PlanSnapshotBudget
): { ok: true; value: unknown } | { ok: false } {
  budget.visited += 1;
  if (budget.visited > MAX_PLAN_NODES) {
    return { ok: false };
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0)
      ? { ok: true, value }
      : { ok: false };
  }
  if (typeof value !== 'object') {
    return { ok: false };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) {
    return { ok: false };
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return { ok: false };
  }
  if (isArr) {
    const array = value as unknown[];
    active.add(array);
    try {
      const len = array.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > MAX_PLAN_NODES - budget.visited ||
        Object.keys(array).length < len
      ) {
        return { ok: false };
      }
      const copy: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (array.length !== len) return { ok: false };
        if (!REFLECT_APPLY(HAS_OWN, array, [i])) return { ok: false };
        let item: unknown;
        try {
          item = array[i];
        } catch {
          return { ok: false };
        }
        if (array.length !== len) return { ok: false };
        const child = snapshotPlanInput(item, active, depth + 1, budget);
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
  budget.objects += 1;
  if (budget.objects > MAX_PLAN_OBJECTS) return { ok: false };
  if (!isPlainPlanObject(value, budget.slotSafe)) {
    return { ok: false };
  }
  active.add(value);
  const copy: Record<string, unknown> = {};
  try {
    const keys = Object.keys(value);
    if (keys.length > MAX_PLAN_NODES - budget.visited) {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlanInput(raw, active, depth + 1, budget);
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
  const snap = snapshotPlanInput(rawPlan, new Set(), 0, {
    visited: 0,
    objects: 0,
    slotSafe: new WeakSet<object>(),
  });
  if (snap.ok) return snap.value;
  if (
    typeof rawPlan === 'function' ||
    typeof rawPlan === 'symbol' ||
    typeof rawPlan === 'bigint' ||
    typeof rawPlan === 'number'
  ) {
    return rawPlan;
  }
  return UNSERIALIZABLE_PLAN;
}

export function evaluateKar(
  session: KarSession,
  input: { proposition: string; plan: unknown }
): KarEvaluation {
  if (!isPlainPlanObject(session)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session must be a valid session object.'
    );
  }
  const validInput = isPlainPlanObject(input);
  const propositionField = validInput
    ? readOwnField(input, 'proposition')
    : { ok: false as const };
  const planField = validInput
    ? readOwnField(input, 'plan')
    : { ok: false as const };
  const rawProposition =
    propositionField.ok && propositionField.present
      ? propositionField.value
      : undefined;
  const rawPlan =
    planField.ok && planField.present ? planField.value : undefined;
  const planInput = snapshotPlanForEvaluate(rawPlan);
  const plan = validatePlan(planInput);
  const certificate = evaluateBound({
    prepared: {
      image: session.projection,
      knowledgeRoot: session.image.knowledgeRoot,
      texts: session.texts as Map<string, string>,
    },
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

export function toEvaluation(
  session: KarSession,
  proposition: string,
  plan: Plan | null,
  certificate: KarResult
): KarEvaluation {
  const choiceById = new Map(
    certificate.choices.map((choice) => [choice.evidenceId, choice])
  );
  const selectedEvidence: KarSelectedEvidence[] = certificate.evidenceIds.map(
    (id) => {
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
    }
  );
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
