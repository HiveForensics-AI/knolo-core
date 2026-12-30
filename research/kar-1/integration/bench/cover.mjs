import { randomBytes } from 'node:crypto';
import {
  closeSync,
  constants as fsConstants,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { types as utilTypes } from 'node:util';
import { evaluate, verify } from '../../dist/index.js';
import { bind, makeGraph, makeImage, makePlan } from '../../test/support.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUTPUT_PATH = path.join(here, 'cover-results.json');
export const FRONTIERS = Object.freeze(['F_S', 'F_O', 'F_Q', 'F_T', 'F_A']);
const RELATION = Object.freeze({
  F_S: 'supports',
  F_O: 'prohibits',
  F_Q: 'qualifies',
  F_T: 'constrains',
  F_A: 'authorizes',
});
export const VISIT_LIMIT = 10000;
export const DEFAULT_CANDIDATE_COUNTS = Object.freeze([8, 12, 15, 18, 20]);
export const DEFAULT_REQUIREMENT_COUNTS = Object.freeze([1, 2, 3, 5, 8]);
export const DEFAULT_FRONTIER_COUNTS = Object.freeze([1, 2, 3, 5]);
export const DEFAULT_CARDINALITIES = Object.freeze([1, 2, 3, 4, 5]);

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const PROMISE_THEN = Promise.prototype.then;
const REFLECT_APPLY = Reflect.apply;
const NOOP = () => {};
const WEAK_PROBE = {};
const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const ARRAY_ITERATOR_PROTO = OBJ_GET_PROTO([][Symbol.iterator]());
const STRING_ITERATOR_PROTO = OBJ_GET_PROTO(''[Symbol.iterator]());
const REGEXP_STRING_ITERATOR_PROTO = OBJ_GET_PROTO('a'.matchAll(/a/g));
const MAP_ITERATOR_PROTO = OBJ_GET_PROTO(new Map().values());
const SET_ITERATOR_PROTO = OBJ_GET_PROTO(new Set().values());

const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((entry) => typeof entry === 'symbol')
);

function getProtoGetter(proto, key) {
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

function makeVerifiedProbe(fn, args, sampleFactory) {
  if (typeof fn !== 'function') return undefined;
  let sampleNull;
  let sampleObj;
  try {
    sampleNull = Object.setPrototypeOf(sampleFactory(), null);
    sampleObj = Object.setPrototypeOf(sampleFactory(), Object.prototype);
  } catch {
    return undefined;
  }
  const plainFixtures = [
    {},
    Object.create(null),
    {
      name: 'x',
      message: 'y',
      code: 1,
      type: 't',
      locked: false,
      status: 200,
      method: 'GET',
      baseName: 'en',
      href: 'https://example.com/',
      aborted: false,
      size: 1,
      encoding: 'utf-8',
      readable: {},
      next: NOOP,
    },
  ];
  for (const plain of plainFixtures) {
    let rejected = false;
    try {
      REFLECT_APPLY(fn, plain, args);
    } catch {
      rejected = true;
    }
    if (!rejected) return undefined;
  }
  try {
    REFLECT_APPLY(fn, sampleNull, args);
    REFLECT_APPLY(fn, sampleObj, args);
    return [fn, args];
  } catch {
    return undefined;
  }
}

const BUILTIN_PROTOTYPES = new Set(
  [
    RegExp.prototype,
    Date.prototype,
    Map.prototype,
    Set.prototype,
    WeakMap.prototype,
    WeakSet.prototype,
    typeof WeakRef === 'function' ? WeakRef.prototype : undefined,
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype
      : undefined,
    Promise.prototype,
    Error.prototype,
    ArrayBuffer.prototype,
    typeof SharedArrayBuffer === 'function'
      ? SharedArrayBuffer.prototype
      : undefined,
    DataView.prototype,
    TYPED_ARRAY_PROTO,
    ARRAY_ITERATOR_PROTO,
    STRING_ITERATOR_PROTO,
    REGEXP_STRING_ITERATOR_PROTO,
    MAP_ITERATOR_PROTO,
    SET_ITERATOR_PROTO,
    typeof URL === 'function' ? URL.prototype : undefined,
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype
      : undefined,
    typeof AbortSignal === 'function' ? AbortSignal.prototype : undefined,
    typeof AbortController === 'function'
      ? AbortController.prototype
      : undefined,
    typeof Blob === 'function' ? Blob.prototype : undefined,
    typeof TextEncoder === 'function' ? TextEncoder.prototype : undefined,
    typeof TextDecoder === 'function' ? TextDecoder.prototype : undefined,
    typeof DOMException === 'function' ? DOMException.prototype : undefined,
    typeof EventTarget === 'function' ? EventTarget.prototype : undefined,
    typeof Event === 'function' ? Event.prototype : undefined,
    typeof ReadableStream === 'function' ? ReadableStream.prototype : undefined,
    typeof WritableStream === 'function' ? WritableStream.prototype : undefined,
    typeof TransformStream === 'function'
      ? TransformStream.prototype
      : undefined,
    typeof Headers === 'function' ? Headers.prototype : undefined,
    typeof FormData === 'function' ? FormData.prototype : undefined,
    typeof Response === 'function' ? Response.prototype : undefined,
    typeof Request === 'function' ? Request.prototype : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function'
      ? Intl.PluralRules.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
      ? Intl.RelativeTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function'
      ? Intl.ListFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? Intl.Segmenter.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? Intl.DisplayNames.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Locale === 'function'
      ? Intl.Locale.prototype
      : undefined,
  ].filter((proto) => proto && typeof proto === 'object')
);

const SLOT_PROBES = (() => {
  const probes = [];
  const add = (probe) => {
    if (probe) probes.push(probe);
  };
  const addProtoGetters = (ctor, keys, sampleFactory) => {
    if (typeof ctor !== 'function') return;
    for (const key of keys) {
      const probe = makeVerifiedProbe(
        getProtoGetter(ctor.prototype, key),
        [],
        sampleFactory
      );
      if (probe) {
        probes.push(probe);
        break;
      }
    }
    for (const sym of Object.getOwnPropertySymbols(ctor.prototype)) {
      if (Symbol.keyFor(sym) !== undefined || WELL_KNOWN_SYMBOLS.has(sym)) {
        continue;
      }
      const probe = makeVerifiedProbe(
        getProtoGetter(ctor.prototype, sym),
        [],
        sampleFactory
      );
      if (probe) probes.push(probe);
    }
  };

  if (typeof WeakRef === 'function') {
    add(makeVerifiedProbe(WeakRef.prototype.deref, [], () => new WeakRef({})));
  }
  if (typeof FinalizationRegistry === 'function') {
    add(
      makeVerifiedProbe(
        FinalizationRegistry.prototype.unregister,
        [WEAK_PROBE],
        () => new FinalizationRegistry(NOOP)
      )
    );
  }
  addProtoGetters(
    typeof URL === 'function' ? URL : undefined,
    ['href'],
    () => new URL('https://example.com')
  );
  if (typeof URLSearchParams === 'function') {
    add(
      makeVerifiedProbe(
        URLSearchParams.prototype.has,
        [''],
        () => new URLSearchParams('a=1')
      )
    );
  }
  addProtoGetters(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    ['aborted'],
    () => new AbortController().signal
  );
  addProtoGetters(
    typeof AbortController === 'function' ? AbortController : undefined,
    ['signal'],
    () => new AbortController()
  );
  addProtoGetters(
    typeof Blob === 'function' ? Blob : undefined,
    ['size'],
    () => new Blob(['x'])
  );
  addProtoGetters(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    ['encoding'],
    () => new TextEncoder()
  );
  addProtoGetters(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    ['encoding'],
    () => new TextDecoder()
  );
  addProtoGetters(
    typeof DOMException === 'function' ? DOMException : undefined,
    ['name', 'message', 'code'],
    () => new DOMException('')
  );
  if (typeof EventTarget === 'function') {
    add(
      makeVerifiedProbe(
        EventTarget.prototype.removeEventListener,
        ['x', NOOP],
        () => new EventTarget()
      )
    );
    addProtoGetters(EventTarget, [], () => new EventTarget());
  }
  addProtoGetters(
    typeof Event === 'function' ? Event : undefined,
    ['type'],
    () => new Event('x')
  );
  addProtoGetters(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    ['locked'],
    () => new ReadableStream()
  );
  addProtoGetters(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    ['locked'],
    () => new WritableStream()
  );
  addProtoGetters(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    ['readable'],
    () => new TransformStream()
  );
  if (typeof Headers === 'function') {
    add(makeVerifiedProbe(Headers.prototype.has, ['x'], () => new Headers()));
    addProtoGetters(Headers, [], () => new Headers());
  }
  if (typeof FormData === 'function') {
    add(makeVerifiedProbe(FormData.prototype.has, ['x'], () => new FormData()));
    addProtoGetters(FormData, [], () => new FormData());
  }
  addProtoGetters(
    typeof Response === 'function' ? Response : undefined,
    ['status'],
    () => new Response('x')
  );
  addProtoGetters(
    typeof Request === 'function' ? Request : undefined,
    ['method'],
    () => new Request('https://example.com')
  );
  if (typeof Intl !== 'undefined') {
    if (typeof Intl.DateTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DateTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.DateTimeFormat('en')
        )
      );
    }
    if (typeof Intl.NumberFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.NumberFormat.prototype.resolvedOptions,
          [],
          () => new Intl.NumberFormat('en')
        )
      );
    }
    if (typeof Intl.Collator === 'function') {
      add(
        makeVerifiedProbe(
          Intl.Collator.prototype.resolvedOptions,
          [],
          () => new Intl.Collator('en')
        )
      );
    }
    if (typeof Intl.PluralRules === 'function') {
      add(
        makeVerifiedProbe(
          Intl.PluralRules.prototype.resolvedOptions,
          [],
          () => new Intl.PluralRules('en')
        )
      );
    }
    if (typeof Intl.RelativeTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.RelativeTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.RelativeTimeFormat('en')
        )
      );
    }
    if (typeof Intl.ListFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.ListFormat.prototype.resolvedOptions,
          [],
          () => new Intl.ListFormat('en')
        )
      );
    }
    if (typeof Intl.Segmenter === 'function') {
      add(
        makeVerifiedProbe(
          Intl.Segmenter.prototype.resolvedOptions,
          [],
          () => new Intl.Segmenter('en')
        )
      );
    }
    if (typeof Intl.DisplayNames === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DisplayNames.prototype.resolvedOptions,
          [],
          () => new Intl.DisplayNames('en', { type: 'region' })
        )
      );
    }
    addProtoGetters(
      typeof Intl.Locale === 'function' ? Intl.Locale : undefined,
      ['baseName'],
      () => new Intl.Locale('en')
    );
  }
  add(
    makeVerifiedProbe(ARRAY_ITERATOR_PROTO?.next, [], () =>
      [][Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(STRING_ITERATOR_PROTO?.next, [], () =>
      ''[Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(REGEXP_STRING_ITERATOR_PROTO?.next, [], () =>
      'a'.matchAll(/a/g)
    )
  );
  return probes;
})();

const INSTANCE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const sampleFactories = [
    () => (typeof DOMException === 'function' ? new DOMException('') : null),
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof Headers === 'function' ? new Headers() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response('x') : null),
    () =>
      typeof Request === 'function' ? new Request('https://example.com') : null,
    () => (typeof ReadableStream === 'function' ? new ReadableStream() : null),
    () => (typeof WritableStream === 'function' ? new WritableStream() : null),
    () =>
      typeof TransformStream === 'function' ? new TransformStream() : null,
    () =>
      typeof AbortController === 'function'
        ? new AbortController().signal
        : null,
    () =>
      typeof AbortController === 'function' ? new AbortController() : null,
    () => (typeof Blob === 'function' ? new Blob(['x']) : null),
    () => (typeof TextEncoder === 'function' ? new TextEncoder() : null),
    () => (typeof TextDecoder === 'function' ? new TextDecoder() : null),
  ];
  for (const factory of sampleFactories) {
    try {
      const sample = factory();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)) {
          syms.add(sym);
        }
      }
    } catch {
      // ignore unavailable built-in
    }
  }
  return [...syms];
})();

function hasOwn(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function safeOwnField(record, key, label) {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new TypeError(`${label} is not accessible`);
  }
}

function suppressIfPromise(value) {
  try {
    if (utilTypes.isPromise(value)) {
      const handled = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      if (handled && typeof handled === 'object') {
        try {
          REFLECT_APPLY(PROMISE_THEN, handled, [NOOP, NOOP]);
        } catch {
          // ignore
        }
      }
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function hasExoticBrand(value) {
  if (suppressIfPromise(value)) {
    return true;
  }
  if (BUILTIN_PROTOTYPES.has(value)) {
    return true;
  }
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (value[Symbol.toStringTag] !== undefined) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isCryptoKey(value) ||
      utilTypes.isKeyObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (INSTANCE_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of INSTANCE_BRAND_SYMBOLS) {
        if (hasOwn(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  for (const [fn, args] of SLOT_PROBES) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  if (suppressIfPromise(value)) return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, '__proto__')) return false;
    Reflect.ownKeys(value);
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isPlainArray(value) {
  if (value === null || typeof value !== 'object') return false;
  if (suppressIfPromise(value)) return false;
  try {
    if (!Array.isArray(value)) return false;
    if (OBJ_GET_PROTO(value) !== Array.prototype) return false;
    if (hasOwn(value, Symbol.toStringTag) || hasOwn(value, '__proto__')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function snapshotDenseArray(value, label, minLength = 1) {
  if (!isPlainArray(value)) {
    throw new TypeError(`${label} must be a plain array`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length is not accessible`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < minLength
  ) {
    throw new RangeError(`${label} must have length >= ${minLength}`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let entry;
    try {
      present = hasOwn(value, i);
      entry = present ? value[i] : undefined;
    } catch {
      throw new TypeError(`${label}[${i}] is not accessible`);
    }
    if (!present) {
      throw new TypeError(`${label} must not be sparse`);
    }
    out.push(entry);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length is not accessible`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} length changed during inspection`);
  }
  return out;
}

function assertSafeInt(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > max
  ) {
    throw new RangeError(`${label} must be a safe integer in [${min}, ${max}]`);
  }
  return value;
}

function snapshotDenseStringArray(value, label) {
  const raw = snapshotDenseArray(value, label, 1);
  for (let i = 0; i < raw.length; i += 1) {
    if (typeof raw[i] !== 'string' || raw[i].trim().length === 0) {
      throw new TypeError(`${label}[${i}] must be a non-empty string`);
    }
  }
  return raw;
}

function snapshotDensePositiveInts(value, label, min = 1) {
  const raw = snapshotDenseArray(value, label, 1);
  return raw.map((item, i) => assertSafeInt(item, `${label}[${i}]`, min));
}

export function combinationSum(candidates, cardinality) {
  assertSafeInt(candidates, 'candidates', 0);
  assertSafeInt(cardinality, 'cardinality', 0);
  const limit = Math.min(candidates, cardinality);
  let total = 0n;
  let term = 1n;
  const n = BigInt(candidates);
  for (let size = 0; size <= limit; size += 1) {
    if (size > 0) {
      const k = BigInt(size);
      term = (term * (n - k + 1n)) / k;
    }
    total += term;
    if (total > MAX_SAFE_BIGINT) {
      throw new RangeError(
        `combinationSum(${candidates}, ${cardinality}) exceeds Number.MAX_SAFE_INTEGER`
      );
    }
  }
  return Number(total);
}

export function evaluateCell(options) {
  if (!isPlainRecord(options)) {
    throw new TypeError('evaluateCell options must be a plain object');
  }
  const name = safeOwnField(options, 'name', 'options.name');
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new TypeError('name must be a non-empty string');
  }
  const candidates = assertSafeInt(
    safeOwnField(options, 'candidates', 'options.candidates'),
    'candidates',
    1
  );
  const requirementIds = snapshotDenseStringArray(
    safeOwnField(options, 'requirementIds', 'options.requirementIds'),
    'requirementIds'
  );
  const reqIndex = new Map();
  for (let i = 0; i < requirementIds.length; i += 1) {
    const id = requirementIds[i];
    if (reqIndex.has(id)) {
      throw new RangeError(`duplicate requirementId: ${id}`);
    }
    reqIndex.set(id, i);
  }
  const frontiers = assertSafeInt(
    safeOwnField(options, 'frontiers', 'options.frontiers'),
    'frontiers',
    1,
    FRONTIERS.length
  );
  if (frontiers > requirementIds.length) {
    throw new RangeError('frontiers must not exceed requirementIds.length');
  }
  const cardinality = assertSafeInt(
    safeOwnField(options, 'cardinality', 'options.cardinality'),
    'cardinality',
    1
  );
  const assignment = safeOwnField(options, 'assignment', 'options.assignment');
  if (typeof assignment !== 'function') {
    throw new TypeError('assignment must be a function');
  }
  const rawVisitLimit = safeOwnField(
    options,
    'visitLimit',
    'options.visitLimit'
  );
  const visitLimit =
    rawVisitLimit === undefined
      ? VISIT_LIMIT
      : assertSafeInt(rawVisitLimit, 'visitLimit', 1);

  const frontierNames = FRONTIERS.slice(0, frontiers);
  const planRequirements = { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
  for (let index = 0; index < requirementIds.length; index += 1) {
    planRequirements[frontierNames[index % frontierNames.length]].push(
      requirementIds[index]
    );
  }
  const nodes = ['anchor'];
  const relations = [];
  const bindings = [];
  const rows = [];
  for (let index = 0; index < candidates; index += 1) {
    const id = `e${String(index).padStart(2, '0')}`;
    const node = `n${String(index).padStart(2, '0')}`;
    const owned = snapshotDenseStringArray(
      assignment(index, requirementIds, candidates),
      `assignment(${index})`
    );
    for (const reqId of owned) {
      if (!reqIndex.has(reqId)) {
        throw new RangeError(
          `assignment(${index}) returned unknown requirementId: ${reqId}`
        );
      }
    }
    const primaryIdx = reqIndex.get(owned[0]);
    const frontier = frontierNames[primaryIdx % frontierNames.length];
    nodes.push(node);
    relations.push({
      id: `r${id}`,
      from: 'anchor',
      relation: RELATION[frontier],
      to: node,
    });
    bindings.push(bind(`b${id}`, node, id, owned));
    rows.push({ id, text: `cover ${id}` });
  }
  const image = makeImage(rows);
  const graph = makeGraph(image.knowledgeRoot, {
    nodes,
    relations,
    bindings,
    note: name,
  });
  const plan = makePlan({
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'anchor', queryTerm: 'cover' }],
    },
    frontierMap: {
      supports: 'F_S',
      prohibits: 'F_O',
      qualifies: 'F_Q',
      constrains: 'F_T',
      authorizes: 'F_A',
    },
    cardinalityBound: cardinality,
    requirements: planRequirements,
    floors: { F_S: '1', F_O: '1', F_Q: '1', F_T: '1', F_A: '1' },
    bounds: {
      ...makePlan({}).bounds,
      maxCoverVisits: visitLimit,
      maxClosureNodes: candidates + 2,
      maxClosureEdges: candidates + 2,
      maxFrontierEvidence: candidates + 2,
      maxEvidenceBindings: candidates + 2,
      maxRequirementsPerFrontier: Math.max(8, requirementIds.length),
    },
  });
  const start = performance.now();
  const result = evaluate(image.image, graph, 'cover', plan);
  const elapsed = performance.now() - start;
  const ms = Object.is(elapsed, -0) ? 0 : elapsed;
  if (!Number.isFinite(ms) || ms < 0) {
    throw new RangeError('measured elapsed duration must be finite and >= 0');
  }
  const verdict = verify(image.image, graph, 'cover', plan, result);
  if (!verdict.ok) {
    throw new Error(
      `verify failed for ${name} c=${candidates} r=${requirementIds.length} f=${frontiers} k=${cardinality}: ${verdict.reason}`
    );
  }
  return {
    series: name,
    candidates,
    requirements: requirementIds.length,
    frontiers,
    cardinality,
    status: result.status,
    evidenceCount: result.evidenceIds.length,
    ms,
    combinationsThroughCardinality: combinationSum(candidates, cardinality),
  };
}

export const shared = (index, requirementIds) => [
  requirementIds[index % requirementIds.length],
];
export const privateRequirements = (index, requirementIds) => [
  requirementIds[index],
];

export function summarizeCoverRows(rows, options = {}) {
  const rowSnap = snapshotDenseArray(rows, 'rows', 0);
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object');
  }
  const rawVisitLimit = safeOwnField(
    options,
    'visitLimit',
    'options.visitLimit'
  );
  const visitLimit =
    rawVisitLimit === undefined
      ? VISIT_LIMIT
      : assertSafeInt(rawVisitLimit, 'visitLimit', 1);
  const rawCandidateCounts = safeOwnField(
    options,
    'candidateCounts',
    'options.candidateCounts'
  );
  const candidateCounts =
    rawCandidateCounts === undefined
      ? DEFAULT_CANDIDATE_COUNTS
      : snapshotDensePositiveInts(rawCandidateCounts, 'candidateCounts', 1);

  const cleanRows = [];
  for (let i = 0; i < rowSnap.length; i += 1) {
    const row = rowSnap[i];
    if (!isPlainRecord(row)) {
      throw new TypeError(`rows[${i}] must be a plain object`);
    }
    const series = safeOwnField(row, 'series', `rows[${i}].series`);
    const status = safeOwnField(row, 'status', `rows[${i}].status`);
    const candidates = assertSafeInt(
      safeOwnField(row, 'candidates', `rows[${i}].candidates`),
      `rows[${i}].candidates`,
      1
    );
    const requirements = assertSafeInt(
      safeOwnField(row, 'requirements', `rows[${i}].requirements`),
      `rows[${i}].requirements`,
      1
    );
    const frontiers = assertSafeInt(
      safeOwnField(row, 'frontiers', `rows[${i}].frontiers`),
      `rows[${i}].frontiers`,
      1,
      FRONTIERS.length
    );
    const cardinality = assertSafeInt(
      safeOwnField(row, 'cardinality', `rows[${i}].cardinality`),
      `rows[${i}].cardinality`,
      1
    );
    const evidenceCount = assertSafeInt(
      safeOwnField(row, 'evidenceCount', `rows[${i}].evidenceCount`),
      `rows[${i}].evidenceCount`,
      0
    );
    const ms = safeOwnField(row, 'ms', `rows[${i}].ms`);
    const combinationsThroughCardinality = assertSafeInt(
      safeOwnField(
        row,
        'combinationsThroughCardinality',
        `rows[${i}].combinationsThroughCardinality`
      ),
      `rows[${i}].combinationsThroughCardinality`,
      1
    );
    if (typeof series !== 'string' || series.trim().length === 0) {
      throw new TypeError(`rows[${i}].series must be a non-empty string`);
    }
    if (typeof status !== 'string' || status.trim().length === 0) {
      throw new TypeError(`rows[${i}].status must be a non-empty string`);
    }
    if (
      typeof ms !== 'number' ||
      !Number.isFinite(ms) ||
      Object.is(ms, -0) ||
      ms < 0
    ) {
      throw new RangeError(`rows[${i}].ms must be a finite number >= 0`);
    }
    cleanRows.push({
      series,
      candidates,
      requirements,
      frontiers,
      cardinality,
      status,
      evidenceCount,
      ms,
      combinationsThroughCardinality,
    });
  }

  const boundRows = cleanRows.filter(
    (row) => row.status === 'SEARCH_BOUND_EXCEEDED'
  );
  return {
    visitLimit,
    profile: 'minimum-cover',
    cells: cleanRows.length,
    searchBoundExceeded: boundRows.length,
    firstBound: boundRows[0] ?? null,
    bySeries: ['shared-mask', 'private-requirement'].map((series) => {
      const matching = cleanRows.filter((row) => row.series === series);
      return {
        series,
        cells: matching.length,
        searchBoundExceeded: matching.filter(
          (row) => row.status === 'SEARCH_BOUND_EXCEEDED'
        ).length,
        satisfied: matching.filter((row) => row.status === 'SATISFIED').length,
        unsatisfied: matching.filter(
          (row) => row.status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
        ).length,
        other: matching.filter(
          (row) =>
            ![
              'SEARCH_BOUND_EXCEEDED',
              'SATISFIED',
              'UNSATISFIED_EVIDENCE_REQUIREMENTS',
            ].includes(row.status)
        ).length,
      };
    }),
    privateBoundByCandidates: candidateCounts.map((candidates) => ({
      candidates,
      bound: cleanRows.filter(
        (row) =>
          row.series === 'private-requirement' &&
          row.candidates === candidates &&
          row.status === 'SEARCH_BOUND_EXCEEDED'
      ).length,
      cells: cleanRows.filter(
        (row) =>
          row.series === 'private-requirement' && row.candidates === candidates
      ).length,
    })),
    rows: cleanRows,
  };
}

function getErrCode(err) {
  if (err === null || typeof err !== 'object') return undefined;
  try {
    return typeof err.code === 'string' ? err.code : undefined;
  } catch {
    return undefined;
  }
}

function isAllowedDarwinSystemSymlink(prefix) {
  if (process.platform !== 'darwin') return false;
  if (prefix !== '/var' && prefix !== '/tmp' && prefix !== '/etc') return false;
  try {
    return realpathSync(prefix) === `/private${prefix}`;
  } catch {
    return false;
  }
}

function assertSafeAncestors(resolvedPath) {
  const dir = path.dirname(resolvedPath);
  const parsed = path.parse(dir);
  const rel = dir.slice(parsed.root.length);
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  let cursor = parsed.root;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    let st = null;
    try {
      st = lstatSync(cursor);
    } catch (err) {
      if (getErrCode(err) === 'ENOENT') break;
      throw err;
    }
    if (st.isSymbolicLink()) {
      if (isAllowedDarwinSystemSymlink(cursor)) continue;
      throw new Error(`Refusing to traverse symbolic link ancestor: ${cursor}`);
    }
    if (!st.isDirectory()) {
      throw new Error(`Refusing to traverse non-directory ancestor: ${cursor}`);
    }
  }
}

function assertSafeLeaf(resolvedPath) {
  let existing = null;
  try {
    existing = lstatSync(resolvedPath);
  } catch (err) {
    if (getErrCode(err) !== 'ENOENT') throw err;
  }
  if (existing !== null) {
    if (existing.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite symbolic link: ${resolvedPath}`);
    }
    if (existing.isDirectory()) {
      throw new Error(`Refusing to overwrite directory: ${resolvedPath}`);
    }
    if (!existing.isFile()) {
      throw new Error(
        `Refusing to overwrite non-regular file: ${resolvedPath}`
      );
    }
  }
}

function validateOutPath(outPath) {
  if (
    typeof outPath !== 'string' ||
    outPath.trim().length === 0 ||
    outPath.includes('\0')
  ) {
    throw new TypeError(
      'outPath must be a non-empty path string without NUL bytes'
    );
  }
  if (/[\\/]$/.test(outPath)) {
    throw new TypeError('outPath must not end with a path separator');
  }
  const resolved = path.resolve(outPath);
  assertSafeAncestors(resolved);
  assertSafeLeaf(resolved);
  return resolved;
}

export function writeReportAtomic(outPath, serialized) {
  if (typeof serialized !== 'string') {
    throw new TypeError('serialized report payload must be a string');
  }
  const resolved = validateOutPath(outPath);
  const dir = path.dirname(resolved);
  mkdirSync(dir, { recursive: true });
  assertSafeAncestors(resolved);
  assertSafeLeaf(resolved);
  const tmpName = `.${path.basename(resolved)}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  let fd = null;
  let tempCreated = false;
  try {
    fd = openSync(
      tmpPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
      0o644
    );
    tempCreated = true;
    writeFileSync(fd, serialized, 'utf8');
    closeSync(fd);
    fd = null;
    assertSafeAncestors(resolved);
    assertSafeLeaf(resolved);
    renameSync(tmpPath, resolved);
  } catch (err) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    if (tempCreated) {
      try {
        rmSync(tmpPath, { force: true });
      } catch {
        // ignore cleanup failure
      }
    }
    throw err;
  }
  return resolved;
}

export function runCoverBenchmark(options = {}) {
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object');
  }
  const rawCandidates = safeOwnField(
    options,
    'candidateCounts',
    'options.candidateCounts'
  );
  const candidateCounts =
    rawCandidates === undefined
      ? DEFAULT_CANDIDATE_COUNTS
      : snapshotDensePositiveInts(rawCandidates, 'candidateCounts', 1);
  const rawRequirements = safeOwnField(
    options,
    'requirementCounts',
    'options.requirementCounts'
  );
  const requirementCounts =
    rawRequirements === undefined
      ? DEFAULT_REQUIREMENT_COUNTS
      : snapshotDensePositiveInts(rawRequirements, 'requirementCounts', 1);
  const rawFrontiers = safeOwnField(
    options,
    'frontierCounts',
    'options.frontierCounts'
  );
  const frontierCounts =
    rawFrontiers === undefined
      ? DEFAULT_FRONTIER_COUNTS
      : snapshotDensePositiveInts(rawFrontiers, 'frontierCounts', 1);
  for (const f of frontierCounts) {
    if (f > FRONTIERS.length) {
      throw new RangeError(
        `frontierCounts entries must be <= ${FRONTIERS.length}`
      );
    }
  }
  const rawCardinalities = safeOwnField(
    options,
    'cardinalities',
    'options.cardinalities'
  );
  const cardinalities =
    rawCardinalities === undefined
      ? DEFAULT_CARDINALITIES
      : snapshotDensePositiveInts(rawCardinalities, 'cardinalities', 1);
  const rawVisitLimit = safeOwnField(
    options,
    'visitLimit',
    'options.visitLimit'
  );
  const visitLimit =
    rawVisitLimit === undefined
      ? VISIT_LIMIT
      : assertSafeInt(rawVisitLimit, 'visitLimit', 1);
  const rawWriteFile = safeOwnField(options, 'writeFile', 'options.writeFile');
  if (rawWriteFile !== undefined && typeof rawWriteFile !== 'boolean') {
    throw new TypeError('options.writeFile must be a boolean');
  }
  const shouldWrite = rawWriteFile ?? true;
  const rawLog = safeOwnField(options, 'log', 'options.log');
  if (rawLog !== undefined && typeof rawLog !== 'boolean') {
    throw new TypeError('options.log must be a boolean');
  }
  const shouldLog = rawLog ?? true;
  const rawOutPath = safeOwnField(options, 'outPath', 'options.outPath');
  const outPath = rawOutPath === undefined ? DEFAULT_OUTPUT_PATH : rawOutPath;
  if (shouldWrite) {
    validateOutPath(outPath);
  }

  const rows = [];
  for (const candidates of candidateCounts) {
    for (const requirements of requirementCounts) {
      for (const frontiers of frontierCounts) {
        if (frontiers > requirements) continue;
        for (const cardinality of cardinalities) {
          const requirementIds = Array.from(
            { length: requirements },
            (_, index) => `r${index}`
          );
          rows.push(
            evaluateCell({
              name: 'shared-mask',
              candidates,
              requirementIds,
              frontiers,
              cardinality,
              assignment: shared,
              visitLimit,
            })
          );
        }
      }
    }
  }

  for (const candidates of candidateCounts) {
    for (const frontiers of frontierCounts) {
      if (frontiers > candidates) continue;
      for (const cardinality of [...cardinalities, candidates]) {
        const requirementIds = Array.from(
          { length: candidates },
          (_, index) => `p${index}`
        );
        rows.push(
          evaluateCell({
            name: 'private-requirement',
            candidates,
            requirementIds,
            frontiers,
            cardinality,
            assignment: privateRequirements,
            visitLimit,
          })
        );
      }
    }
  }

  const summary = summarizeCoverRows(rows, { visitLimit, candidateCounts });
  if (shouldWrite) {
    writeReportAtomic(outPath, `${JSON.stringify(summary, null, 2)}\n`);
  }
  if (shouldLog) {
    console.log(
      JSON.stringify(
        {
          cells: summary.cells,
          searchBoundExceeded: summary.searchBoundExceeded,
          bySeries: summary.bySeries,
          privateBoundByCandidates: summary.privateBoundByCandidates,
          firstBound: summary.firstBound,
        },
        null,
        2
      )
    );
  }
  return summary;
}

function isDirectMain(metaUrl) {
  const entry = process.argv[1];
  if (typeof entry !== 'string' || entry.length === 0) return false;
  let scriptPath = fileURLToPath(metaUrl);
  let argvPath = path.resolve(entry);
  try {
    scriptPath = realpathSync(scriptPath);
  } catch {
    // fall back to unresolved path
  }
  try {
    argvPath = realpathSync(argvPath);
  } catch {
    // fall back to unresolved path
  }
  if (process.platform === 'win32') {
    return scriptPath.toLowerCase() === argvPath.toLowerCase();
  }
  return scriptPath === argvPath;
}

if (isDirectMain(import.meta.url)) {
  runCoverBenchmark();
}
