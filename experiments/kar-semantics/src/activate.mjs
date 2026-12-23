/**
 * Deterministic query-time activation over a frozen semantic image.
 * No model calls. Frontiers stay separate.
 */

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

function contentTokens(text, tokenize) {
  return tokensOf(text, tokenize).filter(
    (token) => token.length >= 4 && !SEED_STOP.has(token)
  );
}

function frontiersOf(relations) {
  const out = [];
  if (relations.some((relation) => SUPPORT.has(relation))) out.push('support');
  if (relations.some((relation) => OPPOSITION.has(relation)))
    out.push('opposition');
  if (relations.some((relation) => QUALIFIER.has(relation)))
    out.push('qualifier');
  if (relations.some((relation) => TEMPORAL.has(relation)))
    out.push('temporal');
  return out;
}

function readBoolFlag(flags, name) {
  const value = ownProp(flags, name);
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
  const useAliases = readBoolFlag(flags, 'aliases');
  const useTyped = readBoolFlag(flags, 'typed');
  const useReverse = readBoolFlag(flags, 'reverse');
  const useExceptions = readBoolFlag(flags, 'exceptions');
  const useTemporal = readBoolFlag(flags, 'temporal');

  const queryTokens = tokensOf(query, tokenize);
  const querySet = new Set(queryTokens);
  const rawClaims = isPlainRecord(artifact)
    ? ownProp(artifact, 'claims')
    : undefined;
  const claims = (Array.isArray(rawClaims) ? rawClaims : []).filter(
    (claim) => isPlainRecord(claim) && typeof ownProp(claim, 'id') === 'string'
  );
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  const outgoing = new Map();
  const incoming = new Map();
  const claimRelations = new Map();
  const rawEdges = isPlainRecord(artifact)
    ? ownProp(artifact, 'edges')
    : undefined;
  for (const edge of Array.isArray(rawEdges) ? rawEdges : []) {
    if (
      !isPlainRecord(edge) ||
      typeof ownProp(edge, 'from') !== 'string' ||
      typeof ownProp(edge, 'to') !== 'string' ||
      typeof ownProp(edge, 'relation') !== 'string'
    ) {
      continue;
    }
    const droppedFamily =
      (!useExceptions && QUALIFIER.has(edge.relation)) ||
      (!useTemporal && TEMPORAL.has(edge.relation));
    if (!droppedFamily) {
      if (!claimRelations.has(edge.from))
        claimRelations.set(edge.from, new Set());
      claimRelations.get(edge.from).add(edge.relation);
    }
    if (!useTyped || droppedFamily) continue;
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    outgoing.get(edge.from).push(edge);
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }

  const seeds = [];
  const seedScore = new Map();
  for (const claim of claims) {
    let score = 0;
    if (useAliases) {
      const claimAliases = ownProp(claim, 'aliases');
      for (const alias of Array.isArray(claimAliases) ? claimAliases : []) {
        if (typeof alias !== 'string' || alias.length === 0) continue;
        if (alias.includes(' ')) {
          if (hasPhrase(queryTokens, alias)) score += 2;
        } else if (querySet.has(alias)) score += 2;
      }
    }
    const subject =
      typeof ownProp(claim, 'subject') === 'string' ? claim.subject : '';
    const object =
      typeof ownProp(claim, 'object') === 'string' ? claim.object : '';
    const predicate =
      typeof ownProp(claim, 'predicate') === 'string' ? claim.predicate : '';
    for (const token of contentTokens(
      `${subject} ${object} ${predicate}`,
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
    const evidenceIds = ownProp(claim, 'evidenceIds');
    for (const frontier of frontiers) {
      for (const evidenceId of Array.isArray(evidenceIds) ? evidenceIds : []) {
        if (typeof evidenceId !== 'string' || evidenceId.length === 0) continue;
        const previous = buckets[frontier].get(evidenceId);
        if (previous === undefined || item.score > previous)
          buckets[frontier].set(evidenceId, item.score);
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
