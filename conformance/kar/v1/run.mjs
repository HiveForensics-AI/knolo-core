/**
 * Public KAR v1 conformance vectors.
 *
 * These cases are small, hand-authored, and redistributable. They exercise the
 * production TypeScript entry `@knolo/core/kar` on V5 Knowledge Images.
 * They are not the research oracle. The oracle remains `research/kar-1`.
 *
 *   node conformance/kar/v1/run.mjs
 *
 * Native Rust executes these V5 vectors from the emitted fixtures:
 *   npm run test:rust
 * The research oracle does not execute these vectors:
 *   cargo test --manifest-path research/kar-1/rust/Cargo.toml --offline
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { types as UTIL_TYPES } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
  verifyKar,
  verifyKarDossier,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const here = path.dirname(fileURLToPath(import.meta.url));
const encoder = new TextEncoder();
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

const REQUIRED_KAR_VECTOR_IDS = Object.freeze([
  'support',
  'opposition',
  'qualification',
  'temporal',
  'authority',
  'supplied-anchor',
  'abstention',
  'search-bound',
  'closure-bound',
  'anchor-rejected',
  'tamper-rejection',
  'dossier-language-tamper',
]);

function canonicalJson(value, seen = new Set(), depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('canonicalJson exceeds maximum depth');
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new TypeError(
        'canonicalJson requires finite non-negative-zero numbers'
      );
    }
    return JSON.stringify(value);
  }
  if (typeof value !== 'object') {
    throw new TypeError('canonicalJson received unsupported value');
  }
  if (seen.has(value)) throw new Error('canonicalJson circular reference');
  seen.add(value);
  try {
    if (ARRAY_IS_ARRAY(value)) {
      const items = snapshotDenseArray(value, 'canonicalJson array');
      return `[${items.map((item) => canonicalJson(item, seen, depth + 1)).join(',')}]`;
    }
    const keys = OBJ_KEYS(value).sort(cmpCodeUnit);
    const parts = [];
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const v = readOwnProp(value, k);
      if (v !== undefined) {
        parts.push(`${JSON.stringify(k)}:${canonicalJson(v, seen, depth + 1)}`);
      }
    }
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

export function validateKarExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('kar expected.json must be a plain object');
  }
  const snapped = snapshotJsonTree(expected);
  const format = snapped.format;
  if (format !== 'kar-conformance-v1') {
    throw new Error(
      `unexpected kar conformance format: ${typeof format === 'string' ? format : typeof format}`
    );
  }
  const entries = snapped.vectors;
  if (!ARRAY_IS_ARRAY(entries) || entries.length === 0) {
    throw new Error('kar expected.json must contain a non-empty vectors array');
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
    if (seenIds.has(id)) throw new Error(`duplicate kar vector id: ${id}`);
    seenIds.add(id);
  }
  for (const requiredId of REQUIRED_KAR_VECTOR_IDS) {
    if (!seenIds.has(requiredId)) {
      throw new Error(`missing required kar vector id: ${requiredId}`);
    }
  }
  return snapped;
}

export function assertKarVectors(vectors) {
  let rawEntries;
  try {
    rawEntries = snapshotDenseArray(vectors, 'kar vectors');
  } catch {
    throw new Error(`expected ${REQUIRED_KAR_VECTOR_IDS.length} kar vectors`);
  }
  if (rawEntries.length !== REQUIRED_KAR_VECTOR_IDS.length) {
    throw new Error(`expected ${REQUIRED_KAR_VECTOR_IDS.length} kar vectors`);
  }
  const byId = new Map();
  for (let i = 0; i < rawEntries.length; i += 1) {
    const rawV = rawEntries[i];
    if (!isPlainRecord(rawV)) throw new Error('invalid kar vector entry');
    const id = readOwnProp(rawV, 'id');
    if (typeof id !== 'string') throw new Error('invalid kar vector entry');
    if (byId.has(id)) throw new Error(`duplicate kar vector id: ${id}`);
    byId.set(id, {
      id,
      verifyOk: readOwnProp(rawV, 'verifyOk'),
      verifyCode: readOwnProp(rawV, 'verifyCode'),
    });
  }
  for (const id of REQUIRED_KAR_VECTOR_IDS) {
    if (!byId.has(id)) throw new Error(`missing required kar vector: ${id}`);
  }
  for (const tamperId of ['tamper-rejection', 'dossier-language-tamper']) {
    const entry = byId.get(tamperId);
    if (
      entry.verifyOk !== false ||
      typeof entry.verifyCode !== 'string' ||
      entry.verifyCode.length === 0
    ) {
      throw new Error(`${tamperId} did not fail closed with an error code`);
    }
  }
}
const bounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 1000,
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
    cardinalityBound: 8,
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

function evaluate(actor, documents, sourceText, casePlan, proposition) {
  const built = build(actor, documents, sourceText);
  const session = createKarSession({ image: built.image, graph: built.graph });
  const first = evaluateKar(session, { proposition, plan: casePlan });
  const second = evaluateKar(session, { proposition, plan: casePlan });
  if (
    JSON.stringify(first.certificate) !== JSON.stringify(second.certificate)
  ) {
    throw new Error(`${actor} certificate was not reproducible`);
  }
  const verdict = verifyKar({
    image: built.image,
    graph: built.graph,
    proposition,
    plan: casePlan,
    result: first,
  });
  return { built, result: first, verdict };
}

const supportSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;

const oppositionSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  contract:
    source: contract.txt
relations:
  - from: customer
    type: prohibits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: contract
    requirements:
      - cancel-barred
requirements:
  - cancel-barred
`;

const qualificationSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  record:
    label: Record
evidence:
  exception:
    source: exception.txt
relations:
  - from: office
    type: excepts
    to: record
bindings:
  - concept: record
    evidence: exception
    requirements:
      - litigation-hold
requirements:
  - litigation-hold
`;

const temporalSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  window:
    label: Window
evidence:
  notice:
    source: notice.txt
relations:
  - from: office
    type: during
    to: window
bindings:
  - concept: window
    evidence: notice
    requirements:
      - in-force
    validFrom: 2026-01-01
requirements:
  - in-force
`;

const authoritySource = `format: ceg-source-1
concepts:
  office:
    label: Office
  ruling:
    label: Ruling
evidence:
  order:
    source: order.txt
relations:
  - from: office
    type: cites
    to: ruling
bindings:
  - concept: ruling
    evidence: order
    requirements:
      - cited-order
    authority: 90
requirements:
  - cited-order
`;

const supportDocs = [
  {
    source: 'policy.txt',
    text: 'The customer may cancel. This sentence is evidence for the plan.',
  },
];
const oppositionDocs = [
  {
    source: 'contract.txt',
    text: 'The customer may not cancel. This sentence is evidence for the plan.',
  },
];
const qualificationDocs = [
  {
    source: 'exception.txt',
    text: 'A litigation hold excepts destruction. This sentence is evidence for the plan.',
  },
];
const temporalDocs = [
  {
    source: 'notice.txt',
    text: 'The notice applies from 2026-01-01. This sentence is evidence for the plan.',
  },
];
const authorityDocs = [
  {
    source: 'order.txt',
    text: 'The signed order is authority 90. This sentence is evidence for the plan.',
  },
];

const cases = [
  {
    id: 'support',
    run: () =>
      evaluate(
        'kar-v1-support',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'What evidence supports cancellation?'
      ),
  },
  {
    id: 'opposition',
    run: () =>
      evaluate(
        'kar-v1-opposition',
        oppositionDocs,
        oppositionSource,
        plan(
          cegNodeId('customer'),
          { prohibits: 'F_O' },
          { F_O: ['cancel-barred'] },
          { F_O: '1' }
        ),
        'What evidence opposes cancellation?'
      ),
  },
  {
    id: 'qualification',
    run: () =>
      evaluate(
        'kar-v1-qualification',
        qualificationDocs,
        qualificationSource,
        plan(
          cegNodeId('office'),
          { excepts: 'F_Q' },
          { F_Q: ['litigation-hold'] },
          { F_Q: '1' }
        ),
        'What evidence qualifies retention?'
      ),
  },
  {
    id: 'temporal',
    run: () =>
      evaluate(
        'kar-v1-temporal',
        temporalDocs,
        temporalSource,
        plan(
          cegNodeId('office'),
          { during: 'F_T' },
          { F_T: ['in-force'] },
          { F_T: '1' }
        ),
        'What evidence is in force?'
      ),
  },
  {
    id: 'authority',
    run: () =>
      evaluate(
        'kar-v1-authority',
        authorityDocs,
        authoritySource,
        plan(
          cegNodeId('office'),
          { cites: 'F_A' },
          { F_A: ['cited-order'] },
          { F_A: '1' },
          { minAuthority: 50 }
        ),
        'What authority is cited?'
      ),
  },
  {
    id: 'supplied-anchor',
    run: () =>
      evaluate(
        'kar-v1-supplied-anchor',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'Which supplied anchor admits the evidence?'
      ),
  },
  {
    id: 'abstention',
    run: () =>
      evaluate(
        'kar-v1-abstention',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['missing-permit'] },
          { F_S: '1' }
        ),
        'What evidence shows the missing permit?'
      ),
  },
  {
    id: 'search-bound',
    run: () => {
      const casePlan = plan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      );
      casePlan.bounds = { ...casePlan.bounds, maxCoverVisits: 0 };
      return evaluate(
        'kar-v1-search-bound',
        supportDocs,
        supportSource,
        casePlan,
        'What evidence supports cancellation?'
      );
    },
  },
  {
    id: 'closure-bound',
    run: () => {
      const casePlan = plan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      );
      casePlan.bounds = { ...casePlan.bounds, maxClosureNodes: 0 };
      return evaluate(
        'kar-v1-closure-bound',
        supportDocs,
        supportSource,
        casePlan,
        'What evidence supports cancellation?'
      );
    },
  },
  {
    id: 'anchor-rejected',
    run: () =>
      evaluate(
        'kar-v1-anchor-rejected',
        supportDocs,
        supportSource,
        plan(
          `sha256-${'ab'.repeat(32)}`,
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'What evidence supports cancellation?'
      ),
  },
];

const frontierFor = {
  support: 'F_S',
  opposition: 'F_O',
  qualification: 'F_Q',
  temporal: 'F_T',
  authority: 'F_A',
  'supplied-anchor': 'F_S',
};

export function runKarConformance(options) {
  const accept = readAcceptOption(options, process.env.KAR_V1_ACCEPT === '1');
  const actual = [];
  for (const item of cases) {
    const ran = item.run();
    if (!ran.verdict.ok)
      throw new Error(
        `${item.id} verify ${ran.verdict.code} ${ran.verdict.reason}`
      );
    const frontier = frontierFor[item.id];
    actual.push({
      id: item.id,
      status: ran.result.status,
      code: ran.result.code,
      verified: true,
      frontier,
      frontierCount: frontier ? ran.result.frontiers[frontier].length : 0,
      selected: ran.result.selectedEvidence.length,
      karRoot: ran.result.certificate.roots.karRoot,
      knowledgeRoot: ran.result.certificate.roots.knowledgeRoot,
      semanticRoot: ran.result.certificate.roots.semanticRoot,
      anchorMode: ran.result.plan.anchor.mode,
    });
  }

  const tamperBase = cases[0].run();
  const tampered = JSON.parse(JSON.stringify(tamperBase.result));
  tampered.certificate.roots.karRoot = `${tampered.certificate.roots.karRoot.slice(0, -1)}${tampered.certificate.roots.karRoot.endsWith('0') ? '1' : '0'}`;
  const tamperVerdict = verifyKar({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    proposition: 'What evidence supports cancellation?',
    plan: tamperBase.result.plan,
    result: tampered,
  });
  actual.push({
    id: 'tamper-rejection',
    status: tamperBase.result.status,
    verifyOk: tamperVerdict.ok,
    verifyCode: tamperVerdict.ok ? null : tamperVerdict.code,
    karRoot: tamperBase.result.certificate.roots.karRoot,
  });

  const dossier = createKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: 'What evidence supports cancellation?',
  });
  const dossierAgain = createKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: 'What evidence supports cancellation?',
  });
  if (
    JSON.stringify(dossier.manifest) !== JSON.stringify(dossierAgain.manifest)
  ) {
    throw new Error('dossier manifest was not reproducible');
  }
  if (renderKarDossier(dossier) !== renderKarDossier(dossierAgain)) {
    throw new Error('dossier rendering was not reproducible');
  }
  const dossierVerdict = verifyKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: dossier.proposition,
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: dossier.evaluation,
    evidenceMarkdown: renderKarDossier(dossier),
  });
  if (!dossierVerdict.ok) throw new Error(`dossier ${dossierVerdict.code}`);
  const tamperedMarkdown = renderKarDossier(dossier).replace(
    'Evidence requirements satisfied',
    'Claim proven'
  );
  const markdownVerdict = verifyKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: dossier.proposition,
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: dossier.evaluation,
    evidenceMarkdown: tamperedMarkdown,
  });
  actual.push({
    id: 'dossier-language-tamper',
    statusStatement: dossier.statusStatement,
    verifyOk: markdownVerdict.ok,
    verifyCode: markdownVerdict.ok ? null : markdownVerdict.code,
  });

  assertKarVectors(actual);

  const expectedPath = path.join(here, 'expected.json');
  const payload = { format: 'kar-conformance-v1', vectors: actual };
  if (accept) {
    writeFileSync(expectedPath, `${JSON.stringify(payload, null, 2)}\n`);
    return { accepted: true, payload };
  }

  const expected = validateKarExpected(
    JSON.parse(UTF8_FATAL.decode(readFileSync(expectedPath)))
  );
  const failures = [];
  if (expected.vectors.length !== payload.vectors.length) {
    failures.push(
      `expected ${expected.vectors.length} vectors, got ${payload.vectors.length}`
    );
  } else {
    for (let index = 0; index < payload.vectors.length; index += 1) {
      const left = canonicalJson(expected.vectors[index]);
      const right = canonicalJson(payload.vectors[index]);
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
    const { accepted, payload } = runKarConformance();
    if (accepted) {
      console.log(`accepted ${payload.vectors.length} vectors`);
    } else {
      console.log(
        `KAR conformance v1: ${payload.vectors.length} vectors matched`
      );
      for (const vector of payload.vectors) {
        if (vector.verifyCode) console.log(`${vector.id} ${vector.verifyCode}`);
        else console.log(`${vector.id} ${vector.status}`);
      }
    }
  } catch (error) {
    console.error(error?.message ?? error);
    process.exit(1);
  }
}
