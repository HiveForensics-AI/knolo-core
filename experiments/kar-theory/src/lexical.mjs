/**
 * Experiment-only mirror of the current lexical candidate walk in
 * packages/core/src/query.ts. It calls the same ranker, postings reader,
 * proximity, expansion, and MMR functions. It exists so the benchmark can
 * see the pre-MMR ranking, which query() does not return.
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

const REQUIRED_API_METHODS = [
  'tokenize',
  'parsePhrases',
  'normalize',
  'rankBM25L',
  'minCoverSpan',
  'proximityMultiplier',
  'diversifyAndDedupe',
  'applyHardConstraints',
  'createLegacyLexicalPostingsReader',
  'createVqfLexicalPostingsReader',
  'expandQueryWithGraph',
  'query',
];

export function createRanker(api) {
  if (!isPlainObject(api)) {
    throw new TypeError('createRanker requires a plain api object.');
  }
  const resolved = Object.create(null);
  for (const name of REQUIRED_API_METHODS) {
    const fn = ownProp(api, name);
    if (typeof fn !== 'function') {
      throw new TypeError(`createRanker api.${name} must be a function.`);
    }
    resolved[name] = fn;
  }
  const {
    tokenize,
    parsePhrases,
    normalize,
    rankBM25L,
    minCoverSpan,
    proximityMultiplier,
    diversifyAndDedupe,
    applyHardConstraints,
    createLegacyLexicalPostingsReader,
    createVqfLexicalPostingsReader,
    expandQueryWithGraph,
    query,
  } = resolved;

  function normalizeFilter(input) {
    if (input === undefined) return new Set();
    let values;
    if (isArraySafe(input)) {
      values = snapshotDenseArray(input, 'filter values');
    } else if (typeof input === 'string') {
      values = [input];
    } else {
      throw new TypeError('Filter input must be a string or array of strings.');
    }
    return new Set(
      values
        .filter((value) => typeof value === 'string')
        .map((value) => normalize(value))
        .filter(Boolean)
    );
  }

  function containsPhrase(text, seq) {
    if (typeof text !== 'string' || !isArraySafe(seq)) return false;
    let items;
    try {
      items = snapshotDenseArray(seq, 'phrase sequence');
    } catch {
      return false;
    }
    if (items.length === 0) return false;
    const stringParts = items.filter((part) => typeof part === 'string');
    if (stringParts.length === 0) return false;
    const seqNorm = tokenize(stringParts.join(' '))
      .map((token) => token.term)
      .filter(Boolean);
    if (seqNorm.length === 0) return false;
    const tokens = tokenize(text).map((token) => token.term);
    outer: for (let i = 0; i <= tokens.length - seqNorm.length; i += 1) {
      for (let j = 0; j < seqNorm.length; j += 1) {
        if (tokens[i + j] !== seqNorm[j]) continue outer;
      }
      return true;
    }
    return false;
  }

  function deriveExpansionTerms(
    pack,
    prelim,
    baseTermSet,
    requiredPhrases,
    opts
  ) {
    if (prelim.length === 0 || opts.weight <= 0) return new Map();
    const forbidden = new Set(baseTermSet);
    for (const seq of requiredPhrases) {
      for (const term of seq) {
        const tid = pack.lexicon.get(term);
        if (tid !== undefined) forbidden.add(tid);
      }
    }
    const cap = Math.min(opts.docs, prelim.length);
    const bestScore = Math.max(prelim[0]?.score ?? 0, 1e-6);
    const termScores = new Map();
    for (let i = 0; i < cap; i += 1) {
      const hit = prelim[i];
      const text = pack.blocks[hit.blockId] ?? '';
      const docWeight = Math.max(hit.score / bestScore, 0.2);
      const localTfs = new Map();
      for (const tok of tokenize(text)) {
        if (tok.term.length < opts.minTermLength) continue;
        const tid = pack.lexicon.get(tok.term);
        if (tid === undefined || forbidden.has(tid)) continue;
        localTfs.set(tid, (localTfs.get(tid) ?? 0) + 1);
      }
      for (const [tid, tf] of localTfs) {
        termScores.set(tid, (termScores.get(tid) ?? 0) + tf * docWeight);
      }
    }
    const selected = [...termScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, opts.terms);
    return new Map(
      selected.map(([tid, score]) => [
        tid,
        opts.weight * Math.max(0.5, Math.min(1.5, score)),
      ])
    );
  }

  function rankLexical(pack, q, opts = {}) {
    if (!isPlainObject(pack)) {
      throw new TypeError('rankLexical requires a plain pack object.');
    }
    if (typeof q !== 'string') {
      throw new TypeError('rankLexical requires a string query.');
    }
    if (opts !== undefined && !isPlainObject(opts)) {
      throw new TypeError('rankLexical options must be a plain object.');
    }
    const safeOpts = opts ?? {};
    const qeRaw = ownProp(safeOpts, 'queryExpansion');
    if (qeRaw !== undefined && !isPlainObject(qeRaw)) {
      throw new TypeError('queryExpansion must be a plain object.');
    }
    const graphRaw = ownProp(safeOpts, 'graph');
    if (graphRaw !== undefined && !isPlainObject(graphRaw)) {
      throw new TypeError('graph options must be a plain object.');
    }
    const reqPhrasesRaw = ownProp(safeOpts, 'requirePhrases');
    const reqPhrasesList =
      reqPhrasesRaw === undefined
        ? []
        : snapshotDenseArray(reqPhrasesRaw, 'requirePhrases');

    const expansionOpts = {
      enabled: ownProp(qeRaw ?? {}, 'enabled') ?? true,
      docs: Math.max(1, ownProp(qeRaw ?? {}, 'docs') ?? 3),
      terms: Math.max(1, ownProp(qeRaw ?? {}, 'terms') ?? 4),
      weight: Math.max(0, ownProp(qeRaw ?? {}, 'weight') ?? 0.35),
      minTermLength: Math.max(2, ownProp(qeRaw ?? {}, 'minTermLength') ?? 3),
    };
    const graphQuery =
      ownProp(graphRaw ?? {}, 'expand') === true
        ? expandQueryWithGraph(pack, q, {
            maxExtraTerms: ownProp(graphRaw ?? {}, 'maxExtraTerms'),
            predicates: ownProp(graphRaw ?? {}, 'predicates'),
          })
        : q;
    const normTokens = tokenize(graphQuery).map((token) => token.term);
    const rawParsedPhrases = parsePhrases(q);
    const parsedPhrases = isArraySafe(rawParsedPhrases)
      ? snapshotDenseArray(rawParsedPhrases, 'parsed phrases')
      : [];
    const quoted = parsedPhrases
      .filter((seq) => isArraySafe(seq))
      .map((seq) =>
        snapshotDenseArray(seq, 'quoted phrase')
          .filter((token) => typeof token === 'string')
          .map((token) => normalize(token))
          .flatMap((part) => part.split(/\s+/))
          .filter(Boolean)
      )
      .filter((arr) => arr.length > 0);
    const extraReq = reqPhrasesList
      .filter((phrase) => typeof phrase === 'string')
      .map((phrase) => tokenize(phrase).map((token) => token.term))
      .filter((arr) => arr.length > 0);
    const requiredPhrases = [...quoted, ...extraReq];
    const namespaceFilter = normalizeFilter(ownProp(safeOpts, 'namespace'));
    const sourceFilter = normalizeFilter(ownProp(safeOpts, 'source'));
    const termIds = normTokens
      .map((token) => pack.lexicon.get(token))
      .filter((id) => id !== undefined);
    const termSet = new Set(termIds);
    const candidates = new Map();
    const dfs = new Map();
    const postings = pack.vqfLexicalIndex
      ? createVqfLexicalPostingsReader(pack.vqfLexicalIndex)
      : createLegacyLexicalPostingsReader(pack.postings, {
          offsetBlockIds: (pack.meta?.version ?? 1) >= 3,
        });

    function scanForTermIds(
      idWeights,
      cfg = { collectPositions: true, createCandidates: true }
    ) {
      const requested = [];
      for (const [tid, weight] of idWeights) {
        if (weight > 0 && postings.hasTerm(tid)) requested.push([tid, weight]);
      }
      requested.sort(
        (a, b) => postings.termOrder(a[0]) - postings.termOrder(b[0])
      );
      const collectPositions = cfg.collectPositions !== false;
      const createCandidates = cfg.createCandidates !== false;
      for (const [tid, weight] of requested) {
        dfs.set(tid, postings.documentFrequency(tid));
        for (const posting of postings.read(tid, {
          positions: collectPositions,
        })) {
          const bid = posting.blockId;
          if (bid < 0) continue;
          let entry = candidates.get(bid);
          if (!entry && createCandidates) {
            entry = { tf: new Map(), pos: new Map() };
            candidates.set(bid, entry);
          }
          if (!entry) continue;
          const prevTf = entry.tf.get(tid) ?? 0;
          entry.tf.set(tid, prevTf + posting.termFrequency * weight);
          if (collectPositions) entry.pos.set(tid, posting.positions);
        }
      }
    }

    if (termSet.size > 0)
      scanForTermIds(new Map([...termSet].map((tid) => [tid, 1])));

    if (pack.chunks) {
      for (const chunk of pack.chunks) {
        const fieldTokens = tokenize(chunk.fieldedText ?? chunk.text).map(
          (token) => token.term
        );
        const matched = normTokens.filter((token) =>
          fieldTokens.includes(token)
        );
        if (matched.length === 0) continue;
        const entry = candidates.get(chunk.id) ?? {
          tf: new Map(),
          pos: new Map(),
        };
        entry.fieldScore =
          new Set(matched).size / Math.max(1, new Set(normTokens).size);
        for (const token of new Set(matched)) {
          const tid = pack.lexicon.get(token);
          if (tid === undefined) continue;
          const positions = fieldTokens.flatMap((value, position) =>
            value === token ? [position] : []
          );
          if (!entry.tf.has(tid))
            entry.tf.set(tid, Math.max(1, positions.length));
          if (!entry.pos.has(tid)) entry.pos.set(tid, positions);
        }
        candidates.set(chunk.id, entry);
      }
      applyHardConstraints(pack, candidates, {
        namespace: namespaceFilter,
        source: sourceFilter,
        requiredPhrases,
      });
    }

    if (candidates.size === 0 && requiredPhrases.length > 0) {
      const phraseTokenIds = new Set();
      for (const seq of requiredPhrases) {
        for (const token of seq) {
          const id = pack.lexicon.get(token);
          if (id !== undefined) phraseTokenIds.add(id);
        }
      }
      if (phraseTokenIds.size > 0)
        scanForTermIds(new Map([...phraseTokenIds].map((tid) => [tid, 1])));
    }

    applyHardConstraints(pack, candidates, {
      namespace: namespaceFilter,
      source: sourceFilter,
      requiredPhrases,
    });
    if (requiredPhrases.length === 0 && quoted.length > 0) {
      for (const [bid, data] of candidates) {
        const text = pack.blocks[bid] || '';
        data.hasPhrase = quoted.some((seq) => containsPhrase(text, seq));
      }
    }
    if (candidates.size === 0) return { ranked: [], expansionTerms: 0 };

    if (pack.headings?.length) {
      const qset = new Set(normTokens);
      const qUniqueCount = new Set(normTokens).size || 1;
      for (const [bid, data] of candidates) {
        const heading = pack.headings[bid] ?? '';
        const headingTerms = tokenize(heading || '').map((token) => token.term);
        const overlap = new Set(headingTerms.filter((token) => qset.has(token)))
          .size;
        data.headingScore = overlap / qUniqueCount;
      }
    }

    const avgLen =
      pack.meta?.stats?.avgBlockLen ??
      (pack.blocks.length
        ? pack.blocks.reduce((sum, block) => sum + tokenize(block).length, 0) /
          pack.blocks.length
        : 1);
    const docCount = pack.meta?.stats?.blocks ?? pack.blocks.length;
    const proximity = {
      proximityBonus: (cand) => proximityMultiplier(minCoverSpan(cand.pos)),
    };
    let prelim = rankBM25L(
      candidates,
      avgLen,
      docCount,
      dfs,
      pack.blockTokenLens,
      proximity
    );
    let expansionTerms = 0;
    if (expansionOpts.enabled && prelim.length > 0) {
      const expansionWeights = deriveExpansionTerms(
        pack,
        prelim,
        termSet,
        requiredPhrases,
        expansionOpts
      );
      expansionTerms = expansionWeights.size;
      if (expansionWeights.size > 0) {
        scanForTermIds(expansionWeights, {
          collectPositions: false,
          createCandidates: true,
        });
        applyHardConstraints(pack, candidates, {
          namespace: namespaceFilter,
          source: sourceFilter,
          requiredPhrases,
        });
        prelim = rankBM25L(
          candidates,
          avgLen,
          docCount,
          dfs,
          pack.blockTokenLens,
          proximity
        );
      }
    }
    return { ranked: prelim, expansionTerms };
  }

  function mmrSelect(pack, ranked, topK) {
    const pool = ranked.slice(0, topK * 5).map((hit) => ({
      blockId: hit.blockId,
      score: hit.score,
      text: pack.blocks[hit.blockId] || '',
      source: pack.docIds?.[hit.blockId] ?? undefined,
    }));
    return diversifyAndDedupe(pool, { k: topK });
  }

  function productionHits(pack, q, topK) {
    return query(pack, q, {
      topK,
      queryExpansion: {
        enabled: true,
        docs: 3,
        terms: 4,
        weight: 0.35,
        minTermLength: 3,
      },
      graph: { expand: false },
      semantic: { enabled: false },
    });
  }

  return {
    rankLexical,
    mmrSelect,
    productionHits,
    tokenize,
    diversifyAndDedupe,
    containsPhrase,
  };
}
