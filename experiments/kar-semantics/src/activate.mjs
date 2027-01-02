/**
 * Deterministic query-time activation over a frozen semantic image.
 * No model calls. Frontiers stay separate.
 */

import { types } from 'node:util';
import { SEED_STOP } from './lexicon.mjs';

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

function contentTokens(text, tokenize) {
  return tokensOf(text, tokenize).filter(
    (token) => token.length >= 4 && !SEED_STOP.has(token)
  );
}

function frontiersOf(relations) {
  const out = [];
  if (relations.some((relation) => SUPPORT.has(relation))) out.push('support');
  if (relations.some((relation) => OPPOSITION.has(relation))) {
    out.push('opposition');
  }
  if (relations.some((relation) => QUALIFIER.has(relation))) {
    out.push('qualifier');
  }
  if (relations.some((relation) => TEMPORAL.has(relation))) {
    out.push('temporal');
  }
  return out;
}

function readBoolFlag(flags, name) {
  const value = ownPropStrict(flags, name, 'activate flags');
  if (value !== undefined && typeof value !== 'boolean') {
    throw new TypeError(`activate flags.${name} must be a boolean.`);
  }
  return value !== false;
}

/**
 * @param {object} flags aliases, typed, reverse, exceptions, temporal. Omitted means enabled.
 * `typed: false` keeps direct seeds and does not walk edges.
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
  const useAliases = readBoolFlag(flags, 'aliases');
  const useTyped = readBoolFlag(flags, 'typed');
  const useReverse = readBoolFlag(flags, 'reverse');
  const useExceptions = readBoolFlag(flags, 'exceptions');
  const useTemporal = readBoolFlag(flags, 'temporal');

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
    const rawSubject = readOwn(raw, 'subject');
    const rawObject = readOwn(raw, 'object');
    const rawPredicate = readOwn(raw, 'predicate');
    const aliases = readDenseArraySoft(readOwn(raw, 'aliases')).filter(
      (a) => typeof a === 'string' && a.length > 0
    );
    const evidenceIds = readDenseArraySoft(readOwn(raw, 'evidenceIds')).filter(
      (e) => typeof e === 'string' && e.length > 0
    );
    claims.push({
      id,
      subject: typeof rawSubject === 'string' ? rawSubject : '',
      object: typeof rawObject === 'string' ? rawObject : '',
      predicate: typeof rawPredicate === 'string' ? rawPredicate : '',
      aliases,
      evidenceIds,
    });
  }
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  const outgoing = new Map();
  const incoming = new Map();
  const claimRelations = new Map();

  const rawEdgesProp = artifact
    ? ownPropStrict(artifact, 'edges', 'activate artifact')
    : undefined;
  const rawEdges =
    rawEdgesProp === undefined || rawEdgesProp === null
      ? []
      : readDenseArrayStrict(rawEdgesProp, 'artifact.edges');
  for (let i = 0; i < rawEdges.length; i += 1) {
    const raw = rawEdges[i];
    if (!isPlainRecord(raw)) continue;
    const from = readOwn(raw, 'from');
    const to = readOwn(raw, 'to');
    const relation = readOwn(raw, 'relation');
    if (
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      typeof relation !== 'string'
    ) {
      continue;
    }
    const edge = { from, to, relation };
    const droppedFamily =
      (!useExceptions && QUALIFIER.has(relation)) ||
      (!useTemporal && TEMPORAL.has(relation));
    if (!droppedFamily) {
      if (!claimRelations.has(from)) claimRelations.set(from, new Set());
      claimRelations.get(from).add(relation);
    }
    if (!useTyped || droppedFamily) continue;
    if (!outgoing.has(from)) outgoing.set(from, []);
    outgoing.get(from).push(edge);
    if (!incoming.has(to)) incoming.set(to, []);
    incoming.get(to).push(edge);
  }

  const seeds = [];
  const seedScore = new Map();
  for (const claim of claims) {
    let score = 0;
    if (useAliases) {
      for (const alias of claim.aliases) {
        if (alias.includes(' ')) {
          if (hasPhrase(queryTokens, alias)) score += 2;
        } else if (querySet.has(alias)) score += 2;
      }
    }
    for (const token of contentTokens(
      `${claim.subject} ${claim.object} ${claim.predicate}`,
      tokenize
    )) {
      if (querySet.has(token)) score += 1;
    }
    if (score > 0) {
      seeds.push(claim.id);
      seedScore.set(claim.id, score);
    }
  }
  seeds.sort(compareCodeUnit);

  const visited = new Set(seeds);
  const queue = seeds.map((id) => ({
    id,
    depth: 0,
    score: seedScore.get(id) ?? 0,
  }));
  let cursor = 0;
  while (cursor < queue.length) {
    const current = queue[cursor];
    cursor += 1;
    if (current.depth >= 2) continue;
    const nodeEdges = outgoing.get(current.id) ?? [];
    for (const edge of nodeEdges) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        queue.push({
          id: edge.to,
          depth: current.depth + 1,
          score: current.score,
        });
      }
    }
    if (!useReverse) continue;
    const reverseEdges = incoming.get(current.id) ?? [];
    for (const edge of reverseEdges) {
      if (!visited.has(edge.from)) {
        visited.add(edge.from);
        queue.push({
          id: edge.from,
          depth: current.depth + 1,
          score: current.score,
        });
      }
    }
  }

  const buckets = {
    support: new Map(),
    opposition: new Map(),
    qualifier: new Map(),
    temporal: new Map(),
  };
  for (const item of queue) {
    const claim = byId.get(item.id);
    if (!claim) continue;
    const relations = [...(claimRelations.get(claim.id) ?? [])];
    const frontiers = frontiersOf(relations);
    for (const frontier of frontiers) {
      for (const evidenceId of claim.evidenceIds) {
        const previous = buckets[frontier].get(evidenceId);
        if (previous === undefined || item.score > previous) {
          buckets[frontier].set(evidenceId, item.score);
        }
      }
    }
  }

  const sortIds = (map) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || compareCodeUnit(a[0], b[0]))
      .map(([id]) => id);
  const frontiers = {
    support: sortIds(buckets.support),
    opposition: sortIds(buckets.opposition),
    qualifier: sortIds(buckets.qualifier),
    temporal: sortIds(buckets.temporal),
  };
  const semanticIds = [];
  const seen = new Set();
  for (const name of ['opposition', 'qualifier', 'temporal', 'support']) {
    for (const id of frontiers[name]) {
      if (seen.has(id)) continue;
      seen.add(id);
      semanticIds.push(id);
    }
  }
  return { seeds, frontiers, semanticIds };
}
