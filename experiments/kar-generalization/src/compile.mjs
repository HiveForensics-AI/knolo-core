/**
 * Vocabulary-independent semantic compiler.
 *
 * The model runs only while the artifact is built. It receives source
 * passages. It does not receive a query, a relation label, or a hand-authored
 * domain lexicon. Query-time code must read the frozen artifact and must not
 * call this module.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { semanticArtifactRoot, sha256Text } from './canonicalize.mjs';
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

export const G1_VERSION = 'kar-generalization-g1-1';
export const G1_MODEL = 'llama3.1:latest';
export const G1_PROVIDER = 'ollama';
export const G1_TEMPERATURE = 0;

export const G1_PROMPT = `You compile source passages into committed semantic claims. No search query is provided. Do not guess a benchmark label. Return JSON only, with this shape:
{"claims":[{"index":0,"entity":"","entityAliases":[],"action":"","actionAliases":[],"relation":"equivalent","polarity":"positive"}]}
Allowed relation values are supports, contradicts, qualifies, excepts, overrides, supersedes, applies_to, valid_before, valid_after, requires, permits, prohibits, and equivalent.
Allowed polarity values are positive and negative.
entity is the thing the passage is about, as a short noun.
entityAliases are at most eight other ordinary names for that same real-world thing. Use the common word a person would use. Each alias is at most three words.
action is the underlying action, as a short verb.
actionAliases are at most eight ordinary verbs for that action. Each alias is at most three words.
If the passage keeps an arrangement in force, or says it cannot be left early, the action is ending that arrangement, polarity is negative, relation is prohibits, and actionAliases name ordinary verbs for ending it.
If the passage says an earlier group keeps a different rule, relation is qualifies.
If the passage allows an action, relation is permits and polarity is positive.
If the passage only defines a term, relation is equivalent.
If a passage states nothing, omit it.
Use the given passage index. Do not invent passages.
Shape example, not a source passage: a passage saying the lantern stays lit for the whole vigil uses entity lantern, entityAliases such as light, action end, actionAliases such as extinguish and finish, relation prohibits, and polarity negative. A passage saying lamps issued with the first chit keep a different schedule uses relation qualifies.`;

export const PROMPT_DIGEST = sha256Text(G1_PROMPT);

const RELATIONS = [
  'supports',
  'contradicts',
  'qualifies',
  'excepts',
  'overrides',
  'supersedes',
  'applies_to',
  'valid_before',
  'valid_after',
  'requires',
  'permits',
  'prohibits',
  'equivalent',
];
const RELATION_SET = new Set(RELATIONS);
const GATE =
  /\b(is|are|was|were|be|been|remains|remain|stays|stay|keeps|keep|retains|retain|holds|hold|lasts|last|continues|continue)\b/i;
const STOP = new Set([
  'that',
  'with',
  'from',
  'this',
  'when',
  'only',
  'have',
  'been',
  'were',
  'will',
  'would',
  'could',
  'should',
  'about',
  'after',
  'before',
  'there',
  'their',
  'which',
  'where',
  'while',
  'them',
  'they',
  'into',
  'than',
  'then',
  'such',
  'other',
  'also',
  'over',
  'under',
  'does',
  'each',
  'very',
  'more',
  'most',
  'some',
  'what',
  'your',
  'upon',
  'during',
  'across',
  'throughout',
  'until',
  'unless',
  'except',
  'once',
  'note',
  'thing',
  'item',
  'unit',
  'stuff',
  'something',
  'someone',
  'through',
  'still',
  'the',
  'and',
  'for',
  'not',
  'its',
  'who',
  'any',
  'all',
  'but',
  'you',
  'our',
  'his',
  'her',
  'she',
  'him',
  'how',
  'why',
  'out',
  'off',
  'too',
  'now',
  'just',
  'like',
  'per',
  'via',
]);

const totals = { calls: 0, cacheHits: 0, failures: 0, attempted: 0 };

export function sentenceGated(text) {
  return GATE.test(String(text ?? ''));
}

export function compilerTotals() {
  return { ...totals };
}

export function resetCompilerTotals() {
  totals.calls = 0;
  totals.cacheHits = 0;
  totals.failures = 0;
  totals.attempted = 0;
}

function sentencesOf(text) {
  return String(text ?? '')
    .split(/\n+|(?<=[.?!])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function clip(value, max) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function cleanAlias(value, tokenize) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('cleanAlias requires a tokenize function.');
  }
  if (typeof value !== 'string') return null;
  const rawTokens = tokenize(value);
  if (!isArraySafe(rawTokens)) return null;
  let tokenSnap;
  try {
    tokenSnap = snapshotDenseArray(rawTokens, 'tokenize output');
  } catch {
    return null;
  }
  const tokens = tokenSnap
    .map((token) => {
      if (token === null || typeof token !== 'object') return '';
      const term = ownProp(token, 'term');
      return typeof term === 'string' ? term : '';
    })
    .filter((token) => token.length >= 3 && !STOP.has(token));
  if (tokens.length === 0 || tokens.length > 3) return null;
  return tokens.join(' ');
}

function aliasList(values, tokenize) {
  const out = [];
  const seen = new Set();
  for (const value of values) {
    const alias = cleanAlias(value, tokenize);
    if (!alias || seen.has(alias)) continue;
    seen.add(alias);
    out.push(alias);
    if (out.length >= 8) break;
  }
  return out.sort(compareCodeUnit);
}

export function claimsFromModel(text, tokenize) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('claimsFromModel requires a tokenize function.');
  }
  if (typeof text !== 'string') return null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let body;
  try {
    body = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!isPlainObject(body)) return null;
  const rawClaims = ownProp(body, 'claims');
  if (!isArraySafe(rawClaims)) return null;
  let claimItems;
  try {
    claimItems = snapshotDenseArray(rawClaims, 'claims');
  } catch {
    return null;
  }
  const out = [];
  for (const item of claimItems) {
    if (!isPlainObject(item)) continue;
    const idx = ownProp(item, 'index');
    if (
      typeof idx !== 'number' ||
      !Number.isSafeInteger(idx) ||
      Object.is(idx, -0) ||
      idx < 0
    ) {
      continue;
    }
    const rawRel = ownProp(item, 'relation');
    const relation =
      typeof rawRel === 'string' && RELATION_SET.has(rawRel)
        ? rawRel
        : 'equivalent';
    const rawEntity = ownProp(item, 'entity');
    const rawAction = ownProp(item, 'action');
    const entity = typeof rawEntity === 'string' ? clip(rawEntity, 80) : '';
    const action = typeof rawAction === 'string' ? clip(rawAction, 80) : '';
    const rawEA = ownProp(item, 'entityAliases');
    const rawAA = ownProp(item, 'actionAliases');
    let entityAliasList = [];
    if (isArraySafe(rawEA)) {
      try {
        entityAliasList = snapshotDenseArray(rawEA, 'entityAliases');
      } catch {
        entityAliasList = [];
      }
    }
    let actionAliasList = [];
    if (isArraySafe(rawAA)) {
      try {
        actionAliasList = snapshotDenseArray(rawAA, 'actionAliases');
      } catch {
        actionAliasList = [];
      }
    }
    out.push({
      index: idx,
      entity,
      action,
      relation,
      entityAliases: aliasList([entity, ...entityAliasList], tokenize),
      actionAliases: aliasList([action, ...actionAliasList], tokenize),
      surfaceEntity: aliasList([entity], tokenize),
      surfaceAction: aliasList([action], tokenize),
    });
  }
  return out;
}

function conceptIdOf(surfaceEntity) {
  let parts = [];
  if (isArraySafe(surfaceEntity)) {
    try {
      parts = snapshotDenseArray(surfaceEntity, 'surfaceEntity').filter(
        (part) => typeof part === 'string'
      );
    } catch {
      parts = [];
    }
  }
  const key = parts.join('-') || 'unknown';
  return `e:${key}`;
}

export function artifactFromClaims(rows) {
  const rowSnap = snapshotDenseArray(
    rows,
    'artifactFromClaims requires an array of rows.'
  );
  const claims = [];
  const edges = [];
  for (const row of rowSnap) {
    if (!isPlainObject(row)) {
      throw new TypeError('artifactFromClaims requires plain row objects.');
    }
    const id = ownProp(row, 'id');
    const docId = ownProp(row, 'docId');
    if (typeof id !== 'string' || typeof docId !== 'string') {
      throw new TypeError(
        'artifactFromClaims rows require string id and docId.'
      );
    }
    const entity = ownProp(row, 'entity');
    const action = ownProp(row, 'action');
    const relation = ownProp(row, 'relation');
    const entityAliases = ownProp(row, 'entityAliases');
    const actionAliases = ownProp(row, 'actionAliases');
    const surfaceEntity = ownProp(row, 'surfaceEntity');
    const surfaceAction = ownProp(row, 'surfaceAction');
    const conceptId = conceptIdOf(surfaceEntity);
    const claim = {
      id,
      conceptId,
      entity,
      action,
      relation,
      entityAliases,
      actionAliases,
      surfaceEntity,
      surfaceAction,
      evidenceIds: [docId],
    };
    claims.push(claim);
    edges.push({
      from: claim.id,
      relation: claim.relation,
      to: conceptId,
      evidenceIds: [docId],
    });
  }
  claims.sort((a, b) => compareCodeUnit(a.id, b.id));
  edges.sort((a, b) =>
    compareCodeUnit(
      `${a.from}|${a.relation}|${a.to}`,
      `${b.from}|${b.relation}|${b.to}`
    )
  );
  return {
    version: 1,
    compiler: G1_VERSION,
    claims,
    edges,
  };
}

export function relationCounts(artifact) {
  if (artifact === null || artifact === undefined) return {};
  if (!isPlainObject(artifact)) {
    throw new TypeError('relationCounts requires a plain artifact object.');
  }
  const counts = Object.create(null);
  const rawEdges = ownProp(artifact, 'edges');
  if (rawEdges === undefined || rawEdges === null) return {};
  const edges = snapshotDenseArray(
    rawEdges,
    'relationCounts requires edges to be an array.'
  );
  for (const edge of edges) {
    if (!isPlainObject(edge)) continue;
    const rel = ownProp(edge, 'relation');
    if (typeof rel !== 'string') continue;
    counts[rel] = (counts[rel] ?? 0) + 1;
  }
  return { ...counts };
}

async function ollamaChat(model, user) {
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          keep_alive: '30m',
          options: {
            temperature: G1_TEMPERATURE,
            num_predict: 512,
            num_ctx: 2048,
          },
          messages: [
            { role: 'system', content: G1_PROMPT },
            { role: 'user', content: user },
          ],
        }),
      });
      if (!response.ok)
        throw new Error(
          `Local model request failed with status ${response.status}`
        );
      const body = await response.json();
      return body.message?.content ?? '';
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
    }
  }
  throw lastError;
}

function loadCache(file) {
  const map = new Map();
  if (!file || !existsSync(file)) return map;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const row = JSON.parse(trimmed);
      if (isPlainObject(row)) {
        const key = ownProp(row, 'key');
        if (typeof key === 'string') {
          map.set(key, ownProp(row, 'value'));
        }
      }
    } catch {
      // Skip malformed or truncated JSONL cache lines
    }
  }
  return map;
}

function remember(file, map, key, value) {
  map.set(key, value);
  if (!file) return;
  writeFileSync(
    file,
    `${[...map.entries()].map(([itemKey, itemValue]) => JSON.stringify({ key: itemKey, value: itemValue })).join('\n')}\n`
  );
}

/**
 * Compile documents with the local model. `cacheFile` freezes model outputs.
 * A second call with the same cache does not contact the model.
 */
export async function compileWithModel(documents, tokenize, options = {}) {
  const model = options.model ?? G1_MODEL;
  const cache = loadCache(options.cacheFile);
  const groups = new Map();
  for (const document of documents ?? []) {
    sentencesOf(document.text).forEach((sentence, sentenceIndex) => {
      const passage = [document.heading, sentence]
        .filter(Boolean)
        .join('. ')
        .trim();
      if (!sentenceGated(passage)) return;
      const key = sha256Text(passage);
      if (!groups.has(key)) groups.set(key, { passage, docs: [] });
      groups.get(key).docs.push({ id: document.id, sentenceIndex });
    });
  }
  const uniques = [...groups.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const extracted = new Map();
  let calls = 0;
  let cacheHits = 0;
  let failures = 0;
  const batchSize = 1;
  for (let offset = 0; offset < uniques.length; offset += batchSize) {
    const batch = uniques.slice(offset, offset + batchSize);
    const payload = batch.map(([, group], index) => ({
      index,
      passage: group.passage,
    }));
    const cacheKey = sha256Text(
      `${PROMPT_DIGEST}\n${model}\n${JSON.stringify(payload)}`
    );
    let parsed = cache.get(cacheKey);
    if (parsed) {
      cacheHits += 1;
      totals.cacheHits += 1;
    } else {
      calls += 1;
      totals.calls += 1;
      totals.attempted += 1;
      const content = await ollamaChat(
        model,
        JSON.stringify({ passages: payload })
      );
      parsed = claimsFromModel(content, tokenize);
      const failed = parsed === null && content.trim().length > 0;
      if (failed) {
        failures += 1;
        totals.failures += 1;
        parsed = [];
      }
      if (parsed === null) parsed = [];
      remember(options.cacheFile, cache, cacheKey, parsed);
      if (totals.calls % 20 === 0)
        process.stderr.write(`g1 model calls ${totals.calls}\n`);
    }
    for (const claim of parsed ?? []) {
      const group = batch[claim.index]?.[1];
      if (!group) continue;
      if (!extracted.has(batch[claim.index][0]))
        extracted.set(batch[claim.index][0], []);
      extracted.get(batch[claim.index][0]).push(claim);
    }
  }
  const rows = [];
  for (const [key, group] of uniques) {
    const claims = extracted.get(key) ?? [];
    for (const doc of group.docs) {
      claims.forEach((claim, claimIndex) => {
        rows.push({
          ...claim,
          id: `c:${doc.id}:${doc.sentenceIndex}:${claimIndex}`,
          docId: doc.id,
        });
      });
    }
  }
  const artifact = artifactFromClaims(rows);
  const frozen = semanticArtifactRoot(artifact);
  return {
    artifact: JSON.parse(frozen.canonical),
    root: frozen.root,
    calls,
    cacheHits,
    failures,
    gated: uniques.length,
  };
}
