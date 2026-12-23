import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import { digest, evaluate } from '../dist/index.js';

const textDecoder = new TextDecoder('utf-8', { fatal: true });
const textEncoder = new TextEncoder();
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const WEAKREF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = () => {};

function hasExoticBuiltinBrand(value) {
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // Not a Promise.
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBuiltinBrand(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

/**
 * V5 `stateRoot` is the mounted image identity.
 * Frozen KAR `KnowledgeRoot` is the research digest of `{ version: 1, evidence }`.
 * The spec forbids treating that research digest as a V5 state root, so the
 * sidecar stores both and KAR's `G.knowledgeRoot` is the projection root.
 * A state-root mismatch is `GRAPH_NOT_BOUND` at this boundary.
 */

export function projectKnowledgeImage(image) {
  if (!image || typeof image !== 'object' || !Array.isArray(image.objects)) {
    throw new TypeError('KAR projection requires a mounted V5 image.');
  }
  const evidence = image.objects.map((object) => ({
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
  if (!Array.isArray(documents)) {
    throw new TypeError('createPilotImage requires an array of documents.');
  }
  const objects = [];
  for (let i = 0; i < documents.length; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, documents, [i])) {
      throw new TypeError('createPilotImage documents must not be sparse.');
    }
    const document = documents[i];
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
  return {
    ...graph,
    knowledgeRoot: digest({ unboundStateRoot: claimed, imageStateRoot: stateRoot }),
  };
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
