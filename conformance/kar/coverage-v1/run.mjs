/**
 * Public KAR coverage vectors.
 *
 * These cases are small, hand-authored, and redistributable. They exercise
 * createKarCoverage on V5 Knowledge Images. They do not change kar-1-research-1
 * and they do not edit conformance/kar/v1.
 *
 *   node conformance/kar/coverage-v1/run.mjs
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { types as UTIL_TYPES } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  createKarCoverage,
  createKarSession,
  evaluateKar,
  karCoverageStatement,
  karStatusCode,
  renderKarCoverage,
  verifyKarCoverage,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  coverageCasesFromDomainPack,
  domainPackRoot,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import * as authoring from '@knolo/core/experimental/kar/authoring';
import { canonicalize } from '../../../packages/core/dist/experimental/kar/canonicalize.js';
import { loadDomainDirectory } from '../../../packages/cli/bin/kar-produce.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const encoder = new TextEncoder();
const CONTRACTS_V4_ROOT =
  'sha256-1ffea8ded1877f28ce61c9e98bb79644f8bbe237c22baae6984983d92ede39a5';
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DUMMY_TOKEN = {};
const MAX_JSON_DEPTH = 64;
const MAX_ARRAY_LEN = 10_000;
const MAX_OBJECT_KEYS = 10_000;

function getterOf(ctor, prop) {
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

function symbolGettersOf(ctor) {
  if (typeof ctor !== 'function' || !ctor.prototype) return [];
  return OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)
    .map((sym) => Object.getOwnPropertyDescriptor(ctor.prototype, sym)?.get)
    .filter((fn) => typeof fn === 'function');
}

const ZERO_ARG_BRAND_PROBES = [
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined,
  getterOf(typeof URL === 'function' ? URL : undefined, 'href'),
  getterOf(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    'aborted'
  ),
  getterOf(
    typeof AbortController === 'function' ? AbortController : undefined,
    'signal'
  ),
  getterOf(typeof Blob === 'function' ? Blob : undefined, 'size'),
  getterOf(typeof Request === 'function' ? Request : undefined, 'url'),
  getterOf(typeof Response === 'function' ? Response : undefined, 'status'),
  getterOf(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof DOMException === 'function' ? DOMException : undefined,
    'name'
  ),
  getterOf(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    'readable'
  ),
  getterOf(typeof Event === 'function' ? Event : undefined, 'type'),
  getterOf(
    typeof MessageChannel === 'function' ? MessageChannel : undefined,
    'port1'
  ),
  getterOf(
    typeof BroadcastChannel === 'function' ? BroadcastChannel : undefined,
    'name'
  ),
  ...symbolGettersOf(typeof Headers === 'function' ? Headers : undefined),
  OBJ_GET_PROTO([][Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''[Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''.matchAll(/a/g))?.next,
  typeof Intl?.Collator === 'function'
    ? Intl.Collator.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DateTimeFormat === 'function'
    ? Intl.DateTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DisplayNames === 'function'
    ? Intl.DisplayNames.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DurationFormat === 'function'
    ? Intl.DurationFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.ListFormat === 'function'
    ? Intl.ListFormat.prototype.resolvedOptions
    : undefined,
  getterOf(
    typeof Intl?.Locale === 'function' ? Intl.Locale : undefined,
    'baseName'
  ),
  typeof Intl?.NumberFormat === 'function'
    ? Intl.NumberFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.PluralRules === 'function'
    ? Intl.PluralRules.prototype.resolvedOptions
    : undefined,
  typeof Intl?.RelativeTimeFormat === 'function'
    ? Intl.RelativeTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.Segmenter === 'function'
    ? Intl.Segmenter.prototype.resolvedOptions
    : undefined,
].filter((fn) => typeof fn === 'function');

const FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_SP_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const HEADERS_HAS =
  typeof Headers === 'function' ? Headers.prototype.has : undefined;
const FORMDATA_HAS =
  typeof FormData === 'function' ? FormData.prototype.has : undefined;

function hasExoticBrand(value) {
  try {
    if (
      UTIL_TYPES.isNativeError(value) ||
      UTIL_TYPES.isDate(value) ||
      UTIL_TYPES.isRegExp(value) ||
      UTIL_TYPES.isMap(value) ||
      UTIL_TYPES.isSet(value) ||
      UTIL_TYPES.isWeakMap(value) ||
      UTIL_TYPES.isWeakSet(value) ||
      UTIL_TYPES.isPromise(value) ||
      UTIL_TYPES.isAnyArrayBuffer(value) ||
      UTIL_TYPES.isArrayBufferView(value) ||
      UTIL_TYPES.isBoxedPrimitive(value) ||
      UTIL_TYPES.isArgumentsObject(value) ||
      UTIL_TYPES.isGeneratorObject(value) ||
      UTIL_TYPES.isAsyncFunction(value) ||
      UTIL_TYPES.isMapIterator(value) ||
      UTIL_TYPES.isSetIterator(value) ||
      UTIL_TYPES.isModuleNamespaceObject(value) ||
      UTIL_TYPES.isExternal(value) ||
      (typeof UTIL_TYPES.isCryptoKey === 'function' &&
        UTIL_TYPES.isCryptoKey(value)) ||
      (typeof UTIL_TYPES.isKeyObject === 'function' &&
        UTIL_TYPES.isKeyObject(value))
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (let i = 0; i < ZERO_ARG_BRAND_PROBES.length; i += 1) {
    try {
      REFLECT_APPLY(ZERO_ARG_BRAND_PROBES[i], value, []);
      return true;
    } catch {}
  }
  if (FINAL_REG_UNREG !== undefined) {
    try {
      REFLECT_APPLY(FINAL_REG_UNREG, value, [DUMMY_TOKEN]);
      return true;
    } catch {}
  }
  if (URL_SP_HAS !== undefined) {
    try {
      REFLECT_APPLY(URL_SP_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (HEADERS_HAS !== undefined) {
    try {
      REFLECT_APPLY(HEADERS_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (FORMDATA_HAS !== undefined) {
    try {
      REFLECT_APPLY(FORMDATA_HAS, value, ['a']);
      return true;
    } catch {}
  }
  try {
    if (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function safeHasOwn(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    throw new TypeError('failed to inspect object property');
  }
}

function readOwnProp(obj, key) {
  if (!safeHasOwn(obj, key)) return undefined;
  try {
    return obj[key];
  } catch {
    throw new TypeError(`failed to read property ${String(key)}`);
  }
}

function snapshotDenseArray(value, label, maxLen = MAX_ARRAY_LEN) {
  let isArr = false;
  let len;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) len = value.length;
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen
  ) {
    throw new Error(`${label} length is invalid or exceeds bound`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!safeHasOwn(value, i)) {
      throw new Error(`${label} must not be sparse at index ${i}`);
    }
    try {
      out.push(value[i]);
    } catch {
      throw new TypeError(`${label}[${i}] threw during read`);
    }
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length read failed`);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(`${label} length mutated during read`);
  }
  return out;
}

function snapshotJsonTree(value, seen = new Set(), depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('expected JSON exceeds maximum nesting depth');
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new TypeError('expected JSON numbers must be finite and not -0');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new TypeError('expected JSON contains unsupported value type');
  }
  if (seen.has(value)) {
    throw new Error('circular reference in expected JSON');
  }
  seen.add(value);
  try {
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new TypeError('expected JSON contains invalid object');
    }
    if (isArr) {
      const items = snapshotDenseArray(value, 'expected JSON array');
      const snappedArr = [];
      for (let i = 0; i < items.length; i += 1) {
        snappedArr.push(snapshotJsonTree(items[i], seen, depth + 1));
      }
      return snappedArr;
    }
    if (!isPlainRecord(value)) {
      throw new TypeError('expected JSON objects must be plain records');
    }
    if (safeHasOwn(value, '__proto__')) {
      throw new Error('expected JSON must not contain own __proto__ key');
    }
    let keys;
    try {
      keys = OBJ_KEYS(value);
    } catch {
      throw new TypeError('failed to enumerate expected JSON object keys');
    }
    if (keys.length > MAX_OBJECT_KEYS) {
      throw new Error('expected JSON object exceeds key bound');
    }
    const snappedObj = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const child = snapshotJsonTree(readOwnProp(value, key), seen, depth + 1);
      OBJ_DEFINE_PROPERTY(snappedObj, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return snappedObj;
  } finally {
    seen.delete(value);
  }
}

function cmpCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function readAcceptOption(options, defaultValue) {
  if (options === undefined) return defaultValue;
  if (!isPlainRecord(options)) {
    throw new TypeError('conformance options must be a plain object');
  }
  if (!safeHasOwn(options, 'accept')) return defaultValue;
  const accept = readOwnProp(options, 'accept');
  if (accept === undefined) return defaultValue;
  if (typeof accept !== 'boolean') {
    throw new TypeError('conformance option accept must be a boolean');
  }
  return accept;
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(selfPath);
  } catch {
    return path.resolve(process.argv[1]) === selfPath;
  }
}

const REQUIRED_COVERAGE_VECTOR_IDS = Object.freeze([
  'balanced-met',
  'support-only-met',
  'operations-gap',
  'anchor-rejected',
  'search-bound',
  'reorder',
  'coverage-root-tamper',
  'kar-root-tamper',
  'rendering-tamper',
  'graph-tamper',
  'too-many-cases',
  'contracts-v4-templates',
]);

export function validateCoverageExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('coverage expected.json must be a plain object');
  }
  const snapped = snapshotJsonTree(expected);
  const format = snapped.format;
  if (format !== 'kar-coverage-conformance-v1') {
    throw new Error(
      `unexpected coverage conformance format: ${typeof format === 'string' ? format : typeof format}`
    );
  }
  const entries = snapped.vectors;
  if (!ARRAY_IS_ARRAY(entries) || entries.length === 0) {
    throw new Error(
      'coverage expected.json must contain a non-empty vectors array'
    );
  }
  const seenIds = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const id = isPlainRecord(entry) ? entry.id : undefined;
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error(
        `expected.vectors[${i}] must be a plain object with a non-empty string id`
      );
    }
    if (seenIds.has(id)) {
      throw new Error(`duplicate coverage vector id: ${id}`);
    }
    seenIds.add(id);
  }
  for (const requiredId of REQUIRED_COVERAGE_VECTOR_IDS) {
    if (!seenIds.has(requiredId)) {
      throw new Error(`missing required coverage vector id: ${requiredId}`);
    }
  }
  return snapped;
}

export function assertCoverageVectors(vectors) {
  let rawEntries;
  try {
    rawEntries = snapshotDenseArray(vectors, 'coverage vectors');
  } catch {
    throw new Error(
      `expected ${REQUIRED_COVERAGE_VECTOR_IDS.length} coverage vectors`
    );
  }
  if (rawEntries.length !== REQUIRED_COVERAGE_VECTOR_IDS.length) {
    throw new Error(
      `expected ${REQUIRED_COVERAGE_VECTOR_IDS.length} coverage vectors`
    );
  }
  const byId = new Map();
  for (let i = 0; i < rawEntries.length; i += 1) {
    const rawV = rawEntries[i];
    if (!isPlainRecord(rawV)) throw new Error('invalid coverage vector entry');
    const v = snapshotJsonTree(rawV);
    if (typeof v.id !== 'string')
      throw new Error('invalid coverage vector entry');
    if (byId.has(v.id))
      throw new Error(`duplicate coverage vector id: ${v.id}`);
    byId.set(v.id, v);
  }
  for (const id of REQUIRED_COVERAGE_VECTOR_IDS) {
    if (!byId.has(id))
      throw new Error(`missing required coverage vector: ${id}`);
  }
  for (const tamperId of [
    'coverage-root-tamper',
    'kar-root-tamper',
    'rendering-tamper',
    'graph-tamper',
  ]) {
    const entry = byId.get(tamperId);
    if (
      entry.verifyOk !== false ||
      typeof entry.verifyCode !== 'string' ||
      entry.verifyCode.length === 0
    ) {
      throw new Error(`${tamperId} did not fail closed with an error code`);
    }
  }
  const tooMany = byId.get('too-many-cases');
  if (
    typeof tooMany.code !== 'string' ||
    tooMany.code.length === 0 ||
    typeof tooMany.verifyCode !== 'string' ||
    tooMany.verifyCode.length === 0
  ) {
    throw new Error('too-many-cases did not fail closed with error codes');
  }
  if (byId.get('reorder').same !== true) {
    throw new Error('reorder vector did not preserve CoverageRoot');
  }
}
const bounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 256,
};

function plan(anchor, frontierMap, requirements, floors, patch = {}) {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: anchor, queryTerm: 'evidence' }],
    },
    frontierMap,
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: [],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
      ...requirements,
    },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0', ...floors },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...bounds },
    lexical: null,
    ...patch,
  };
}

function build(actor, documents, sourceText) {
  const image = createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: documents.map((document) => ({
      kind: 'chunk',
      bytes: encoder.encode(document.text),
      meta: { source: document.source },
    })),
  });
  const parsed = parseCegSource(sourceText);
  if (!parsed.ok)
    throw new Error(`${actor} source ${JSON.stringify(parsed.diagnostics)}`);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok)
    throw new Error(`${actor} compile ${JSON.stringify(compiled.diagnostics)}`);
  return { image: image.bytes, graph: compiled.sidecar };
}

function assertCertificates(builtGraph, report, cases) {
  if (report.image.stateRoot === report.image.knowledgeRoot)
    throw new Error('stateRoot matched knowledgeRoot');
  const session = createKarSession({
    image: builtGraph.image,
    graph: builtGraph.graph,
  });
  for (const row of report.cases) {
    if (row.certificate.roots.semanticRoot !== report.semanticRoot)
      throw new Error(`${row.id} semantic root drifted`);
    const input = cases.find((item) => item.id === row.id);
    const evaluation = evaluateKar(session, {
      proposition: input.proposition,
      plan: input.plan,
    });
    if (
      canonicalize(row.certificate) !== canonicalize(evaluation.certificate)
    ) {
      throw new Error(`${row.id} certificate bytes changed`);
    }
    if (row.statement !== karCoverageStatement(row.status))
      throw new Error(`${row.id} statement changed`);
  }
}

function flipDigest(value) {
  const last = value.at(-1) === '0' ? '1' : '0';
  return `${value.slice(0, -1)}${last}`;
}

function lockCase(row) {
  return {
    id: row.id,
    status: row.status,
    code: karStatusCode(row.status),
    disposition: row.disposition,
    statement: row.statement,
    planRoot: row.planRoot,
    karRoot: row.karRoot,
    selectedCount: row.certificate.evidenceIds.length,
    slots: row.slots.map((slot) => ({
      frontier: slot.frontier,
      slot: slot.slot,
      unadmittedTokens: slot.unadmittedTokens,
    })),
  };
}

export function runKarCoverageConformance(options) {
  const accept = readAcceptOption(
    options,
    process.env.KAR_COVERAGE_ACCEPT === '1'
  );
  const procedureSource = `format: ceg-source-1
concepts:
  procedure:
    label: Procedure
  valve:
    label: Valve
evidence:
  step:
    source: step.txt
  bar:
    source: bar.txt
relations:
  - from: procedure
    type: requires
    to: valve
  - from: procedure
    type: prohibits
    to: valve
bindings:
  - concept: valve
    evidence: step
    requirements:
      - close-valve
  - concept: valve
    evidence: bar
    requirements:
      - valve-barred
requirements:
  - close-valve
  - valve-barred
`;

  const procedure = build(
    'kar-coverage-procedure',
    [
      {
        source: 'step.txt',
        text: 'The operator must close the valve. This sentence is evidence for the plan.',
      },
      {
        source: 'bar.txt',
        text: 'The operator may not leave the valve open. This sentence is evidence for the plan.',
      },
    ],
    procedureSource
  );
  const procedureNode = procedure.graph.graph.relations[0].from;
  const metPlan = plan(
    procedureNode,
    { requires: 'F_S', prohibits: 'F_O' },
    {
      F_S: ['close-valve'],
      F_O: ['valve-barred'],
    },
    { F_S: '1', F_O: '1' }
  );
  const supportPlan = plan(
    procedureNode,
    { requires: 'F_S', prohibits: 'F_O' },
    { F_S: ['close-valve'] },
    { F_S: '1' }
  );
  const gapPlan = plan(
    procedureNode,
    { requires: 'F_S', prohibits: 'F_O' },
    { F_S: ['missing-permit'] },
    { F_S: '1' }
  );
  const rejectedPlan = plan(
    'missing-node',
    { requires: 'F_S' },
    { F_S: ['close-valve'] },
    { F_S: '1' }
  );
  const boundedPlan = plan(
    procedureNode,
    { requires: 'F_S', prohibits: 'F_O' },
    {
      F_S: ['close-valve'],
      F_O: ['valve-barred'],
    },
    { F_S: '1', F_O: '1' },
    {
      bounds: { ...bounds, maxCoverVisits: 0 },
    }
  );

  const metCases = [
    {
      id: 'balanced',
      proposition: 'What evidence shows the valve is closed?',
      plan: metPlan,
    },
  ];
  const metReport = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: metCases,
  });
  assertCertificates(procedure, metReport, metCases);
  if (metReport.cases[0].disposition !== 'met')
    throw new Error(`balanced disposition ${metReport.cases[0].disposition}`);
  const metSlots = Object.fromEntries(
    metReport.cases[0].slots.map((slot) => [slot.frontier, slot.slot])
  );
  if (metSlots.F_S !== 'met' || metSlots.F_O !== 'met')
    throw new Error(`balanced slots ${metSlots.F_S} ${metSlots.F_O}`);

  const supportCases = [
    {
      id: 'support-only',
      proposition: 'What evidence shows the valve is closed?',
      plan: supportPlan,
    },
  ];
  const supportReport = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: supportCases,
  });
  assertCertificates(procedure, supportReport, supportCases);
  const opposition = supportReport.cases[0].slots.find(
    (slot) => slot.frontier === 'F_O'
  );
  if (opposition.slot !== 'not-required')
    throw new Error(`F_O slot ${opposition.slot}`);
  if (supportReport.cases[0].planRoot === metReport.cases[0].planRoot)
    throw new Error('support-only plan matched the balanced plan');
  if (supportReport.semanticRoot !== metReport.semanticRoot)
    throw new Error('shared semantic root drifted');

  const gapCases = [
    {
      id: 'operations',
      proposition: 'What evidence shows the missing permit?',
      plan: gapPlan,
    },
  ];
  const gapReport = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: gapCases,
  });
  assertCertificates(procedure, gapReport, gapCases);
  if (gapReport.cases[0].disposition !== 'gap')
    throw new Error(`operations disposition ${gapReport.cases[0].disposition}`);
  if (gapReport.cases[0].statement !== 'Evidence requirements not satisfied')
    throw new Error('gap statement changed');
  const gapSlot = gapReport.cases[0].slots.find(
    (slot) => slot.frontier === 'F_S'
  );
  if (
    gapSlot.slot !== 'unadmitted' ||
    gapSlot.unadmittedTokens.join(',') !== 'missing-permit'
  ) {
    throw new Error(
      `operations slot ${gapSlot.slot} ${gapSlot.unadmittedTokens.join(',')}`
    );
  }
  if (gapReport.cases[0].coverage.F_S.covered !== 0)
    throw new Error('unsatisfied coverage was rewritten');

  const rejectedCases = [
    {
      id: 'anchor',
      proposition: 'What evidence shows the valve is closed?',
      plan: rejectedPlan,
    },
  ];
  const rejectedReport = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: rejectedCases,
  });
  assertCertificates(procedure, rejectedReport, rejectedCases);
  if (rejectedReport.cases[0].status !== 'ANCHOR_REJECTED')
    throw new Error(rejectedReport.cases[0].status);
  if (
    !rejectedReport.cases[0].slots.every(
      (slot) => slot.slot === 'not-evaluated'
    )
  )
    throw new Error('anchor slots were evaluated');

  const boundedCases = [
    {
      id: 'search-bound',
      proposition: 'What evidence shows the valve is closed?',
      plan: boundedPlan,
    },
  ];
  const boundedReport = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: boundedCases,
  });
  assertCertificates(procedure, boundedReport, boundedCases);
  if (boundedReport.cases[0].status !== 'SEARCH_BOUND_EXCEEDED')
    throw new Error(boundedReport.cases[0].status);
  if (boundedReport.cases[0].certificate.evidenceIds.length !== 0)
    throw new Error('search bound selected evidence');
  const boundedSupport = boundedReport.cases[0].slots.find(
    (slot) => slot.frontier === 'F_S'
  );
  const boundedOpposition = boundedReport.cases[0].slots.find(
    (slot) => slot.frontier === 'F_O'
  );
  if (
    boundedSupport.slot !== 'admitted-but-uncovered' ||
    boundedOpposition.slot !== 'admitted-but-uncovered'
  ) {
    throw new Error(
      `search bound slots ${boundedSupport.slot} ${boundedOpposition.slot}`
    );
  }

  const pair = [
    { id: 'zeta', proposition: 'Second question?', plan: gapPlan },
    { id: 'alpha', proposition: 'First question?', plan: metPlan },
  ];
  const forward = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: pair,
  });
  const backward = createKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: [...pair].reverse(),
  });
  if (forward.manifest.coverageRoot !== backward.manifest.coverageRoot)
    throw new Error('case order changed CoverageRoot');

  const rootVerdict = verifyKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: metCases,
    manifest: {
      ...metReport.manifest,
      coverageRoot: flipDigest(metReport.manifest.coverageRoot),
    },
    report: metReport,
  });
  const flipped = JSON.parse(JSON.stringify(metReport));
  flipped.cases[0].certificate.roots.karRoot = flipDigest(
    flipped.cases[0].certificate.roots.karRoot
  );
  const karVerdict = verifyKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: metCases,
    manifest: metReport.manifest,
    report: flipped,
  });
  const rendering = renderKarCoverage(metReport);
  if (rendering.includes('Claim proven') || rendering.includes('Claim false'))
    throw new Error('rendering used a proof sentence');
  const renderingVerdict = verifyKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: metCases,
    manifest: metReport.manifest,
    report: metReport,
    rendering: rendering.replace(
      'Evidence requirements satisfied',
      'Claim proven'
    ),
  });

  const tamperedGraph = JSON.parse(JSON.stringify(procedure.graph));
  tamperedGraph.graph.nodes[0].id = 'tampered-node';
  const graphVerdict = verifyKarCoverage({
    image: procedure.image,
    graph: tamperedGraph,
    cases: metCases,
    manifest: metReport.manifest,
    report: metReport,
  });

  let tooManyCode = '';
  const many = Array.from({ length: 33 }, (_, index) => ({
    id: `c${String(index).padStart(2, '0')}`,
    proposition: 'too many',
    plan: metPlan,
  }));
  try {
    createKarCoverage({
      image: procedure.image,
      graph: procedure.graph,
      cases: many,
    });
  } catch (error) {
    tooManyCode = error.code ?? '';
  }
  const manyVerdict = verifyKarCoverage({
    image: procedure.image,
    graph: procedure.graph,
    cases: many,
    manifest: metReport.manifest,
    report: metReport,
  });

  const agreementSource = `format: ceg-source-1
concepts:
  agreement:
    label: Agreement
  termination:
    label: Termination
evidence:
  right:
    source: right.txt
  bar:
    source: bar.txt
relations:
  - from: agreement
    type: permits
    to: termination
  - from: agreement
    type: prohibits
    to: termination
bindings:
  - concept: termination
    evidence: right
    requirements:
      - termination-right
  - concept: termination
    evidence: bar
    requirements:
      - termination-barred
requirements:
  - termination-right
  - termination-barred
`;
  const agreement = build(
    'kar-coverage-contracts',
    [
      {
        source: 'right.txt',
        text: 'The agreement may terminate. This sentence is evidence for the plan.',
      },
      {
        source: 'bar.txt',
        text: 'The agreement may not terminate. This sentence is evidence for the plan.',
      },
    ],
    agreementSource
  );
  if (
    !agreement.graph.graph.nodes.some(
      (node) => node.id === cegNodeId('agreement')
    )
  ) {
    throw new Error('agreement anchor node was not compiled');
  }
  const loaded = loadDomainDirectory(
    authoring,
    path.join(repo, 'domains', 'contracts-v4')
  );
  if (!loaded.ok) throw new Error(JSON.stringify(loaded.diagnostics));
  if (domainPackRoot(loaded.pack) !== CONTRACTS_V4_ROOT)
    throw new Error('contracts-v4 DomainPackRoot changed');
  const expanded = coverageCasesFromDomainPack({
    pack: loaded.pack,
    proposition: 'May this agreement terminate?',
    templates: ['balanced-review', 'support-only'],
  });
  if (!expanded.ok) throw new Error(JSON.stringify(expanded.diagnostics));
  const packReport = createKarCoverage({
    image: agreement.image,
    graph: agreement.graph,
    cases: expanded.cases,
    domainPack: expanded.domainPack,
  });
  assertCertificates(agreement, packReport, expanded.cases);
  if (packReport.domainPack.root !== CONTRACTS_V4_ROOT)
    throw new Error('recorded pack root changed');
  const packSupport = packReport.cases.find((row) => row.id === 'support-only');
  if (
    packSupport.slots.find((slot) => slot.frontier === 'F_O').slot !==
    'not-required'
  ) {
    throw new Error('contracts support-only F_O was required');
  }

  const actual = [
    {
      id: 'balanced-met',
      coverageRoot: metReport.manifest.coverageRoot,
      semanticRoot: metReport.semanticRoot,
      case: lockCase(metReport.cases[0]),
    },
    {
      id: 'support-only-met',
      coverageRoot: supportReport.manifest.coverageRoot,
      semanticRoot: supportReport.semanticRoot,
      case: lockCase(supportReport.cases[0]),
    },
    {
      id: 'operations-gap',
      coverageRoot: gapReport.manifest.coverageRoot,
      semanticRoot: gapReport.semanticRoot,
      case: lockCase(gapReport.cases[0]),
    },
    {
      id: 'anchor-rejected',
      coverageRoot: rejectedReport.manifest.coverageRoot,
      semanticRoot: rejectedReport.semanticRoot,
      case: lockCase(rejectedReport.cases[0]),
    },
    {
      id: 'search-bound',
      coverageRoot: boundedReport.manifest.coverageRoot,
      semanticRoot: boundedReport.semanticRoot,
      case: lockCase(boundedReport.cases[0]),
    },
    {
      id: 'reorder',
      coverageRoot: forward.manifest.coverageRoot,
      same: forward.manifest.coverageRoot === backward.manifest.coverageRoot,
    },
    {
      id: 'coverage-root-tamper',
      verifyOk: rootVerdict.ok,
      verifyCode: rootVerdict.code,
    },
    {
      id: 'kar-root-tamper',
      verifyOk: karVerdict.ok,
      verifyCode: karVerdict.code,
    },
    {
      id: 'rendering-tamper',
      verifyOk: renderingVerdict.ok,
      verifyCode: renderingVerdict.code,
    },
    {
      id: 'graph-tamper',
      verifyOk: graphVerdict.ok,
      verifyCode: graphVerdict.code,
    },
    { id: 'too-many-cases', code: tooManyCode, verifyCode: manyVerdict.code },
    {
      id: 'contracts-v4-templates',
      domainPackRoot: packReport.domainPack.root,
      coverageRoot: packReport.manifest.coverageRoot,
      semanticRoot: packReport.semanticRoot,
      cases: packReport.cases.map(lockCase),
    },
  ];

  assertCoverageVectors(actual);

  const expectedPath = path.join(here, 'expected.json');
  const payload = { format: 'kar-coverage-conformance-v1', vectors: actual };
  if (accept) {
    writeFileSync(expectedPath, `${JSON.stringify(payload, null, 2)}\n`);
    return { accepted: true, payload };
  }

  const expected = validateCoverageExpected(
    JSON.parse(UTF8_FATAL.decode(readFileSync(expectedPath)))
  );
  const failures = [];
  if (expected.vectors.length !== payload.vectors.length) {
    failures.push(
      `expected ${expected.vectors.length} vectors, got ${payload.vectors.length}`
    );
  } else {
    for (let index = 0; index < payload.vectors.length; index += 1) {
      const left = canonicalize(expected.vectors[index]);
      const right = canonicalize(payload.vectors[index]);
      if (left !== right) {
        failures.push(
          `${payload.vectors[index].id}\n expected ${left}\n actual   ${right}`
        );
      }
    }
  }
  if (failures.length > 0) {
    throw new Error(failures.join('\n'));
  }
  return { accepted: false, payload };
}

if (isDirectEntrypoint()) {
  try {
    const { accepted, payload } = runKarCoverageConformance();
    if (accepted) {
      console.log(`accepted ${payload.vectors.length} coverage vectors`);
    } else {
      console.log(
        `KAR coverage conformance: ${payload.vectors.length} vectors matched`
      );
      for (const vector of payload.vectors) console.log(vector.id);
    }
  } catch (error) {
    console.error(error?.message ?? error);
    process.exit(1);
  }
}
