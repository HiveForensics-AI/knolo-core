import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import {
  cegNodeId,
  serializeCegBuild,
} from '../../packages/core/dist/experimental/kar/authoring/index.js';
import {
  createKarSession,
  evaluateKar,
  verifyKar,
} from '../../packages/core/dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const MAX_DOCUMENTS = 10_000;

function isRecordObject(value) {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    Reflect.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function readOwn(obj, key) {
  if (!isRecordObject(obj)) return undefined;
  try {
    if (!Object.hasOwn(obj, key)) return undefined;
    return obj[key];
  } catch {
    return undefined;
  }
}

function isUint8ArraySafe(value) {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
    if (Object.prototype.toString.call(value) !== '[object Uint8Array]') {
      return false;
    }
    const buf = value.buffer;
    if (Object.prototype.toString.call(buf) === '[object SharedArrayBuffer]') {
      return false;
    }
    const { byteOffset, byteLength } = value;
    return (
      typeof byteOffset === 'number' &&
      Number.isSafeInteger(byteOffset) &&
      byteOffset >= 0 &&
      typeof byteLength === 'number' &&
      Number.isSafeInteger(byteLength) &&
      byteLength >= 0
    );
  } catch {
    return false;
  }
}

function readArrayBounded(value, label, maxLen = MAX_DOCUMENTS) {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} must be a readable array`);
  }
  if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0) {
    throw new RangeError(`${label} has invalid length`);
  }
  if (len > maxLen) {
    throw new RangeError(`${label} exceeds maximum of ${maxLen} entries`);
  }
  const copy = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (!Object.hasOwn(value, i)) {
        throw new TypeError(`${label}[${i}] must be a defined element`);
      }
      copy.push(value[i]);
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`${label}[${i}] is unreadable`);
    }
  }
  let postLen;
  try {
    postLen = value.length;
  } catch {
    throw new TypeError(`${label} became unreadable during copy`);
  }
  if (postLen !== len) {
    throw new RangeError(`${label} length changed during iteration`);
  }
  return copy;
}

export function chunkImage(actor, documents, extra = []) {
  if (typeof actor !== 'string' || actor.trim().length === 0) {
    throw new TypeError('actor must be a non-empty string');
  }
  const docs = readArrayBounded(documents, 'documents');
  const normalizedDocs = docs.map((document, index) => {
    if (!isRecordObject(document)) {
      throw new TypeError(
        `documents[${index}] must be a non-null plain record object`
      );
    }
    const text = readOwn(document, 'text');
    if (typeof text !== 'string') {
      throw new TypeError(`documents[${index}].text must be an own string`);
    }
    const source = readOwn(document, 'source');
    if (typeof source !== 'string' || source.length === 0) {
      throw new TypeError(
        `documents[${index}].source must be a non-empty own string`
      );
    }
    return {
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { source },
    };
  });
  const extras = readArrayBounded(extra, 'extra');
  for (let i = 0; i < extras.length; i += 1) {
    if (!isRecordObject(extras[i])) {
      throw new TypeError(`extra[${i}] must be a non-null plain record object`);
    }
  }
  return createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [...normalizedDocs, ...extras],
  });
}

export function cancelPlan() {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'cancel' }],
    },
    frontierMap: { permits: 'F_S', prohibits: 'F_O' },
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: ['cancel-barred'],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 100,
    },
    lexical: null,
  };
}

export function writeKarOutputs(directory, image, compiled) {
  if (
    typeof directory !== 'string' ||
    directory.trim().length === 0 ||
    directory.includes('\0')
  ) {
    throw new TypeError(
      'directory must be a non-empty string without NUL bytes'
    );
  }
  if (!isRecordObject(image)) {
    throw new TypeError('image must be a non-null plain record object');
  }
  const imageBytes = readOwn(image, 'bytes');
  if (!isUint8ArraySafe(imageBytes)) {
    throw new TypeError('image.bytes must be an own non-shared Uint8Array');
  }
  if (!isRecordObject(compiled)) {
    throw new TypeError('compiled must be a non-null plain record object');
  }
  const compiledBytes = readOwn(compiled, 'bytes');
  if (typeof compiledBytes !== 'string' && !isUint8ArraySafe(compiledBytes)) {
    throw new TypeError(
      'compiled.bytes must be an own string or non-shared Uint8Array'
    );
  }
  const buildInfo = readOwn(compiled, 'buildInfo');
  if (!isRecordObject(buildInfo)) {
    throw new TypeError(
      'compiled.buildInfo must be a non-null own record object'
    );
  }
  const serializedBuildInfo = serializeCegBuild(buildInfo);
  const serializedPlan = `${JSON.stringify(cancelPlan(), null, 2)}\n`;

  writeFileSync(path.join(directory, 'knowledge.knolo'), imageBytes);
  writeFileSync(path.join(directory, 'knowledge.kar.json'), compiledBytes);
  writeFileSync(
    path.join(directory, 'knowledge.kar.build.json'),
    serializedBuildInfo
  );
  writeFileSync(path.join(directory, 'plan.json'), serializedPlan);
}

export function evaluateCompiled(image, compiled) {
  if (!isRecordObject(image)) {
    throw new TypeError('image must be a non-null plain record object');
  }
  const imageBytes = readOwn(image, 'bytes');
  if (!isUint8ArraySafe(imageBytes)) {
    throw new TypeError('image.bytes must be an own non-shared Uint8Array');
  }
  if (!isRecordObject(compiled)) {
    throw new TypeError('compiled must be a non-null plain record object');
  }
  const sidecar = readOwn(compiled, 'sidecar');
  if (!isRecordObject(sidecar)) {
    throw new TypeError(
      'compiled.sidecar must be a non-null own record object'
    );
  }
  const session = createKarSession({
    image: imageBytes,
    graph: sidecar,
  });
  const result = evaluateKar(session, {
    proposition: 'Can this enterprise customer cancel?',
    plan: cancelPlan(),
  });
  const verdict = verifyKar({
    image: imageBytes,
    graph: sidecar,
    proposition: 'Can this enterprise customer cancel?',
    plan: cancelPlan(),
    result,
  });
  return { result, verdict };
}
