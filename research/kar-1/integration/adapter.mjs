import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import { digest, evaluate } from '../dist/index.js';

const textDecoder = new TextDecoder('utf-8', { fatal: true });
const textEncoder = new TextEncoder();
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
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const NOOP = () => {};

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeArrayLength(value) {
  try {
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    return len;
  } catch {
    return null;
  }
}

function hasExoticBuiltinBrand(value) {
  if (ArrayBuffer.isView(value)) return true;
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch {}
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [FINALIZATION_SENTINEL]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [FINALIZATION_SENTINEL]); return true; } catch {}
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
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
  if (WEAKREF_DEREF) {
    try { REFLECT_APPLY(WEAKREF_DEREF, value, []); return true; } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [FINALIZATION_SENTINEL]); return true; } catch {}
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * V5 `stateRoot` is the mounted image identity.
 * Frozen KAR `KnowledgeRoot` is the research digest of `{ version: 1, evidence }`.
 * The spec forbids treating that research digest as a V5 state root, so the
 * sidecar stores both and KAR's `G.knowledgeRoot` is the projection root.
 * A state-root mismatch is `GRAPH_NOT_BOUND` at this boundary.
 */

export function projectKnowledgeImage(image) {
  let rawObjects;
  try {
    if (!image || typeof image !== 'object') {
      throw new TypeError('KAR projection requires a mounted V5 image.');
    }
    rawObjects = image.objects;
  } catch {
    throw new TypeError('KAR projection requires a mounted V5 image.');
  }
  if (!safeIsArray(rawObjects)) {
    throw new TypeError('KAR projection requires a mounted V5 image.');
  }
  const evidence = rawObjects.map((object) => ({
    id: object.id,
    text: textDecoder.decode(object.bytes),
  }));
  evidence.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const projection = { version: 1, evidence };
  return {
    image: projection,
    knowledgeRoot: digest(projection),
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
  };
}

export function openKarImage(imageBytes) {
  const image = mountKnowledgeImageV5(imageBytes);
  const projection = projectKnowledgeImage(image);
  const objects = new Map(image.objects.map((object) => [object.id, object]));
  return {
    stateRoot: image.stateRoot,
    projectionRoot: projection.knowledgeRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    projection,
    evidenceIds() {
      return projection.image.evidence.map((row) => row.id);
    },
    hasEvidence(id) {
      return objects.has(id);
    },
    evidenceText(id) {
      const object = objects.get(id);
      return object ? textDecoder.decode(object.bytes) : undefined;
    },
    evidenceMetadata(id) {
      const object = objects.get(id);
      if (!object) return undefined;
      return { kind: object.kind, meta: object.meta };
    },
  };
}

export function createPilotImage(documents) {
  if (!safeIsArray(documents)) {
    throw new TypeError('createPilotImage requires an array of documents.');
  }
  const len = safeArrayLength(documents);
  if (len === null) {
    throw new TypeError('createPilotImage requires an array of documents.');
  }
  const objects = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex = false;
    let document;
    try {
      hasIndex = REFLECT_APPLY(HAS_OWN, documents, [i]);
      document = hasIndex ? documents[i] : undefined;
    } catch {
      throw new TypeError('createPilotImage document entry could not be read.');
    }
    if (!hasIndex) {
      throw new TypeError('createPilotImage documents must not be sparse.');
    }
    if (!isPlainRecord(document)) {
      throw new TypeError('createPilotImage document entry must be a plain object.');
    }
    const text = ownProp(document, 'text');
    const source = ownProp(document, 'source');
    const label = ownProp(document, 'label');
    if (
      typeof text !== 'string' ||
      typeof source !== 'string' ||
      typeof label !== 'string'
    ) {
      throw new TypeError('createPilotImage document requires string text, source, and label.');
    }
    objects.push({
      kind: 'chunk',
      bytes: textEncoder.encode(text),
      meta: { source, label },
    });
  }
  return createKnowledgeImageV5({
    actor: 'kar-1-integration',
    sequence: 1,
    objects,
  });
}

function emptyFrontiers() {
  return { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
}

function resolveEvidence(image, evidenceIds) {
  const objects = new Map(image.objects.map((object) => [object.id, object]));
  return evidenceIds.map((id) => {
    const object = objects.get(id);
    if (!object) return { id };
    const source = typeof object.meta?.source === 'string' ? object.meta.source : object.kind;
    return {
      id,
      text: textDecoder.decode(object.bytes),
      source,
      metadata: { kind: object.kind, meta: object.meta },
    };
  });
}

export function runKar(imageBytes, sidecar, query, plan) {
  const safeSidecar = isPlainRecord(sidecar) ? sidecar : null;
  const sidecarStateRoot = safeSidecar ? ownProp(safeSidecar, 'stateRoot') : undefined;
  const sidecarKnowledgeRoot = safeSidecar ? ownProp(safeSidecar, 'knowledgeRoot') : undefined;
  const sidecarGraph = safeSidecar ? ownProp(safeSidecar, 'graph') : undefined;
  const graphKnowledgeRoot = isPlainRecord(sidecarGraph)
    ? ownProp(sidecarGraph, 'knowledgeRoot')
    : undefined;

  let image;
  let projection;
  try {
    image = mountKnowledgeImageV5(imageBytes);
    projection = projectKnowledgeImage(image);
  } catch (error) {
    const kar = evaluate({ version: 1, evidence: [] }, sidecarGraph ?? null, query, plan);
    return {
      status: 'IMAGE_REJECTED',
      reason: error instanceof Error ? error.message : String(error),
      kar,
      image: { stateRoot: '' },
      evidence: [],
      frontiers: emptyFrontiers(),
      anchor: anchorView(plan, kar),
    };
  }

  const stateBound = typeof sidecarStateRoot === 'string' && sidecarStateRoot === image.stateRoot;
  const rootBound =
    typeof sidecarKnowledgeRoot === 'string' &&
    sidecarKnowledgeRoot === projection.knowledgeRoot &&
    typeof graphKnowledgeRoot === 'string' &&
    graphKnowledgeRoot === projection.knowledgeRoot;
  const graph =
    stateBound && rootBound
      ? sidecarGraph
      : forceUnbound(
          sidecarGraph,
          image.stateRoot,
          typeof sidecarStateRoot === 'string' ? sidecarStateRoot : null
        );
  const kar = evaluate(projection.image, graph, query, plan);
  const status = stateBound && rootBound ? kar.status : kar.status === 'GRAPH_INVALID' || kar.status === 'PLAN_INVALID' ? kar.status : 'GRAPH_NOT_BOUND';
  const evidenceIds = status === kar.status ? kar.evidenceIds : [];
  return {
    status,
    kar: status === kar.status ? kar : { ...kar, status, evidenceIds, choices: [] },
    image: { stateRoot: image.stateRoot },
    evidence: resolveEvidence(image, evidenceIds),
    frontiers: status === kar.status ? kar.frontiers : emptyFrontiers(),
    anchor: anchorView(plan, kar),
  };
}

function forceUnbound(graph, stateRoot, claimed) {
  if (!isPlainRecord(graph)) return null;
  try {
    return {
      ...graph,
      knowledgeRoot: digest({ unboundStateRoot: claimed, imageStateRoot: stateRoot }),
    };
  } catch {
    return null;
  }
}

function anchorView(plan, kar) {
  const safePlan = isPlainRecord(plan) ? plan : null;
  const rawAnchor = safePlan ? ownProp(safePlan, 'anchor') : null;
  const anchor = isPlainRecord(rawAnchor) ? rawAnchor : null;
  const mode = anchor ? ownProp(anchor, 'mode') : null;
  return {
    mode: mode ?? null,
    witness: mode === 'supplied' ? ownProp(anchor, 'witness') ?? null : null,
    procedure: mode === 'recompute' ? ownProp(anchor, 'procedure') ?? null : null,
    anchorRoot: kar?.roots?.anchorRoot ?? null,
  };
}
