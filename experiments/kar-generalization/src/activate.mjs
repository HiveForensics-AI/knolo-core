/**
 * Deterministic query-time activation over a frozen generalized artifact.
 * No model calls. A claim is seeded only by the mode below.
 * The default mode requires both an entity alias and an action alias.
 */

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
const HAS_OWN = Object.prototype.hasOwnProperty;

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
}

function ownProp(record, key) {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function tokensOf(text, tokenize) {
  const raw = tokenize(text);
  if (!Array.isArray(raw)) {
    throw new TypeError('activate tokenizer must return an array.');
  }
  const out = [];
  for (const token of raw) {
    if (
      token &&
      typeof token === 'object' &&
      typeof token.term === 'string' &&
      token.term.length > 0
    ) {
      out.push(token.term);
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
  if (!Array.isArray(aliases)) return false;
  for (const alias of aliases) {
    if (typeof alias !== 'string' || alias.length === 0) continue;
    if (alias.includes(' ')) {
      if (hasPhrase(queryTokens, alias)) return true;
    } else if (querySet.has(alias)) return true;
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
  const rawMode = ownProp(flags, 'mode');
  const mode = rawMode === undefined ? 'dual' : rawMode;
  if (typeof mode !== 'string' || !VALID_MODES.has(mode)) {
    throw new Error(`Invalid activate mode: ${String(mode)}`);
  }
  const rawParaphrases = ownProp(flags, 'paraphrases');
  if (rawParaphrases !== undefined && typeof rawParaphrases !== 'boolean') {
    throw new TypeError('activate flags.paraphrases must be a boolean.');
  }
  const useParaphrases = rawParaphrases !== false;

  const queryTokens = tokensOf(query, tokenize);
  const querySet = new Set(queryTokens);
  const rawClaims = isPlainRecord(artifact)
    ? ownProp(artifact, 'claims')
    : undefined;
  const claims = (Array.isArray(rawClaims) ? rawClaims : []).filter(
    (claim) =>
      isPlainRecord(claim) &&
      typeof ownProp(claim, 'id') === 'string' &&
      Array.isArray(ownProp(claim, 'evidenceIds')) &&
      claim.evidenceIds.length > 0
  );
  const seeds = [];
  for (const claim of claims) {
    const entityAliases = useParaphrases
      ? ownProp(claim, 'entityAliases')
      : ownProp(claim, 'surfaceEntity');
    const actionAliases = useParaphrases
      ? ownProp(claim, 'actionAliases')
      : ownProp(claim, 'surfaceAction');
    const entityHit = aliasHit(queryTokens, querySet, entityAliases);
    const actionHit = aliasHit(queryTokens, querySet, actionAliases);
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
      seeds
        .map((seed) => ownProp(seed.claim, 'conceptId'))
        .filter((id) => typeof id === 'string' && id.length > 0)
    );
    const inherited = seeds.reduce((max, seed) => Math.max(max, seed.score), 0);
    for (const claim of claims) {
      const conceptId = ownProp(claim, 'conceptId');
      if (
        typeof conceptId !== 'string' ||
        !concepts.has(conceptId) ||
        selected.has(claim.id)
      )
        continue;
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
    const frontier = frontierOf(ownProp(item.claim, 'relation'));
    const docId = item.claim.evidenceIds[0];
    if (!frontier || typeof docId !== 'string' || docId.length === 0) continue;
    const existing = buckets[frontier].get(docId);
    if (
      !existing ||
      item.score > existing.score ||
      (item.score === existing.score && docId < existing.id)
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
