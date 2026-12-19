import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../../../packages/core/dist/index.js';
import { digest, evaluate } from '../dist/index.js';

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

function isNonNullObject(value) {
  return value !== null && typeof value === 'object';
}

function readOwn(obj, key) {
  if (!isNonNullObject(obj))
    return { ok: false, present: false, value: undefined };
  try {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: obj[key] };
  } catch {
    return { ok: false, present: false, value: undefined };
  }
}

function isReadableValue(value) {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return true;
  }
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function formatErrorMessage(error) {
  if (error instanceof Error) {
    try {
      return typeof error.message === 'string'
        ? error.message
        : 'Image rejected';
    } catch {
      return 'Image rejected';
    }
  }
  try {
    return String(error);
  } catch {
    return 'Image rejected';
  }
}

function cloneMeta(meta) {
  if (!isNonNullObject(meta)) return meta;
  try {
    return structuredClone(meta);
  } catch {
    const copy = Object.create(null);
    for (const key of Object.keys(meta)) {
      Object.defineProperty(copy, key, {
        __proto__: null,
        value: meta[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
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
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: textDecoder.decode(object.bytes),
  }));
  evidence.sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  );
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
      return { kind: object.kind, meta: cloneMeta(object.meta) };
    },
  };
}

export function createPilotImage(documents) {
  let isArr = false;
  try {
    isArr = Array.isArray(documents);
  } catch {
    throw new TypeError('documents must be a dense array');
  }
  if (!isArr) {
    throw new TypeError('documents must be a dense array');
  }

  let length;
  try {
    length = documents.length;
  } catch {
    throw new TypeError('documents must be a dense array');
  }

  const objects = [];
  for (let i = 0; i < length; i += 1) {
    let hasIndex = false;
    let doc;
    try {
      hasIndex = Object.prototype.hasOwnProperty.call(documents, i);
      if (hasIndex) doc = documents[i];
    } catch {
      throw new TypeError(`documents[${i}] is not readable`);
    }
    if (!hasIndex) {
      throw new TypeError(`documents[${i}] must not be a sparse hole`);
    }
    const textField = readOwn(doc, 'text');
    const sourceField = readOwn(doc, 'source');
    const labelField = readOwn(doc, 'label');
    if (
      !textField.ok ||
      !textField.present ||
      typeof textField.value !== 'string' ||
      !sourceField.ok ||
      !sourceField.present ||
      typeof sourceField.value !== 'string' ||
      !labelField.ok ||
      !labelField.present ||
      typeof labelField.value !== 'string'
    ) {
      throw new TypeError(
        `documents[${i}] must have own string text, source, and label fields`
      );
    }
    objects.push({
      kind: 'chunk',
      bytes: textEncoder.encode(textField.value),
      meta: { source: sourceField.value, label: labelField.value },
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
    const sourceField = readOwn(object.meta, 'source');
    const source =
      sourceField.ok &&
      sourceField.present &&
      typeof sourceField.value === 'string'
        ? sourceField.value
        : object.kind;
    return {
      id,
      text: textDecoder.decode(object.bytes),
      source,
      metadata: { kind: object.kind, meta: cloneMeta(object.meta) },
    };
  });
}

function extractSidecarFields(sidecar) {
  const stateRootField = readOwn(sidecar, 'stateRoot');
  const knowledgeRootField = readOwn(sidecar, 'knowledgeRoot');
  const graphField = readOwn(sidecar, 'graph');
  if (!stateRootField.ok || !knowledgeRootField.ok || !graphField.ok) {
    return {
      valid: false,
      stateRoot: null,
      knowledgeRoot: null,
      graph: null,
      graphKnowledgeRoot: null,
    };
  }
  const graph = graphField.present ? graphField.value : null;
  const graphRootField = readOwn(graph, 'knowledgeRoot');
  return {
    valid: true,
    stateRoot: stateRootField.present ? stateRootField.value : null,
    knowledgeRoot: knowledgeRootField.present ? knowledgeRootField.value : null,
    graph: isReadableValue(graph) ? graph : null,
    graphKnowledgeRoot:
      graphRootField.ok && graphRootField.present ? graphRootField.value : null,
  };
}

export function runKar(imageBytes, sidecar, query, plan) {
  const safePlan = isReadableValue(plan) ? plan : null;
  const sidecarFields = extractSidecarFields(sidecar);

  let image;
  try {
    image = mountKnowledgeImageV5(imageBytes);
  } catch (error) {
    const kar = evaluate(
      { version: 1, evidence: [] },
      sidecarFields.graph ?? null,
      query,
      safePlan
    );
    return {
      status: 'IMAGE_REJECTED',
      reason: formatErrorMessage(error),
      kar,
      image: { stateRoot: '' },
      evidence: [],
      frontiers: emptyFrontiers(),
      anchor: anchorView(safePlan, kar),
    };
  }

  const projection = projectKnowledgeImage(image);
  const stateBound =
    sidecarFields.valid && sidecarFields.stateRoot === image.stateRoot;
  const rootBound =
    sidecarFields.valid &&
    sidecarFields.knowledgeRoot === projection.knowledgeRoot &&
    sidecarFields.graphKnowledgeRoot === projection.knowledgeRoot;
  const graph =
    stateBound && rootBound
      ? sidecarFields.graph
      : forceUnbound(
          sidecarFields.graph,
          image.stateRoot,
          sidecarFields.stateRoot
        );
  const kar = evaluate(projection.image, graph, query, safePlan);
  const status =
    stateBound && rootBound
      ? kar.status
      : kar.status === 'GRAPH_INVALID' || kar.status === 'PLAN_INVALID'
        ? kar.status
        : 'GRAPH_NOT_BOUND';
  const evidenceIds = status === kar.status ? kar.evidenceIds : [];
  return {
    status,
    kar:
      status === kar.status
        ? kar
        : { ...kar, status, evidenceIds, choices: [] },
    image: { stateRoot: image.stateRoot },
    evidence: resolveEvidence(image, evidenceIds),
    frontiers: status === kar.status ? kar.frontiers : emptyFrontiers(),
    anchor: anchorView(safePlan, kar),
  };
}

function forceUnbound(graph, stateRoot, claimed) {
  if (!isNonNullObject(graph) || !isReadableValue(graph)) return null;
  try {
    const copy = {};
    for (const key of Object.keys(graph)) {
      Object.defineProperty(copy, key, {
        __proto__: null,
        value: graph[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    Object.defineProperty(copy, 'knowledgeRoot', {
      __proto__: null,
      value: digest({
        unboundStateRoot: claimed ?? null,
        imageStateRoot: stateRoot,
      }),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    return copy;
  } catch {
    return null;
  }
}

function anchorView(plan, kar) {
  const anchorField = readOwn(plan, 'anchor');
  const anchor =
    anchorField.ok && anchorField.present && isNonNullObject(anchorField.value)
      ? anchorField.value
      : null;
  const modeField = readOwn(anchor, 'mode');
  const mode = modeField.ok && modeField.present ? modeField.value : null;
  const witnessField =
    mode === 'supplied'
      ? readOwn(anchor, 'witness')
      : { ok: true, present: false, value: null };
  const procedureField =
    mode === 'recompute'
      ? readOwn(anchor, 'procedure')
      : { ok: true, present: false, value: null };
  return {
    mode: mode ?? null,
    witness:
      witnessField.ok && witnessField.present
        ? (witnessField.value ?? null)
        : null,
    procedure:
      procedureField.ok && procedureField.present
        ? (procedureField.value ?? null)
        : null,
    anchorRoot: kar?.roots?.anchorRoot ?? null,
  };
}
