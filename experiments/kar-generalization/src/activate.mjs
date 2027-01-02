/**
 * Deterministic query-time activation over a frozen generalized artifact.
 * No model calls. A claim is seeded only by the mode below.
 * The default mode requires both an entity alias and an action alias.
 */

import { types } from 'node:util';

const SUPPORT = new Set(['supports', 'permits', 'requires', 'equivalent']);
const OPPOSITION = new Set(['prohibits', 'contradicts']);
const QUALIFIER = new Set(['qualifies', 'excepts']);
const TEMPORAL = new Set([
  'valid_before',
  'valid_after',
  'applies_to',
  'supersedes',
  'overrides',
]);
const VALID_MODES = new Set(['dual', 'action-only', 'entity-only', 'siblings']);

const MAX_ARRAY_LEN = 1_000_000;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};

function hasBuiltinBrand(value) {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArrayBuffer(value) ||
      types.isSharedArrayBuffer(value) ||
      types.isDataView(value) ||
      types.isTypedArray(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {}
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function readOwn(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function ownPropStrict(record, key, label) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new TypeError(`${label}.${key} threw while reading.`);
  }
}

function readDenseArrayStrict(value, label) {
  if (!safeIsArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length could not be read.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  if (len > 0) {
    let hasZero = false;
    try {
      hasZero = REFLECT_APPLY(HAS_OWN, value, [0]);
    } catch {
      throw new TypeError(`${label} threw while checking index 0.`);
    }
    if (!hasZero) {
      throw new TypeError(`${label} must not be sparse.`);
    }
  }
  if (len > MAX_ARRAY_LEN) {
    throw new RangeError(`${label} length exceeds limit ${MAX_ARRAY_LEN}.`);
  }
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let hasIdx = false;
    try {
      hasIdx = REFLECT_APPLY(HAS_OWN, value, [i]);
    } catch {
      throw new TypeError(`${label} threw while checking index ${i}.`);
    }
    if (!hasIdx) {
      throw new TypeError(`${label} must not be sparse at index ${i}.`);
    }
    try {
      items.push(value[i]);
    } catch {
      throw new TypeError(`${label} threw while reading index ${i}.`);
    }
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length could not be re-read.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} length mutated during read.`);
  }
  return items;
}

function readDenseArraySoft(value) {
  if (value === null || value === undefined) return [];
  try {
    return readDenseArrayStrict(value, 'array');
  } catch {
    return [];
  }
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function tokensOf(text, tokenize) {
  const raw = readDenseArrayStrict(tokenize(text), 'activate tokenizer result');
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const token = raw[i];
    if (!isPlainRecord(token)) continue;
    const term = readOwn(token, 'term');
    if (typeof term === 'string' && term.length > 0) {
      out.push(term);
    }
  }
  return out;
}

function hasPhrase(tokens, phrase) {
  const parts = phrase.split(' ').filter(Boolean);
  if (parts.length === 0) return false;
  outer: for (
    let index = 0;
    index <= tokens.length - parts.length;
    index += 1
  ) {
    for (let offset = 0; offset < parts.length; offset += 1) {
      if (tokens[index + offset] !== parts[offset]) continue outer;
    }
    return true;
  }
  return false;
}

function aliasHit(queryTokens, querySet, aliases) {
  for (let i = 0; i < aliases.length; i += 1) {
    const alias = aliases[i];
    if (alias.includes(' ')) {
      if (hasPhrase(queryTokens, alias)) return true;
    } else if (querySet.has(alias)) {
      return true;
    }
  }
  return false;
}

function frontierOf(relation) {
  if (OPPOSITION.has(relation)) return 'opposition';
  if (QUALIFIER.has(relation)) return 'qualifier';
  if (TEMPORAL.has(relation)) return 'temporal';
  if (SUPPORT.has(relation)) return 'support';
  return null;
}

function readStringAliases(raw, key) {
  return readDenseArraySoft(readOwn(raw, key)).filter(
    (item) => typeof item === 'string' && item.length > 0
  );
}

/**
 * @param {object} flags mode: dual | action-only | entity-only | siblings.
 * paraphrases: false uses only the surface entity and action strings.
 */
export function activate(query, artifact, tokenize, flags = {}) {
  if (typeof query !== 'string') {
    throw new TypeError('activate requires a string query.');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('activate requires a tokenize function.');
  }
  if (!isPlainRecord(flags)) {
    throw new TypeError('activate flags must be a plain object.');
  }
  if (artifact !== null && artifact !== undefined && !isPlainRecord(artifact)) {
    throw new TypeError('activate artifact must be a plain object.');
  }
  const rawMode = ownPropStrict(flags, 'mode', 'activate flags');
  const mode = rawMode === undefined ? 'dual' : rawMode;
  if (typeof mode !== 'string' || !VALID_MODES.has(mode)) {
    const modeLabel = typeof mode === 'string' ? mode : typeof mode;
    throw new Error(`Invalid activate mode: ${modeLabel}`);
  }
  const rawParaphrases = ownPropStrict(flags, 'paraphrases', 'activate flags');
  if (rawParaphrases !== undefined && typeof rawParaphrases !== 'boolean') {
    throw new TypeError('activate flags.paraphrases must be a boolean.');
  }
  const useParaphrases = rawParaphrases !== false;

  const queryTokens = tokensOf(query, tokenize);
  const querySet = new Set(queryTokens);

  const rawClaimsProp = artifact
    ? ownPropStrict(artifact, 'claims', 'activate artifact')
    : undefined;
  const rawClaims =
    rawClaimsProp === undefined || rawClaimsProp === null
      ? []
      : readDenseArrayStrict(rawClaimsProp, 'artifact.claims');

  const claims = [];
  for (let i = 0; i < rawClaims.length; i += 1) {
    const raw = rawClaims[i];
    if (!isPlainRecord(raw)) continue;
    const id = readOwn(raw, 'id');
    if (typeof id !== 'string') continue;
    const evidenceIds = readDenseArraySoft(readOwn(raw, 'evidenceIds'));
    if (evidenceIds.length === 0) continue;
    const docId =
      typeof evidenceIds[0] === 'string' && evidenceIds[0].length > 0
        ? evidenceIds[0]
        : '';
    const relation = readOwn(raw, 'relation');
    const conceptId = readOwn(raw, 'conceptId');
    const entityAliases = readStringAliases(
      raw,
      useParaphrases ? 'entityAliases' : 'surfaceEntity'
    );
    const actionAliases = readStringAliases(
      raw,
      useParaphrases ? 'actionAliases' : 'surfaceAction'
    );
    claims.push({
      id,
      docId,
      relation: typeof relation === 'string' ? relation : '',
      conceptId:
        typeof conceptId === 'string' && conceptId.length > 0 ? conceptId : '',
      entityAliases,
      actionAliases,
    });
  }

  const seeds = [];
  for (const claim of claims) {
    const entityHit = aliasHit(queryTokens, querySet, claim.entityAliases);
    const actionHit = aliasHit(queryTokens, querySet, claim.actionAliases);
    let seeded = false;
    if (mode === 'action-only') seeded = actionHit;
    else if (mode === 'entity-only') seeded = entityHit;
    else seeded = entityHit && actionHit;
    if (!seeded) continue;
    seeds.push({ claim, score: (entityHit ? 2 : 0) + (actionHit ? 2 : 0) });
  }

  const selected = new Map();
  for (const seed of seeds) {
    selected.set(seed.claim.id, { claim: seed.claim, score: seed.score });
  }
  if (mode === 'siblings') {
    const concepts = new Set(
      seeds.map((seed) => seed.claim.conceptId).filter(Boolean)
    );
    const inherited = seeds.reduce((max, seed) => Math.max(max, seed.score), 0);
    for (const claim of claims) {
      if (
        !claim.conceptId ||
        !concepts.has(claim.conceptId) ||
        selected.has(claim.id)
      ) {
        continue;
      }
      selected.set(claim.id, { claim, score: inherited });
    }
  }

  const buckets = {
    support: new Map(),
    opposition: new Map(),
    qualifier: new Map(),
    temporal: new Map(),
  };
  for (const item of selected.values()) {
    const frontier = frontierOf(item.claim.relation);
    const docId = item.claim.docId;
    if (!frontier || !docId) continue;
    const existing = buckets[frontier].get(docId);
    if (
      !existing ||
      item.score > existing.score ||
      (item.score === existing.score && compareCodeUnit(docId, existing.id) < 0)
    ) {
      buckets[frontier].set(docId, { id: docId, score: item.score });
    }
  }
  const frontiers = {};
  for (const [name, bucket] of Object.entries(buckets)) {
    frontiers[name] = [...bucket.values()]
      .sort((a, b) => b.score - a.score || compareCodeUnit(a.id, b.id))
      .map((item) => item.id);
  }
  return { frontiers };
}
