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
const FLAG_KEYS = ['aliases', 'typed', 'reverse', 'exceptions', 'temporal'];
const MAX_ARRAY_ITEMS = 100_000;
const MAX_TOTAL_ELEMENTS = 200_000;
const MAX_PHRASE_STEPS = 500_000;
const MAX_INPUT_CHARS = 2_000_000;
const ownProp = Object.prototype.hasOwnProperty;

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isObjectRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function safeOwnRead(record, key) {
  if (!isObjectRecord(record)) {
    return { ok: false, present: false, value: undefined };
  }
  try {
    if (!ownProp.call(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false, present: false, value: undefined };
  }
}

function safeReadArray(value, budget, maxLength = MAX_ARRAY_ITEMS) {
  try {
    if (!Array.isArray(value)) {
      return { ok: false, reason: 'not-array', items: [] };
    }
    const length = value.length;
    if (!Number.isSafeInteger(length) || length < 0) {
      return { ok: false, reason: 'not-array', items: [] };
    }
    if (length > 0 && !ownProp.call(value, 0)) {
      return { ok: false, reason: 'sparse', items: [] };
    }
    if (length > maxLength) {
      return { ok: false, reason: 'limit', items: [] };
    }
    const items = [];
    for (let index = 0; index < length; index += 1) {
      if (!ownProp.call(value, index)) {
        return { ok: false, reason: 'sparse', items: [] };
      }
      if (budget) {
        if (budget.remaining <= 0) {
          return { ok: false, reason: 'budget', items: [] };
        }
        budget.remaining -= 1;
      }
      items.push(value[index]);
    }
    return { ok: true, reason: null, items };
  } catch {
    return { ok: false, reason: 'unreadable', items: [] };
  }
}

function readStringArray(record, key, budget) {
  const field = safeOwnRead(record, key);
  if (
    !field.ok ||
    !field.present ||
    field.value === undefined ||
    field.value === null
  ) {
    return [];
  }
  const list = safeReadArray(field.value, budget);
  if (!list.ok) {
    if (list.reason === 'budget' || list.reason === 'limit') {
      throw new RangeError(
        `artifact.${key} exceeds maximum allowed element budget`
      );
    }
    return [];
  }
  const out = [];
  for (const entry of list.items) {
    if (typeof entry === 'string' && entry.length > 0) out.push(entry);
  }
  return out;
}

function readOptionalString(record, key) {
  const field = safeOwnRead(record, key);
  if (!field.ok || !field.present || typeof field.value !== 'string') return '';
  return field.value;
}

function normalizeFlags(rawFlags) {
  if (rawFlags === undefined) {
    return {
      aliases: true,
      typed: true,
      reverse: true,
      exceptions: true,
      temporal: true,
    };
  }
  if (!isObjectRecord(rawFlags)) {
    throw new TypeError('flags must be an object');
  }
  const normalized = {
    aliases: true,
    typed: true,
    reverse: true,
    exceptions: true,
    temporal: true,
  };
  for (const key of FLAG_KEYS) {
    const read = safeOwnRead(rawFlags, key);
    if (!read.ok) {
      throw new TypeError(`Unable to read flag "${key}"`);
    }
    if (!read.present || read.value === undefined) continue;
    if (typeof read.value !== 'boolean') {
      throw new TypeError(`Flag "${key}" must be a boolean`);
    }
    normalized[key] = read.value;
  }
  return normalized;
}

function tokensOf(text, tokenize, budget) {
  let raw;
  try {
    raw = tokenize(text);
  } catch (err) {
    if (err instanceof Error && !(err instanceof TypeError)) {
      throw err;
    }
    throw new TypeError('tokenize threw while processing text', { cause: err });
  }
  const list = safeReadArray(raw, budget);
  if (!list.ok) {
    if (list.reason === 'limit' || list.reason === 'budget') {
      throw new RangeError('tokenize result exceeds maximum allowed length');
    }
    throw new TypeError('tokenize must return an array of token objects');
  }
  const terms = [];
  for (const token of list.items) {
    const termRead = safeOwnRead(token, 'term');
    if (
      termRead.ok &&
      termRead.present &&
      typeof termRead.value === 'string' &&
      termRead.value.length > 0
    ) {
      terms.push(termRead.value);
    }
  }
  return terms;
}

function indexTokens(tokens) {
  const starts = new Map();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    let list = starts.get(token);
    if (!list) {
      list = [];
      starts.set(token, list);
    }
    list.push(index);
  }
  return starts;
}

function chargePhrase(phrase, phraseBudget) {
  // Charge the scan/split cost up front so huge phrases cannot be scanned or
  // allocated before the work budget is checked.
  phraseBudget.remaining -= Math.max(1, phrase.length);
  if (phraseBudget.remaining < 0) {
    throw new RangeError('phrase matching exceeds maximum allowed work budget');
  }
}

function hasPhrase(tokens, phrase, starts, phraseBudget, precharged = false) {
  if (!precharged) chargePhrase(phrase, phraseBudget);
  const parts = phrase.split(' ').filter(Boolean);
  if (parts.length === 0) return false;
  const candidates = starts.get(parts[0]);
  if (!candidates) return false;
  const lastStart = tokens.length - parts.length;
  for (const index of candidates) {
    if (index > lastStart) break;
    let matched = true;
    for (let offset = 1; offset < parts.length; offset += 1) {
      if (phraseBudget.remaining <= 0) {
        throw new RangeError('phrase matching exceeds maximum allowed work budget');
      }
      phraseBudget.remaining -= 1;
      if (tokens[index + offset] !== parts[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function contentTokens(text, tokenize, budget) {
  return tokensOf(text, tokenize, budget).filter(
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

function sanitizeClaims(rawClaims, budget) {
  const claims = [];
  const seenIds = new Set();
  for (const entry of rawClaims) {
    if (!isObjectRecord(entry)) continue;
    const idRead = safeOwnRead(entry, 'id');
    if (
      !idRead.ok ||
      !idRead.present ||
      typeof idRead.value !== 'string' ||
      idRead.value.length === 0
    ) {
      continue;
    }
    if (seenIds.has(idRead.value)) continue;
    seenIds.add(idRead.value);
    claims.push({
      id: idRead.value,
      subject: readOptionalString(entry, 'subject'),
      object: readOptionalString(entry, 'object'),
      predicate: readOptionalString(entry, 'predicate'),
      aliases: readStringArray(entry, 'aliases', budget),
      evidenceIds: readStringArray(entry, 'evidenceIds', budget),
    });
  }
  return claims;
}

function sanitizeEdges(rawEdges) {
  const edges = [];
  for (const entry of rawEdges) {
    if (!isObjectRecord(entry)) continue;
    const fromRead = safeOwnRead(entry, 'from');
    const toRead = safeOwnRead(entry, 'to');
    const relRead = safeOwnRead(entry, 'relation');
    if (
      !fromRead.ok ||
      !fromRead.present ||
      typeof fromRead.value !== 'string' ||
      fromRead.value.length === 0 ||
      !toRead.ok ||
      !toRead.present ||
      typeof toRead.value !== 'string' ||
      toRead.value.length === 0 ||
      !relRead.ok ||
      !relRead.present ||
      typeof relRead.value !== 'string' ||
      relRead.value.length === 0
    ) {
      continue;
    }
    edges.push({
      from: fromRead.value,
      to: toRead.value,
      relation: relRead.value,
    });
  }
  return edges;
}

/**
 * @param {object} flags aliases, typed, reverse, exceptions, temporal. Omitted means enabled.
 * `typed: false` keeps direct seeds and does not walk edges.
 */
export function activate(query, artifact, tokenize, flags = {}) {
  if (typeof query !== 'string') {
    throw new TypeError('query must be a string');
  }
  if (query.length > MAX_INPUT_CHARS) {
    throw new RangeError('query exceeds maximum allowed character budget');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('tokenize must be a function');
  }
  const resolvedFlags = normalizeFlags(flags);
  const budget = { remaining: MAX_TOTAL_ELEMENTS };

  let rawClaims = [];
  let rawEdges = [];
  if (artifact !== null && artifact !== undefined) {
    if (!isObjectRecord(artifact)) {
      throw new TypeError('artifact must be an object');
    }

    const claimsField = safeOwnRead(artifact, 'claims');
    if (!claimsField.ok) {
      throw new TypeError('Unable to read artifact.claims');
    }
    if (
      claimsField.present &&
      claimsField.value !== undefined &&
      claimsField.value !== null
    ) {
      const rawClaimsList = safeReadArray(claimsField.value, budget);
      if (!rawClaimsList.ok) {
        if (
          rawClaimsList.reason === 'limit' ||
          rawClaimsList.reason === 'budget'
        ) {
          throw new RangeError('artifact.claims exceeds maximum allowed length');
        }
        throw new TypeError('artifact.claims must be an array');
      }
      rawClaims = rawClaimsList.items;
    }

    const edgesField = safeOwnRead(artifact, 'edges');
    if (!edgesField.ok) {
      throw new TypeError('Unable to read artifact.edges');
    }
    if (
      edgesField.present &&
      edgesField.value !== undefined &&
      edgesField.value !== null
    ) {
      const rawEdgesList = safeReadArray(edgesField.value, budget);
      if (!rawEdgesList.ok) {
        if (
          rawEdgesList.reason === 'limit' ||
          rawEdgesList.reason === 'budget'
        ) {
          throw new RangeError('artifact.edges exceeds maximum allowed length');
        }
        throw new TypeError('artifact.edges must be an array');
      }
      rawEdges = rawEdgesList.items;
    }
  }

  const queryTokens = tokensOf(query, tokenize, budget);
  const querySet = new Set(queryTokens);
  const phraseCtx = {
    starts: indexTokens(queryTokens),
    budget: { remaining: MAX_PHRASE_STEPS },
  };
  const claims = sanitizeClaims(rawClaims, budget);
  const edges = sanitizeEdges(rawEdges);
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  const outgoing = new Map();
  const incoming = new Map();
  const claimRelations = new Map();
  for (const edge of edges) {
    const droppedFamily =
      (resolvedFlags.exceptions === false && QUALIFIER.has(edge.relation)) ||
      (resolvedFlags.temporal === false && TEMPORAL.has(edge.relation));
    if (!droppedFamily) {
      if (!claimRelations.has(edge.from)) {
        claimRelations.set(edge.from, new Set());
      }
      claimRelations.get(edge.from).add(edge.relation);
    }
    if (resolvedFlags.typed === false || droppedFamily) continue;
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    outgoing.get(edge.from).push(edge);
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }

  const textCtx = { remaining: MAX_INPUT_CHARS };
  const seeds = [];
  const seedScore = new Map();
  for (const claim of claims) {
    let score = 0;
    if (resolvedFlags.aliases !== false) {
      for (const alias of claim.aliases) {
        chargePhrase(alias, phraseCtx.budget);
        if (alias.includes(' ')) {
          if (hasPhrase(queryTokens, alias, phraseCtx.starts, phraseCtx.budget, true)) {
            score += 2;
          }
        } else if (querySet.has(alias)) {
          score += 2;
        }
      }
    }
    textCtx.remaining -=
      claim.subject.length + claim.object.length + claim.predicate.length + 2;
    if (textCtx.remaining < 0) {
      throw new RangeError('activate claim text exceeds maximum allowed character budget');
    }
    for (const token of contentTokens(
      `${claim.subject} ${claim.object} ${claim.predicate}`,
      tokenize,
      budget
    )) {
      if (querySet.has(token)) score += 1;
    }
    if (score > 0) {
      seeds.push(claim.id);
      seedScore.set(claim.id, score);
    }
  }
  seeds.sort(compareText);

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
    if (resolvedFlags.reverse === false) continue;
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
      .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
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
