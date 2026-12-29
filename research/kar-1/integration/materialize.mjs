import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalize } from '../dist/index.js';
import { createPilotImage, projectKnowledgeImage, runKar } from './adapter.mjs';
import { SCENARIOS, buildPlan } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixtureRoot = path.join(here, 'fixtures');

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_GET = Map.prototype.get;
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

function cmpCodepoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeFormatValue(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'boolean' || value === null || value === undefined) {
    return String(value);
  }
  return typeof value;
}

function safeOwnProp(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function safeDenseArray(value, message) {
  if (!safeIsArray(value)) {
    throw new TypeError(message);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(message);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(message);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex = false;
    let item;
    try {
      hasIndex = REFLECT_APPLY(HAS_OWN, value, [i]);
      item = hasIndex ? value[i] : undefined;
    } catch {
      throw new TypeError(message);
    }
    if (!hasIndex) {
      throw new TypeError(message);
    }
    out.push(item);
  }
  return out;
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

function assertSafeSegment(value, label) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value === '.' ||
    value === '..' ||
    !SAFE_SEGMENT.test(value)
  ) {
    throw new Error(`Invalid fixture ${label}: ${safeFormatValue(value)}`);
  }
  return value;
}

function requireLabeledId(byLabel, label, context) {
  if (typeof label !== 'string') {
    throw new Error(`Invalid label reference in ${context}.`);
  }
  let entry;
  try {
    entry = REFLECT_APPLY(MAP_GET, byLabel, [label]);
  } catch {
    throw new Error(`Invalid label reference in ${context}.`);
  }
  if (!entry || typeof entry.id !== 'string') {
    throw new Error(`Unknown evidence label "${label}" in ${context}.`);
  }
  return entry.id;
}

function snapshotPlainRecord(record, message) {
  if (!isPlainRecord(record)) {
    throw new TypeError(message);
  }
  let keys;
  try {
    keys = Object.keys(record);
  } catch {
    throw new TypeError(message);
  }
  const copy = {};
  for (const key of keys) {
    let value;
    try {
      value = record[key];
    } catch {
      throw new TypeError(message);
    }
    Object.defineProperty(copy, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

export function materializeScenario(spec) {
  if (!isPlainRecord(spec)) {
    throw new TypeError('materializeScenario requires a scenario object.');
  }
  const specId = assertSafeSegment(safeOwnProp(spec, 'id'), 'scenario id');
  const rawDocuments = safeOwnProp(spec, 'documents');
  const rawNodes = safeOwnProp(spec, 'nodes');
  const rawRelations = safeOwnProp(spec, 'relations');
  const rawBindings = safeOwnProp(spec, 'bindings');
  if (
    !safeIsArray(rawDocuments) ||
    !safeIsArray(rawNodes) ||
    !safeIsArray(rawRelations) ||
    !safeIsArray(rawBindings)
  ) {
    throw new TypeError('materializeScenario requires documents, nodes, relations, and bindings arrays.');
  }
  const arrErr =
    'materializeScenario requires documents, nodes, relations, and bindings arrays.';
  const rawDocList = safeDenseArray(rawDocuments, arrErr);
  const nodes = safeDenseArray(rawNodes, arrErr);
  const relations = safeDenseArray(rawRelations, arrErr);
  const bindings = safeDenseArray(rawBindings, arrErr);
  const seenLabels = new Set();
  const documents = [];
  for (const rawDoc of rawDocList) {
    if (!isPlainRecord(rawDoc)) {
      throw new Error('materializeScenario document requires a non-empty label.');
    }
    const label = safeOwnProp(rawDoc, 'label');
    if (typeof label !== 'string' || label.length === 0) {
      throw new Error('materializeScenario document requires a non-empty label.');
    }
    if (seenLabels.has(label)) {
      throw new Error(`Duplicate document label in scenario ${specId}: ${label}`);
    }
    seenLabels.add(label);
    documents.push({
      label,
      source: safeOwnProp(rawDoc, 'source'),
      text: safeOwnProp(rawDoc, 'text'),
    });
  }
  const image = createPilotImage(documents);
  const projection = projectKnowledgeImage(image);
  const byLabel = new Map(image.objects.map((object) => [object.meta.label, object]));
  for (const document of documents) {
    if (!byLabel.has(document.label)) throw new Error(`missing object for ${document.label}`);
  }
  const graph = {
    version: 1,
    knowledgeRoot: projection.knowledgeRoot,
    provenance: { producer: 'hand', note: `kar-sidecar:${specId}` },
    nodes: nodes.map((id) => ({ id })),
    relations: relations.map((relation) =>
      snapshotPlainRecord(relation, 'materializeScenario relation must be a plain object.')
    ),
    bindings: bindings.map((binding) => {
      const snapBinding = snapshotPlainRecord(
        binding,
        'materializeScenario binding must be a plain object.'
      );
      const reqs = safeDenseArray(
        safeOwnProp(snapBinding, 'requirements'),
        'materializeScenario binding requires a requirements array.'
      );
      const row = {
        id: safeOwnProp(snapBinding, 'id'),
        nodeId: safeOwnProp(snapBinding, 'nodeId'),
        evidenceId: requireLabeledId(
          byLabel,
          safeOwnProp(snapBinding, 'evidence'),
          `binding ${safeFormatValue(safeOwnProp(snapBinding, 'id'))}`
        ),
        requirements: reqs,
      };
      const authority = safeOwnProp(snapBinding, 'authority');
      if (authority !== undefined) row.authority = authority;
      if (safeOwnProp(snapBinding, 'unauthorized') === true) row.unauthorized = true;
      const validFrom = safeOwnProp(snapBinding, 'validFrom');
      if (validFrom !== undefined) row.validFrom = validFrom;
      const validUntil = safeOwnProp(snapBinding, 'validUntil');
      if (validUntil !== undefined) row.validUntil = validUntil;
      const provenance = safeOwnProp(snapBinding, 'provenance');
      if (provenance !== undefined) row.provenance = provenance;
      return row;
    }),
  };
  const sidecar = {
    version: 1,
    kind: 'kar-committed-evidence-graph',
    semantics: 'kar-1-research-1',
    stateRoot: image.stateRoot,
    objectRoot: projection.objectRoot,
    commitDigest: projection.commitDigest,
    knowledgeRoot: projection.knowledgeRoot,
    graph,
  };
  return { spec, image, projection, byLabel, graph, sidecar };
}

export function selectedIds(built, selection) {
  if (!isPlainRecord(selection)) {
    throw new TypeError('selectedIds requires selection.labels array.');
  }
  const labels = safeDenseArray(
    safeOwnProp(selection, 'labels'),
    'selectedIds requires selection.labels array.'
  );
  const byLabel = isPlainRecord(built) ? safeOwnProp(built, 'byLabel') : undefined;
  const sorted = labels
    .map((label) => requireLabeledId(byLabel, label, 'selectedIds'))
    .sort(cmpCodepoint);
  if (safeOwnProp(selection, 'kind') === 'lex-min') {
    return sorted.length > 0 ? [sorted[0]] : [];
  }
  return sorted;
}

export function frontierIds(built, frontiers) {
  if (!isPlainRecord(frontiers)) {
    throw new TypeError('frontierIds requires a frontiers object.');
  }
  const byLabel = isPlainRecord(built) ? safeOwnProp(built, 'byLabel') : undefined;
  const mapList = (frontier) => {
    const list = safeDenseArray(
      safeOwnProp(frontiers, frontier),
      `frontierIds requires an array for ${frontier}.`
    );
    return list
      .map((label) => requireLabeledId(byLabel, label, `frontierIds.${frontier}`))
      .sort(cmpCodepoint);
  };
  return {
    F_S: mapList('F_S'),
    F_O: mapList('F_O'),
    F_Q: mapList('F_Q'),
    F_T: mapList('F_T'),
    F_A: mapList('F_A'),
  };
}

export function runScenarioCase(built, caseSpec) {
  const plan = buildPlan(built.spec, caseSpec.patch);
  const envelope = runKar(built.image.bytes, built.sidecar, built.spec.query, plan);
  return { plan, envelope };
}

export function normalizedCase(built, caseSpec, plan, envelope) {
  return {
    name: caseSpec.name,
    scenario: built.spec.id,
    image: built.projection.image,
    graph: built.graph,
    query: built.spec.query,
    plan,
    stateRoot: built.image.stateRoot,
    status: envelope.kar.status,
    evidenceIds: envelope.kar.evidenceIds,
    choices: envelope.kar.choices,
    frontiers: envelope.kar.frontiers,
    witnesses: envelope.kar.witnesses,
    decision: envelope.kar.decision,
    roots: envelope.kar.roots,
  };
}

export function writeFixtures(scenarios = SCENARIOS) {
  const safeScenarios = safeDenseArray(
    scenarios,
    'writeFixtures requires an array of scenarios.'
  );
  const prepared = [];
  for (const rawSpec of safeScenarios) {
    const spec = snapshotPlainRecord(
      rawSpec,
      'materializeScenario requires a scenario object.'
    );
    const built = materializeScenario(spec);
    const safeId = assertSafeSegment(safeOwnProp(spec, 'id'), 'scenario id');
    const cases = safeDenseArray(
      safeOwnProp(spec, 'cases'),
      'writeFixtures requires scenario.cases array.'
    );
    const validatedCases = [];
    for (const rawCase of cases) {
      const caseSpec = snapshotPlainRecord(
        rawCase,
        'Invalid fixture case specification.'
      );
      const safeCase = assertSafeSegment(safeOwnProp(caseSpec, 'name'), 'case name');
      validatedCases.push({ caseSpec, safeCase });
    }
    prepared.push({ spec, built, safeId, validatedCases });
  }
  fs.mkdirSync(fixtureRoot, { recursive: true });
  const normalizedDir = path.join(fixtureRoot, 'normalized');
  fs.mkdirSync(normalizedDir, { recursive: true });
  const written = [];
  for (const { spec, built, safeId, validatedCases } of prepared) {
    const dir = path.join(fixtureRoot, safeId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'knowledge.knolo'), built.image.bytes);
    fs.writeFileSync(path.join(dir, 'knowledge.kar.json'), `${JSON.stringify(built.sidecar, null, 2)}\n`);
    fs.writeFileSync(path.join(dir, 'query.txt'), `${spec.query}\n`);
    for (const { caseSpec, safeCase } of validatedCases) {
      const { plan, envelope } = runScenarioCase(built, caseSpec);
      const record = normalizedCase(built, caseSpec, plan, envelope);
      fs.writeFileSync(path.join(normalizedDir, `${safeCase}.json`), `${JSON.stringify(record, null, 2)}\n`);
      fs.writeFileSync(path.join(dir, `${safeCase}.plan.json`), `${JSON.stringify(plan, null, 2)}\n`);
      written.push({ built, caseSpec, plan, envelope, record, canonical: canonicalize(envelope.kar) });
    }
  }
  return written;
}
