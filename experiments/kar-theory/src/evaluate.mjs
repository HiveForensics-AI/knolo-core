import { types as NODE_UTIL_TYPES } from 'node:util';
import {
  bitCount,
  coverageOfIds,
  minimumFeasibleSize,
  selectGreedy,
  selectOracle,
} from './selector.mjs';

export const BUDGETS = Object.freeze([2, 3, 4, 5, 8, 10]);
export const DEPTHS = Object.freeze([10, 20, 50, 100]);

const EPS = 1e-9;
const MAP_GET = Map.prototype.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(Map.prototype, 'size').get;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NON_EXOTIC_CACHE = new WeakSet();
const REGISTRY_TOKEN = {};

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;

const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES = (() => {
  const probes = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  const resolvedNames = [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ];
  for (const name of resolvedNames) {
    const ctor = Intl[name];
    const fn = ctor?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn);
  }
  if (typeof Intl.Locale === 'function') {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      Intl.Locale.prototype,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const sampleMakers = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ];
  for (const make of sampleMakers) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {}
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS = (() => {
  const getters = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {}
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {}
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS = Object.freeze(
  [
    'isNativeError',
    'isDate',
    'isRegExp',
    'isMap',
    'isSet',
    'isWeakMap',
    'isWeakSet',
    'isPromise',
    'isAnyArrayBuffer',
    'isArrayBufferView',
    'isArgumentsObject',
    'isBoxedPrimitive',
    'isGeneratorObject',
    'isMapIterator',
    'isSetIterator',
    'isModuleNamespaceObject',
    'isExternal',
    'isCryptoKey',
    'isKeyObject',
  ]
    .map((name) => NODE_UTIL_TYPES?.[name])
    .filter((fn) => typeof fn === 'function')
);

const UNCONDITIONAL_CALL_PROBES = Object.freeze(
  [
    WEAK_REF_DEREF,
    URL_HREF_GET,
    URL_SEARCH_PARAMS_TO_STRING,
    DOM_EXCEPTION_NAME_GET,
    ABORT_CONTROLLER_SIGNAL_GET,
    ABORT_SIGNAL_ABORTED_GET,
    EVENT_TYPE_GET,
    READABLE_STREAM_LOCKED_GET,
    WRITABLE_STREAM_LOCKED_GET,
    TRANSFORM_STREAM_READABLE_GET,
    BLOB_SIZE_GET,
    TEXT_ENCODER_ENCODING_GET,
    TEXT_DECODER_ENCODING_GET,
    ARRAY_ITER_NEXT,
    STRING_ITER_NEXT,
    REGEXP_ITER_NEXT,
    GENERATOR_RETURN,
    ...INTL_BRAND_PROBES,
    ...HEADERS_BRAND_GETTERS,
  ].filter((fn) => typeof fn === 'function')
);

function withSuppressedStackTrace(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? desc.value : undefined;
  if (canAdjust) {
    Error.stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust) {
      Error.stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value) {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i](value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i])) return true;
    } catch {
      return true;
    }
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < UNCONDITIONAL_CALL_PROBES.length; i += 1) {
      try {
        UNCONDITIONAL_CALL_PROBES[i].call(value);
        return true;
      } catch {}
    }
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        FINAL_REG_UNREGISTER.call(value, REGISTRY_TOKEN);
        return true;
      } catch {}
    }
    return false;
  });
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  let canCache = false;
  try {
    canCache =
      typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
      !NODE_UTIL_TYPES.isProxy(value);
  } catch {
    return false;
  }
  if (canCache && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (canCache) NON_EXOTIC_CACHE.add(value);
  return true;
}

function isPlainRecord(value) {
  return isPlainObject(value);
}

function ownProp(record, key) {
  if (!HAS_OWN.call(record, key)) return undefined;
  return record[key];
}

function assertPlainRecord(value, label) {
  if (!isPlainRecord(value)) {
    throw new TypeError(`${label} must be a plain object`);
  }
  return value;
}

function assertDenseArray(value, label) {
  let isArr;
  try {
    isArr = ARRAY_IS_ARRAY(value);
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
    throw new TypeError(`${label} length is unreadable`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length`);
  }
  const copy = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex;
    try {
      hasIndex = HAS_OWN.call(value, i);
    } catch {
      throw new TypeError(`${label} could not be inspected at index ${i}`);
    }
    if (!hasIndex) {
      throw new TypeError(`${label} must not be sparse at index ${i}`);
    }
    copy.push(value[i]);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} mutated during inspection`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} mutated during inspection`);
  }
  return copy;
}

function assertNonNegInt(value, label) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
  return value;
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number`);
  }
  return Object.is(value, -0) ? 0 : value;
}

function assertThreshold(value, label) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0) ||
    value < 0 ||
    value > 1
  ) {
    throw new RangeError(`${label} must be a finite number in [0, 1]`);
  }
  return value;
}

function assertRequired(instance) {
  assertPlainRecord(instance, 'instance');
  const required = ownProp(instance, 'required');
  assertPlainRecord(required, 'instance.required');
  assertDenseArray(ownProp(required, 'support'), 'instance.required.support');
  assertDenseArray(
    ownProp(required, 'opposition'),
    'instance.required.opposition'
  );
  assertDenseArray(
    ownProp(required, 'qualifiers'),
    'instance.required.qualifiers'
  );
  return required;
}

export function prepareCorpus(instance, tokenize, factMask) {
  assertPlainRecord(instance, 'instance');
  if (typeof tokenize !== 'function')
    throw new TypeError('tokenize must be a function');
  if (typeof factMask !== 'function')
    throw new TypeError('factMask must be a function');
  const passages = assertDenseArray(
    ownProp(instance, 'passages'),
    'instance.passages'
  );
  return passages.map((passage, blockId) => {
    assertPlainRecord(passage, `instance.passages[${blockId}]`);
    const text = ownProp(passage, 'text');
    if (typeof text !== 'string')
      throw new TypeError(
        `instance.passages[${blockId}].text must be a string`
      );
    const rawAuthority = ownProp(passage, 'authority');
    const authority =
      rawAuthority === undefined || rawAuthority === null
        ? 0
        : assertFiniteNumber(
            rawAuthority,
            `instance.passages[${blockId}].authority`
          );
    const rawTokens = assertDenseArray(
      tokenize(text),
      `tokenize(passages[${blockId}].text)`
    );
    const terms = new Set();
    for (let i = 0; i < rawTokens.length; i += 1) {
      const token = rawTokens[i];
      if (!isPlainRecord(token)) {
        throw new TypeError(`tokenize returned invalid token at index ${i}`);
      }
      const term = ownProp(token, 'term');
      if (typeof term !== 'string') {
        throw new TypeError(`tokenize returned invalid token at index ${i}`);
      }
      terms.add(term);
    }
    return {
      ...passage,
      blockId,
      authority,
      tokens: terms,
      mask: factMask(passage, instance),
    };
  });
}

export function alignRanking(items, ranked, docIds) {
  const itemList = assertDenseArray(items, 'items');
  const rankedList = assertDenseArray(ranked, 'ranked');
  const docIdList = assertDenseArray(docIds, 'docIds');
  const byId = new Map();
  for (let i = 0; i < itemList.length; i += 1) {
    const item = assertPlainRecord(itemList[i], `items[${i}]`);
    const id = ownProp(item, 'id');
    if (typeof id !== 'string')
      throw new TypeError(`items[${i}].id must be a string`);
    assertNonNegInt(ownProp(item, 'blockId'), `items[${i}].blockId`);
    byId.set(id, item);
  }
  const scored = rankedList.map((hit, index) => {
    assertPlainRecord(hit, `ranked[${index}]`);
    const blockId = assertNonNegInt(
      ownProp(hit, 'blockId'),
      `ranked[${index}].blockId`
    );
    const score = assertFiniteNumber(
      ownProp(hit, 'score'),
      `ranked[${index}].score`
    );
    const id = blockId < docIdList.length ? docIdList[blockId] : undefined;
    const item = typeof id === 'string' ? byId.get(id) : undefined;
    if (!item)
      throw new Error(
        `Ranked block ${blockId} has doc id ${String(id)} with no fixture passage`
      );
    return { ...item, score, blockId };
  });
  const seen = new Set(scored.map((item) => item.id));
  const rest = itemList
    .filter((item) => !seen.has(item.id))
    .map((item) => ({ ...item, score: 0 }))
    .sort((a, b) => a.blockId - b.blockId);
  return { scored, ceiling: scored.concat(rest) };
}

function limitsFor(instance, K, override = {}) {
  assertPlainRecord(override, 'override');
  const k = assertNonNegInt(K, 'K');
  const tauRaw = ownProp(override, 'tau') ?? ownProp(instance, 'tau') ?? 1;
  const gammaRaw =
    ownProp(override, 'gamma') ?? ownProp(instance, 'gamma') ?? 1;
  const qTauRaw = ownProp(override, 'qTau') ?? ownProp(instance, 'qTau') ?? 1;
  return {
    K: k,
    tau: assertThreshold(tauRaw, 'limits.tau'),
    gamma: assertThreshold(gammaRaw, 'limits.gamma'),
    qTau: assertThreshold(qTauRaw, 'limits.qTau'),
  };
}

function isDual(sc, oc, qc, instance, limits) {
  if (instance.required.support.length > 0 && !(sc >= limits.tau - EPS))
    return 0;
  if (instance.required.opposition.length > 0 && !(oc >= limits.gamma - EPS))
    return 0;
  if (instance.required.qualifiers.length > 0 && !(qc >= limits.qTau - EPS))
    return 0;
  return 1;
}

function zeroCoverage(instance) {
  return {
    sc: instance.required.support.length ? 0 : null,
    oc: instance.required.opposition.length ? 0 : null,
    qc: instance.required.qualifiers.length ? 0 : null,
  };
}

export function metricCell(selection, pool, instance, limits, mode) {
  assertPlainRecord(selection, 'selection');
  const poolList = assertDenseArray(pool, 'pool');
  assertRequired(instance);
  assertPlainRecord(limits, 'limits');
  if (mode !== 'kar' && mode !== 'baseline') {
    throw new RangeError(
      `mode must be "kar" or "baseline", got ${String(mode)}`
    );
  }
  const rawIds = ownProp(selection, 'ids');
  const ids =
    rawIds === undefined || rawIds === null
      ? []
      : assertDenseArray(rawIds, 'selection.ids');
  const zeros = zeroCoverage(instance);
  let sc = zeros.sc;
  let oc = zeros.oc;
  let qc = zeros.qc;
  let redundancy = 0;
  let sources = 0;
  let authority = 0;
  if (ids.length > 0) {
    const scored = coverageOfIds(ids, poolList, instance);
    sc = scored.sc;
    oc = scored.oc;
    qc = scored.qc;
    redundancy = scored.redundancy;
    sources = scored.sources;
    authority = scored.authority;
  }
  const dual = isDual(sc ?? 1, oc ?? 1, qc ?? 1, instance, limits);
  const statusProp = ownProp(selection, 'status');
  const abstained =
    mode === 'kar' ? statusProp !== 'SATISFIED' : ids.length === 0;
  const claimsSufficient = !abstained;
  const feasible = minimumFeasibleSize(poolList, instance, limits) !== null;
  const byId = new Map();
  for (let i = 0; i < poolList.length; i += 1) {
    const item = poolList[i];
    if (isPlainRecord(item)) {
      const itemId = ownProp(item, 'id');
      if (typeof itemId === 'string' && !byId.has(itemId)) {
        byId.set(itemId, item);
      }
    }
  }
  const selected = ids.map((id) => byId.get(id));
  const unrequested = selected.filter((item) => {
    if (!item) return false;
    const relation = ownProp(item, 'relation');
    if (relation === 'irrelevant') return true;
    if (instance.required.opposition.length === 0 && relation === 'contradict')
      return true;
    if (instance.required.qualifiers.length === 0 && relation === 'qualify')
      return true;
    return false;
  }).length;
  return {
    status: statusProp ?? (ids.length ? 'RETURNED' : 'EMPTY'),
    ids,
    size: ids.length,
    sc,
    oc,
    qc,
    dual,
    redundancy,
    sources,
    authority,
    claimsSufficient,
    falseSufficient: claimsSufficient && dual === 0,
    falseAbsence: abstained && feasible,
    unrequested,
    independent: selected.some(
      (item) => item && ownProp(item, 'sourceId') === 'regulator-memo'
    ),
  };
}

function topByScore(pool, K) {
  const k = assertNonNegInt(K, 'K');
  return pool
    .slice()
    .sort((a, b) => {
      const scoreDiff =
        assertFiniteNumber(b.score, 'score') -
        assertFiniteNumber(a.score, 'score');
      return (
        scoreDiff ||
        assertFiniteNumber(a.blockId, 'blockId') -
          assertFiniteNumber(b.blockId, 'blockId')
      );
    })
    .slice(0, k)
    .map((item) => item.id);
}

function mmrIds(pool, K, diversifyAndDedupe) {
  const k = assertNonNegInt(K, 'K');
  if (typeof diversifyAndDedupe !== 'function')
    throw new TypeError('diversifyAndDedupe must be a function');
  const hits = pool.map((item) => ({
    blockId: item.blockId,
    score: item.score,
    text: item.text,
    source: item.sourceId,
  }));
  const byBlockId = new Map(pool.map((entry) => [entry.blockId, entry]));
  return assertDenseArray(
    diversifyAndDedupe(hits, { k }),
    'diversifyAndDedupe result'
  ).map((hit, idx) => {
    assertPlainRecord(hit, `diversifyAndDedupe result[${idx}]`);
    const blockId = ownProp(hit, 'blockId');
    const item = byBlockId.get(blockId);
    if (!item) throw new Error(`MMR returned unknown block ${blockId}`);
    return item.id;
  });
}

function kar(kind, pool, instance, limits) {
  const selected =
    kind === 'oracle'
      ? selectOracle(pool, instance, limits)
      : selectGreedy(pool, instance, limits);
  return metricCell(selected, pool, instance, limits, 'kar');
}

function baseline(ids, pool, instance, limits) {
  return metricCell(
    { ids, status: ids.length ? 'RETURNED' : 'EMPTY' },
    pool,
    instance,
    limits,
    'baseline'
  );
}

export function unionByScore(pools) {
  const poolList = assertDenseArray(pools, 'pools');
  const map = new Map();
  for (let p = 0; p < poolList.length; p += 1) {
    const pool = assertDenseArray(poolList[p], `pools[${p}]`);
    for (let i = 0; i < pool.length; i += 1) {
      const item = assertPlainRecord(pool[i], `pools[${p}][${i}]`);
      const id = ownProp(item, 'id');
      if (typeof id !== 'string')
        throw new TypeError(`pools[${p}][${i}].id must be a string`);
      const score = assertFiniteNumber(
        ownProp(item, 'score'),
        `pools[${p}][${i}].score`
      );
      const blockId = assertFiniteNumber(
        ownProp(item, 'blockId'),
        `pools[${p}][${i}].blockId`
      );
      const existing = map.get(id);
      if (
        !existing ||
        score > existing.score ||
        (score === existing.score && blockId < existing.blockId)
      ) {
        map.set(id, item);
      }
    }
  }
  return [...map.values()].sort(
    (a, b) => b.score - a.score || a.blockId - b.blockId
  );
}

export function poolRecall(pool, instance) {
  const poolList = assertDenseArray(pool, 'pool');
  assertRequired(instance);
  if (poolList.length === 0) {
    const zeros = zeroCoverage(instance);
    return { support: zeros.sc, opposition: zeros.oc, qualifier: zeros.qc };
  }
  const covered = coverageOfIds(
    poolList.map((item) => item.id),
    poolList,
    instance
  );
  return { support: covered.sc, opposition: covered.oc, qualifier: covered.qc };
}

export function oppositionRanks(scored, instance) {
  const scoredList = assertDenseArray(scored, 'scored');
  const required = assertRequired(instance);
  const count = required.opposition.length;
  if (count === 0) return { first: null, full: null };
  let mask = 0;
  let first = null;
  let full = null;
  for (let index = 0; index < scoredList.length; index += 1) {
    const item = assertPlainRecord(scoredList[index], `scored[${index}]`);
    const itemMask = assertPlainRecord(
      ownProp(item, 'mask'),
      `scored[${index}].mask`
    );
    const oppBits = assertNonNegInt(
      ownProp(itemMask, 'o'),
      `scored[${index}].mask.o`
    );
    if (oppBits !== 0 && first === null) first = index + 1;
    mask |= oppBits;
    if (full === null && bitCount(mask) === count) full = index + 1;
  }
  return { first, full };
}

export function ndcgAtK(idsInRankOrder, pool, K) {
  const rankedIds = assertDenseArray(idsInRankOrder, 'idsInRankOrder');
  const poolList = assertDenseArray(pool, 'pool');
  const k = assertNonNegInt(K, 'K');
  if (k === 0) return null;
  const gainOf = new Map();
  for (let i = 0; i < poolList.length; i += 1) {
    const item = assertPlainRecord(poolList[i], `pool[${i}]`);
    const id = ownProp(item, 'id');
    if (typeof id !== 'string')
      throw new TypeError(`pool[${i}].id must be a string`);
    const mask = assertPlainRecord(ownProp(item, 'mask'), `pool[${i}].mask`);
    const s = assertNonNegInt(ownProp(mask, 's'), `pool[${i}].mask.s`);
    const o = assertNonNegInt(ownProp(mask, 'o'), `pool[${i}].mask.o`);
    const q = assertNonNegInt(ownProp(mask, 'q'), `pool[${i}].mask.q`);
    gainOf.set(id, bitCount(s) + bitCount(o) + bitCount(q));
  }
  const gains = [...gainOf.values()].sort((a, b) => b - a).slice(0, k);
  const ideal = dcg(gains);
  if (ideal === 0) return null;
  const actual = dcg(rankedIds.slice(0, k).map((id) => gainOf.get(id) ?? 0));
  return actual / ideal;
}

function dcg(gains) {
  let sum = 0;
  for (let index = 0; index < gains.length; index += 1)
    sum += gains[index] / Math.log2(index + 2);
  return sum;
}

export function evaluatePrepared(
  instance,
  scored,
  ceiling,
  counterScored,
  qualifierScored,
  productionHitsByK,
  diversifyAndDedupe
) {
  assertRequired(instance);
  const scoredList = assertDenseArray(scored, 'scored');
  const ceilingList = assertDenseArray(ceiling, 'ceiling');
  const counterList = assertDenseArray(counterScored, 'counterScored');
  const qualifierList = assertDenseArray(qualifierScored, 'qualifierScored');
  try {
    MAP_SIZE_GET.call(productionHitsByK);
  } catch {
    throw new TypeError('productionHitsByK must be a Map');
  }
  if (typeof diversifyAndDedupe !== 'function') {
    throw new TypeError('diversifyAndDedupe must be a function');
  }
  const ceilingByBlockId = new Map();
  for (let i = 0; i < ceilingList.length; i += 1) {
    const entry = assertPlainRecord(ceilingList[i], `ceiling[${i}]`);
    const blockId = assertNonNegInt(
      ownProp(entry, 'blockId'),
      `ceiling[${i}].blockId`
    );
    ceilingByBlockId.set(blockId, entry);
  }
  const byK = {};
  for (const K of BUDGETS) {
    const limits = limitsFor(instance, K);
    const production = assertDenseArray(
      MAP_GET.call(productionHitsByK, K) ?? [],
      `productionHitsByK.get(${K})`
    );
    const productionIds = production.map((hit, idx) => {
      assertPlainRecord(hit, `productionHitsByK.get(${K})[${idx}]`);
      const blockId = ownProp(hit, 'blockId');
      const item = ceilingByBlockId.get(blockId);
      if (!item)
        throw new Error(
          `Production hit ${blockId} missing from ceiling on ${instance.id}`
        );
      return item.id;
    });
    byK[K] = {
      B0: baseline(topByScore(scoredList, K), scoredList, instance, limits),
      B1: baseline(productionIds, ceilingList, instance, limits),
      B1pool:
        K === 5
          ? baseline(
              mmrIds(ceilingList, K, diversifyAndDedupe),
              ceilingList,
              instance,
              limits
            )
          : null,
      ORACLE: kar('oracle', ceilingList, instance, limits),
      GREEDY: kar('greedy', ceilingList, instance, limits),
    };
    byK[K].B0.ndcg = ndcgAtK(byK[K].B0.ids, ceilingList, K);
    byK[K].ORACLE.ndcg = ndcgAtK(byK[K].ORACLE.ids, ceilingList, K);
  }

  const lexical = {};
  const dual = {};
  for (const depth of DEPTHS) {
    const queryPool = scoredList.slice(0, depth);
    const united = unionByScore([queryPool, counterList.slice(0, depth)]);
    lexical[depth] = {};
    dual[depth] = {};
    for (const K of BUDGETS) {
      const limits = limitsFor(instance, K);
      lexical[depth][K] = {
        ORACLE: kar('oracle', queryPool, instance, limits),
        GREEDY: kar('greedy', queryPool, instance, limits),
      };
      dual[depth][K] = {
        ORACLE: kar('oracle', united, instance, limits),
        GREEDY: kar('greedy', united, instance, limits),
        TOPK: baseline(topByScore(united, K), united, instance, limits),
      };
    }
  }

  const probePool = unionByScore([
    scoredList.slice(0, 50),
    counterList.slice(0, 50),
    qualifierList.slice(0, 50),
  ]);
  const qualifierProbe = {};
  for (const K of BUDGETS)
    qualifierProbe[K] = kar(
      'oracle',
      probePool,
      instance,
      limitsFor(instance, K)
    );

  const candidateRecall = {};
  const counterRecall = {};
  for (const depth of DEPTHS) {
    candidateRecall[depth] = poolRecall(scoredList.slice(0, depth), instance);
    counterRecall[depth] = poolRecall(
      unionByScore([scoredList.slice(0, depth), counterList.slice(0, depth)]),
      instance
    );
  }

  return {
    byK,
    lexical,
    dual,
    qualifierProbe,
    candidateRecall,
    counterRecall,
    ranks: oppositionRanks(scoredList, instance),
    counterRanks: oppositionRanks(
      unionByScore([scoredList, counterList]),
      instance
    ),
    corpusSize: assertDenseArray(
      ownProp(instance, 'passages'),
      'instance.passages'
    ).length,
    scoredCount: scoredList.length,
  };
}

export function sensitivityOracle(ceiling, instance, K, tau, gamma) {
  const ceilingList = assertDenseArray(ceiling, 'ceiling');
  assertRequired(instance);
  const k = assertNonNegInt(K, 'K');
  const validTau = assertThreshold(tau, 'tau');
  const validGamma = assertThreshold(gamma, 'gamma');
  const limits = { K: k, tau: validTau, gamma: validGamma, qTau: validGamma };
  return kar('oracle', ceilingList, instance, limits);
}
