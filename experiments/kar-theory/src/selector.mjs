/**
 * Experiment-only KAR set selectors.
 *
 * KAR-ORACLE is an exact lexicographic set selector over ground-truth
 * fixture labels. KAR-GREEDY is a deterministic marginal-gain approximation.
 * Neither is a production ranker. There is no multiplicative score.
 */

import { types as UTIL_TYPES } from 'node:util';

const IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NOOP = () => {};
const PROBE_TOKEN = {};
const MAX_ARRAY_LENGTH = 1_000_000;

function isArraySafe(value) {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    return false;
  }
}

function ownProp(obj, key) {
  try {
    if (!REFLECT_APPLY(HAS_OWN, obj, [key])) return undefined;
    return obj[key];
  } catch {
    return undefined;
  }
}

function snapshotDenseArray(value, message) {
  if (!isArraySafe(value)) {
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
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new RangeError(`${message} (invalid array length).`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwnSafe(value, i)) {
      throw new TypeError(`${message} (sparse array).`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(message);
    }
    out.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(message);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${message} (array mutated during read).`);
  }
  return out;
}

const BRAND_SYMBOLS = (() => {
  const set = new Set();
  const factories = [
    () => typeof EventTarget === 'function' && new EventTarget(),
    () => typeof AbortController === 'function' && new AbortController(),
    () => typeof AbortController === 'function' && new AbortController().signal,
    () => typeof Headers === 'function' && new Headers(),
    () => typeof FormData === 'function' && new FormData(),
    () => typeof Response === 'function' && new Response(),
    () => typeof Request === 'function' && new Request('https://example.com'),
    () => typeof Event === 'function' && new Event('x'),
    () => typeof Blob === 'function' && new Blob([]),
    () => typeof ReadableStream === 'function' && new ReadableStream(),
    () => typeof WritableStream === 'function' && new WritableStream(),
    () => typeof TransformStream === 'function' && new TransformStream(),
    () => typeof TextEncoder === 'function' && new TextEncoder(),
    () => typeof TextDecoder === 'function' && new TextDecoder(),
    () => typeof URL === 'function' && new URL('https://example.com'),
    () => typeof URLSearchParams === 'function' && new URLSearchParams(),
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          set.add(sym);
        }
      }
    } catch {}
  }
  return [...set];
})();

function getProtoGetter(ctor, prop) {
  try {
    return typeof ctor === 'function'
      ? Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get
      : undefined;
  } catch {
    return undefined;
  }
}

function getProtoMethod(ctor, prop) {
  try {
    const fn = typeof ctor === 'function' ? ctor.prototype?.[prop] : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

const EXOTIC_PROBES = (() => {
  const probes = [
    [
      getProtoMethod(
        typeof WeakRef === 'function' ? WeakRef : undefined,
        'deref'
      ),
      [],
    ],
    [
      getProtoMethod(
        typeof FinalizationRegistry === 'function'
          ? FinalizationRegistry
          : undefined,
        'unregister'
      ),
      [PROBE_TOKEN],
    ],
    [getProtoGetter(typeof URL === 'function' ? URL : undefined, 'href'), []],
    [
      getProtoMethod(
        typeof URLSearchParams === 'function' ? URLSearchParams : undefined,
        'has'
      ),
      [''],
    ],
    [
      getProtoGetter(typeof Event === 'function' ? Event : undefined, 'type'),
      [],
    ],
    [
      getProtoMethod(
        typeof EventTarget === 'function' ? EventTarget : undefined,
        'removeEventListener'
      ),
      ['__knolo_probe__', NOOP],
    ],
    [
      getProtoGetter(
        typeof AbortController === 'function' ? AbortController : undefined,
        'signal'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof AbortSignal === 'function' ? AbortSignal : undefined,
        'aborted'
      ),
      [],
    ],
    [getProtoGetter(typeof Blob === 'function' ? Blob : undefined, 'size'), []],
    [
      getProtoGetter(
        typeof TextEncoder === 'function' ? TextEncoder : undefined,
        'encoding'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof TextDecoder === 'function' ? TextDecoder : undefined,
        'encoding'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof ReadableStream === 'function' ? ReadableStream : undefined,
        'locked'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof WritableStream === 'function' ? WritableStream : undefined,
        'locked'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof TransformStream === 'function' ? TransformStream : undefined,
        'readable'
      ),
      [],
    ],
    [
      getProtoMethod(
        typeof Headers === 'function' ? Headers : undefined,
        'has'
      ),
      ['x'],
    ],
    [
      getProtoMethod(
        typeof FormData === 'function' ? FormData : undefined,
        'has'
      ),
      ['x'],
    ],
    [
      getProtoGetter(
        typeof Response === 'function' ? Response : undefined,
        'status'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof Request === 'function' ? Request : undefined,
        'url'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof DOMException === 'function' ? DOMException : undefined,
        'name'
      ),
      [],
    ],
    [getProtoMethod(Intl?.DateTimeFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.NumberFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.Collator, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.PluralRules, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.RelativeTimeFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.ListFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.Segmenter, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.DisplayNames, 'resolvedOptions'), []],
    [getProtoGetter(Intl?.Locale, 'baseName'), []],
    [
      (() => {
        try {
          return OBJ_GET_PROTO([][Symbol.iterator]()).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return OBJ_GET_PROTO(''[Symbol.iterator]()).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return OBJ_GET_PROTO('a'.matchAll(/a/g)).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
  ];
  if (typeof Headers === 'function') {
    try {
      for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
        const getter = Object.getOwnPropertyDescriptor(
          Headers.prototype,
          sym
        )?.get;
        if (typeof getter === 'function') {
          let throwsOnPlain = false;
          try {
            REFLECT_APPLY(getter, {}, []);
          } catch {
            throwsOnPlain = true;
          }
          if (throwsOnPlain) probes.push([getter, []]);
        }
      }
    } catch {}
  }
  return probes.filter(([fn]) => typeof fn === 'function');
})();

const CLEARED_PLAIN_OBJECTS = new WeakSet();

function hasExoticBrand(value) {
  if (
    UTIL_TYPES.isNativeError(value) ||
    UTIL_TYPES.isDate(value) ||
    UTIL_TYPES.isMap(value) ||
    UTIL_TYPES.isSet(value) ||
    UTIL_TYPES.isRegExp(value) ||
    UTIL_TYPES.isPromise(value) ||
    UTIL_TYPES.isWeakMap(value) ||
    UTIL_TYPES.isWeakSet(value) ||
    UTIL_TYPES.isBoxedPrimitive(value) ||
    UTIL_TYPES.isArrayBuffer(value) ||
    UTIL_TYPES.isSharedArrayBuffer(value) ||
    UTIL_TYPES.isDataView(value) ||
    UTIL_TYPES.isTypedArray(value) ||
    UTIL_TYPES.isArgumentsObject(value) ||
    UTIL_TYPES.isGeneratorObject(value) ||
    UTIL_TYPES.isMapIterator(value) ||
    UTIL_TYPES.isSetIterator(value) ||
    UTIL_TYPES.isModuleNamespaceObject(value) ||
    UTIL_TYPES.isExternal(value) ||
    (typeof UTIL_TYPES.isKeyObject === 'function' &&
      UTIL_TYPES.isKeyObject(value)) ||
    (typeof UTIL_TYPES.isCryptoKey === 'function' &&
      UTIL_TYPES.isCryptoKey(value))
  ) {
    return true;
  }
  for (let i = 0; i < BRAND_SYMBOLS.length; i += 1) {
    if (REFLECT_APPLY(HAS_OWN, value, [BRAND_SYMBOLS[i]])) return true;
  }
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canSuppress = Boolean(desc && desc.writable);
  const prevLimit = canSuppress ? Error.stackTraceLimit : undefined;
  if (canSuppress) Error.stackTraceLimit = 0;
  try {
    for (let i = 0; i < EXOTIC_PROBES.length; i += 1) {
      const [fn, args] = EXOTIC_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {}
    }
  } finally {
    if (canSuppress) Error.stackTraceLimit = prevLimit;
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    const isProxy = UTIL_TYPES.isProxy(value);
    if (!isProxy && CLEARED_PLAIN_OBJECTS.has(value)) return true;
    if (hasExoticBrand(value)) return false;
    if (!isProxy) CLEARED_PLAIN_OBJECTS.add(value);
    return true;
  } catch {
    return false;
  }
}

export const ORACLE_VERSION = 'KAR-ORACLE-exp1';
export const GREEDY_VERSION = 'KAR-GREEDY-exp1';

const EPS = 1e-9;

export function bitCount(n) {
  let c = 0;
  let x = n >>> 0;
  while (x) {
    x &= x - 1;
    c += 1;
  }
  return c;
}

export function maskOf(facts, required) {
  const reqSnap = snapshotDenseArray(
    required,
    'maskOf requires an array of required facts'
  );
  if (reqSnap.length > 31) {
    throw new RangeError(
      `maskOf supports at most 31 required facts; got ${reqSnap.length}`
    );
  }
  let mask = 0;
  if (facts === null || facts === undefined || reqSnap.length === 0) return 0;
  let factList;
  if (isArraySafe(facts)) {
    factList = snapshotDenseArray(facts, 'maskOf facts');
  } else {
    try {
      factList = [...facts];
    } catch {
      throw new TypeError('maskOf facts must be iterable');
    }
  }
  for (const fact of factList) {
    const index = reqSnap.indexOf(fact);
    if (index >= 0) mask |= 1 << index;
  }
  return mask;
}

export function isApplicable(passage, instance) {
  if (!isPlainObject(passage) || !isPlainObject(instance)) return false;
  if (ownProp(passage, 'unauthorized')) return false;
  const minAuthority = ownProp(instance, 'minAuthority');
  if (minAuthority !== undefined && minAuthority !== null) {
    if (typeof minAuthority !== 'number' || !Number.isFinite(minAuthority)) {
      return false;
    }
    const rawAuthority = ownProp(passage, 'authority');
    const authority =
      rawAuthority === undefined || rawAuthority === null ? 0 : rawAuthority;
    if (
      typeof authority !== 'number' ||
      !Number.isFinite(authority) ||
      authority < minAuthority
    ) {
      return false;
    }
  }
  const validFrom = ownProp(passage, 'validFrom');
  const validTo = ownProp(passage, 'validTo');
  const hasFrom =
    validFrom !== undefined && validFrom !== null && validFrom !== '';
  const hasTo = validTo !== undefined && validTo !== null && validTo !== '';
  if (hasFrom || hasTo) {
    if (hasFrom && typeof validFrom !== 'string') return false;
    if (hasTo && typeof validTo !== 'string') return false;
    const asOf = ownProp(instance, 'asOf');
    if (typeof asOf !== 'string' || !asOf) return false;
    if (hasFrom && asOf < validFrom) return false;
    if (hasTo && asOf >= validTo) return false;
  }
  return true;
}

export function factMask(passage, instance) {
  const applicable = isApplicable(passage, instance);
  if (!applicable) return { s: 0, o: 0, q: 0, applicable: false };
  const support =
    passage.relation === 'support'
      ? maskOf(passage.facts, instance.required.support)
      : 0;
  const opposition =
    passage.relation === 'contradict'
      ? maskOf(passage.facts, instance.required.opposition)
      : 0;
  const qualifier =
    passage.relation === 'qualify'
      ? maskOf(passage.facts, instance.required.qualifiers)
      : 0;
  return { s: support, o: opposition, q: qualifier, applicable: true };
}

export function tokenJaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const token of a) if (b.has(token)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Mean pairwise token-set Jaccard. A set of size 0 or 1 has redundancy 0. */
export function redundancy(items) {
  if (items.length < 2) return 0;
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      sum += tokenJaccard(items[i].tokens, items[j].tokens);
      pairs += 1;
    }
  }
  return pairs === 0 ? 0 : sum / pairs;
}

function coverageRatio(mask, count) {
  if (count === 0) return 1;
  return bitCount(mask) / count;
}

function meetsThresholds(sc, oc, qc, instance, tau, gamma, qTau) {
  if (instance.required.support.length > 0 && sc < tau - EPS) return false;
  if (instance.required.opposition.length > 0 && oc < gamma - EPS) return false;
  if (instance.required.qualifiers.length > 0 && qc < qTau - EPS) return false;
  return true;
}

function publicCoverage(ratio, count) {
  return count === 0 ? null : ratio;
}

function emptyResult(instance) {
  return {
    status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
    ids: [],
    size: 0,
    sc: publicCoverage(0, instance.required.support.length),
    oc: publicCoverage(0, instance.required.opposition.length),
    qc: publicCoverage(0, instance.required.qualifiers.length),
    redundancy: 0,
    ineligible: 0,
    authority: 0,
    sources: 0,
    idKey: '',
  };
}

/**
 * Lexicographic comparison. Higher coverage wins before smaller size.
 * Returns a positive number when `a` is better than `b`.
 */
function compareSolutions(a, b) {
  const numeric = [
    [a._oc, b._oc],
    [a._sc, b._sc],
    [a._qc, b._qc],
    [-a.ineligible, -b.ineligible],
    [-a.size, -b.size],
    [-a.redundancy, -b.redundancy],
    [a.authority, b.authority],
  ];
  for (const [left, right] of numeric) {
    if (left > right + EPS) return 1;
    if (left < right - EPS) return -1;
  }
  if (a.idKey < b.idKey) return 1;
  if (a.idKey > b.idKey) return -1;
  return 0;
}

function unionMasks(items) {
  let s = 0;
  let o = 0;
  let q = 0;
  let ineligible = 0;
  let authority = 0;
  for (const item of items) {
    s |= item.mask.s;
    o |= item.mask.o;
    q |= item.mask.q;
    if (!item.mask.applicable) ineligible += 1;
    authority += item.authority ?? 0;
  }
  return { s, o, q, ineligible, authority };
}

function solutionFrom(items, instance) {
  const counts = frontierCounts(instance);
  const union = unionMasks(items);
  const sc = coverageRatio(union.s, counts.nS);
  const oc = coverageRatio(union.o, counts.nO);
  const qc = coverageRatio(union.q, counts.nQ);
  const ids = items.map((item) => item.id).sort();
  return {
    status: 'SATISFIED',
    ids,
    size: items.length,
    sc: publicCoverage(sc, counts.nS),
    oc: publicCoverage(oc, counts.nO),
    qc: publicCoverage(qc, counts.nQ),
    _sc: sc,
    _oc: oc,
    _qc: qc,
    redundancy: redundancy(items),
    ineligible: union.ineligible,
    authority: union.authority,
    sources: new Set(items.map((item) => item.sourceId)).size,
    idKey: ids.join('\n'),
  };
}

function frontierCounts(instance) {
  return {
    nS: instance.required.support.length,
    nO: instance.required.opposition.length,
    nQ: instance.required.qualifiers.length,
  };
}

function groupsOf(items) {
  const groups = new Map();
  for (const item of items) {
    if ((item.mask.s | item.mask.o | item.mask.q) === 0) continue;
    const key = `${item.mask.s}:${item.mask.o}:${item.mask.q}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const list = [...groups.values()].map((group) =>
    group.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  );
  list.sort((a, b) => (a[0].id < b[0].id ? -1 : a[0].id > b[0].id ? 1 : 0));
  return list;
}

/**
 * Exact feasibility check independent of the lexicographic walk.
 * Minimum size to reach each fact-mask, using at most one document per mask.
 * Two documents with the same mask cannot both belong to a minimum cover.
 */
export function minimumFeasibleSize(items, instance, limits) {
  const tau = limits.tau ?? 1;
  const gamma = limits.gamma ?? 1;
  const qTau = limits.qTau ?? 1;
  const K = limits.K;
  const counts = frontierCounts(instance);
  const groups = groupsOf(items);
  let best = new Map([['0:0:0', 0]]);
  for (const group of groups) {
    const mask = group[0].mask;
    const snapshot = [...best.entries()];
    for (const [key, size] of snapshot) {
      if (size + 1 > K) continue;
      const [s, o, q] = key.split(':').map(Number);
      const nextKey = `${s | mask.s}:${o | mask.o}:${q | mask.q}`;
      const nextSize = size + 1;
      const previous = best.get(nextKey);
      if (previous === undefined || nextSize < previous)
        best.set(nextKey, nextSize);
    }
  }
  let min = null;
  for (const [key, size] of best) {
    const [s, o, q] = key.split(':').map(Number);
    const sc = coverageRatio(s, counts.nS);
    const oc = coverageRatio(o, counts.nO);
    const qc = coverageRatio(q, counts.nQ);
    if (!meetsThresholds(sc, oc, qc, instance, tau, gamma, qTau)) continue;
    if (min === null || size < min) min = size;
  }
  return min;
}

/**
 * KAR-ORACLE. Among sets of size <= K that meet the coverage floors, prefer
 * higher opposition, support, and qualifier coverage, then fewer inapplicable
 * documents, then smaller size, then lower token-Jaccard redundancy, then
 * higher total authority, then the lexicographically smaller sorted id list.
 */
export function selectOracle(items, instance, limits) {
  const tau = limits.tau ?? 1;
  const gamma = limits.gamma ?? 1;
  const qTau = limits.qTau ?? 1;
  const K = limits.K;
  const counts = frontierCounts(instance);
  const groups = groupsOf(items);
  let best = null;
  let visits = 0;
  const visitCap = limits.visitCap ?? 2_000_000;

  function consider(chosen) {
    if (chosen.length > K) return;
    const union = unionMasks(chosen);
    const sc = coverageRatio(union.s, counts.nS);
    const oc = coverageRatio(union.o, counts.nO);
    const qc = coverageRatio(union.q, counts.nQ);
    if (!meetsThresholds(sc, oc, qc, instance, tau, gamma, qTau)) return;
    const candidate = solutionFrom(chosen, instance);
    if (!best || compareSolutions(candidate, best) > 0) best = candidate;
  }

  function optimisticCanBeat(groupIndex, chosen) {
    if (!best) return true;
    const union = unionMasks(chosen);
    let { s, o, q } = union;
    let authority = union.authority;
    for (let index = groupIndex; index < groups.length; index += 1) {
      const sample = groups[index][0].mask;
      s |= sample.s;
      o |= sample.o;
      q |= sample.q;
      let maxAuthority = 0;
      for (const item of groups[index])
        maxAuthority = Math.max(maxAuthority, item.authority ?? 0);
      authority += maxAuthority;
    }
    const optimistic = {
      _sc: coverageRatio(s, counts.nS),
      _oc: coverageRatio(o, counts.nO),
      _qc: coverageRatio(q, counts.nQ),
      ineligible: union.ineligible,
      size: chosen.length,
      redundancy: 0,
      authority,
      idKey: '',
    };
    return compareSolutions(optimistic, best) >= 0;
  }

  function walk(groupIndex, chosen) {
    visits += 1;
    if (visits > visitCap) {
      throw new Error(`KAR-ORACLE exceeded ${visitCap} visits`);
    }
    if (!optimisticCanBeat(groupIndex, chosen)) return;
    if (groupIndex === groups.length) {
      consider(chosen);
      return;
    }
    walk(groupIndex + 1, chosen);
    if (chosen.length >= K) return;
    for (const item of groups[groupIndex]) {
      chosen.push(item);
      walk(groupIndex + 1, chosen);
      chosen.pop();
    }
  }

  walk(0, []);
  const feasibleSize = minimumFeasibleSize(items, instance, {
    K,
    tau,
    gamma,
    qTau,
  });
  const satisfied = best !== null;
  if (satisfied !== (feasibleSize !== null)) {
    throw new Error(
      `KAR-ORACLE feasibility disagreed with the mask DP (oracle=${satisfied}, dp=${feasibleSize})`
    );
  }
  if (!best) {
    return {
      ...emptyResult(instance),
      visits,
      version: ORACLE_VERSION,
      feasibleSize: null,
    };
  }
  if (best.size > K) throw new Error('KAR-ORACLE returned a set larger than K');
  return { ...best, visits, version: ORACLE_VERSION, feasibleSize };
}

function gainBits(chosen, item, field) {
  let have = 0;
  for (const current of chosen) have |= current.mask[field];
  return bitCount((have ^ (have | item.mask[field])) >>> 0);
}

function betterGain(next, nextId, current, currentId) {
  for (let i = 0; i < next.length; i += 1) {
    if (next[i] > current[i] + EPS) return true;
    if (next[i] < current[i] - EPS) return false;
  }
  return nextId < currentId;
}

/**
 * KAR-GREEDY. Repeatedly add the candidate with the largest unmet
 * opposition, then support, then qualifier gain. Ties break on applicability,
 * lower redundancy, higher authority, then id. Stops when no required fact
 * remains or the budget is exhausted. Abstains when the floors are unmet.
 */
export function selectGreedy(items, instance, limits) {
  const tau = limits.tau ?? 1;
  const gamma = limits.gamma ?? 1;
  const qTau = limits.qTau ?? 1;
  const K = limits.K;
  const chosen = [];
  while (chosen.length < K) {
    let best = null;
    let bestKey = null;
    for (const item of items) {
      if (chosen.includes(item)) continue;
      const gainO = gainBits(chosen, item, 'o');
      const gainS = gainBits(chosen, item, 's');
      const gainQ = gainBits(chosen, item, 'q');
      if (gainO + gainS + gainQ === 0) continue;
      const trial = chosen.concat([item]);
      const key = [
        gainO,
        gainS,
        gainQ,
        item.mask.applicable ? 1 : 0,
        -redundancy(trial),
        item.authority ?? 0,
      ];
      if (!best || betterGain(key, item.id, bestKey, best.id)) {
        best = item;
        bestKey = key;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  if (chosen.length === 0)
    return {
      ...emptyResult(instance),
      version: GREEDY_VERSION,
      partialIds: [],
    };
  const scored = solutionFrom(chosen, instance);
  if (
    !meetsThresholds(
      scored._sc,
      scored._oc,
      scored._qc,
      instance,
      tau,
      gamma,
      qTau
    )
  ) {
    return {
      ...emptyResult(instance),
      version: GREEDY_VERSION,
      partialIds: scored.ids,
      partialSc: scored.sc,
      partialOc: scored.oc,
      partialQc: scored.qc,
    };
  }
  return { ...scored, version: GREEDY_VERSION, partialIds: scored.ids };
}

export function coverageOfIds(ids, items, instance) {
  const chosen = [];
  const wanted = new Set(ids);
  for (const item of items) if (wanted.has(item.id)) chosen.push(item);
  if (chosen.length !== wanted.size) {
    throw new Error('coverageOfIds missing a selected id');
  }
  return solutionFrom(chosen, instance);
}

function item(id, relation, facts, textTokens, extra = {}) {
  const passage = {
    id,
    sourceId: extra.sourceId ?? id,
    relation,
    facts,
    authority: extra.authority ?? 1,
    unauthorized: extra.unauthorized ?? false,
    validFrom: extra.validFrom,
    validTo: extra.validTo,
    text: extra.text ?? id,
  };
  const tokens = new Set(textTokens);
  return { ...passage, mask: factMask(passage, extra.instance), tokens };
}

export function selfTestSelectors() {
  const instance = {
    asOf: '2024-06-15',
    minAuthority: null,
    required: { support: ['s1', 's2'], opposition: ['o1'], qualifiers: [] },
  };
  const supportAll = item(
    'a-cover',
    'support',
    ['s1', 's2'],
    ['alpha', 'policy'],
    { instance, text: 'alpha policy' }
  );
  const supportPart = item(
    'b-part',
    'support',
    ['s1'],
    ['alpha', 'policy', 'repeat'],
    { instance }
  );
  const oppose = item('c-opp', 'contradict', ['o1'], ['beta', 'limit'], {
    instance,
    text: 'beta limit',
  });
  const noise = item('d-noise', 'irrelevant', [], ['warehouse'], { instance });
  supportAll.mask = factMask(supportAll, instance);
  supportPart.mask = factMask(supportPart, instance);
  oppose.mask = factMask(oppose, instance);
  noise.mask = factMask(noise, instance);
  const pool = [supportPart, supportAll, oppose, noise];
  const picked = selectOracle(pool, instance, { K: 2 });
  if (picked.ids.join(',') !== 'a-cover,c-opp') {
    throw new Error(`oracle min-set self-test failed: ${picked.ids.join(',')}`);
  }

  const low = item(
    'red-low',
    'support',
    ['s1', 's2'],
    ['xylophone', 'quartet'],
    { instance }
  );
  const high = item(
    'red-high',
    'support',
    ['s1', 's2'],
    ['beta', 'limit', 'shared'],
    { instance }
  );
  low.mask = factMask(low, instance);
  high.mask = factMask(high, instance);
  const redundant = selectOracle([low, high, oppose], instance, { K: 2 });
  if (
    !redundant.ids.includes('red-low') ||
    redundant.ids.includes('red-high')
  ) {
    throw new Error(`redundancy self-test failed: ${redundant.ids.join(',')}`);
  }

  const weak = item('auth-weak', 'support', ['s1', 's2'], ['same', 'text'], {
    instance,
    authority: 1,
  });
  const strong = item(
    'auth-strong',
    'support',
    ['s1', 's2'],
    ['same', 'text'],
    { instance, authority: 9 }
  );
  weak.mask = factMask(weak, instance);
  strong.mask = factMask(strong, instance);
  const authoritative = selectOracle([weak, strong, oppose], instance, {
    K: 2,
  });
  if (!authoritative.ids.includes('auth-strong')) {
    throw new Error(
      `authority self-test failed: ${authoritative.ids.join(',')}`
    );
  }

  const stale = item('stale-opp', 'contradict', ['o1'], ['beta'], {
    instance,
    validTo: '2020-01-01',
  });
  stale.mask = factMask(stale, instance);
  const onlyStale = selectOracle([supportAll, stale], instance, { K: 4 });
  if (onlyStale.status !== 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    throw new Error('ineligible opposition was treated as coverage');
  }

  const tieA = item('a-tie', 'support', ['s1', 's2'], ['identical'], {
    instance,
  });
  const tieB = item('b-tie', 'support', ['s1', 's2'], ['identical'], {
    instance,
  });
  tieA.mask = factMask(tieA, instance);
  tieB.mask = factMask(tieB, instance);
  const tied = selectOracle([tieB, tieA, oppose], instance, { K: 2 });
  if (tied.ids[0] !== 'a-tie')
    throw new Error(`id tie-break failed: ${tied.ids.join(',')}`);

  const trapInstance = {
    asOf: '2024-06-15',
    minAuthority: null,
    required: {
      support: ['s1', 's2'],
      opposition: ['o1', 'o2', 'o3', 'o4'],
      qualifiers: [],
    },
  };
  const trapItems = [
    ['h-aa-partial', 'contradict', ['o1', 'o3']],
    ['h-mm-left', 'contradict', ['o1', 'o2']],
    ['h-mm-right', 'contradict', ['o3', 'o4']],
    ['h-cover-support', 'support', ['s1', 's2']],
  ].map(([id, relation, facts]) => {
    const built = item(id, relation, facts, ['unique', id], {
      instance: trapInstance,
    });
    built.mask = factMask(built, trapInstance);
    return built;
  });
  const trapOracle = selectOracle(trapItems, trapInstance, { K: 3 });
  const trapGreedy = selectGreedy(trapItems, trapInstance, { K: 3 });
  if (
    trapOracle.status !== 'SATISFIED' ||
    trapOracle.size !== 3 ||
    trapOracle.ids.includes('h-aa-partial')
  ) {
    throw new Error(
      `trap oracle failed: ${trapOracle.status} ${trapOracle.ids.join(',')}`
    );
  }
  if (trapGreedy.status !== 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    throw new Error(
      `trap greedy unexpectedly succeeded: ${trapGreedy.ids.join(',')}`
    );
  }

  const negative = {
    asOf: '2024-06-15',
    minAuthority: null,
    required: { support: ['s1'], opposition: [], qualifiers: [] },
  };
  const negSupport = item('n-support', 'support', ['s1'], ['policy'], {
    instance: negative,
  });
  const negFight = item(
    'n-fight',
    'contradict',
    ['unrequested'],
    ['conflict'],
    { instance: negative }
  );
  negSupport.mask = factMask(negSupport, negative);
  negFight.mask = factMask(negFight, negative);
  const neg = selectOracle([negSupport, negFight], negative, { K: 4 });
  if (neg.ids.join(',') !== 'n-support')
    throw new Error(`negative control selected ${neg.ids.join(',')}`);

  return { ok: true, oracle: ORACLE_VERSION, greedy: GREEDY_VERSION };
}
