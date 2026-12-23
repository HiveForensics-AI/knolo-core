/**
 * Deterministic query-time activation over a frozen generalized artifact.
 * No model calls. A claim is seeded only by the mode below.
 * The default mode requires both an entity alias and an action alias.
 */

const SUPPORT = new Set(['supports', 'permits', 'requires', 'equivalent']);
const OPPOSITION = new Set(['prohibits', 'contradicts']);
const QUALIFIER = new Set(['qualifies', 'excepts']);
const TEMPORAL = new Set(['valid_before', 'valid_after', 'applies_to', 'supersedes', 'overrides']);
const VALID_MODES = new Set(['dual', 'action-only', 'entity-only', 'siblings']);
const HAS_OWN = Object.prototype.hasOwnProperty;

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
    if (token && typeof token === 'object' && typeof token.term === 'string' && token.term.length > 0) {
      out.push(token.term);
    }
  }
  return out;
}

function hasPhrase(tokens, phrase) {
  const parts = phrase.split(' ').filter(Boolean);
  if (parts.length === 0) return false;
  outer: for (let index = 0; index <= tokens.length - parts.length; index += 1) {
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
  const rawClaims = isPlainRecord(artifact) ? ownProp(artifact, 'claims') : undefined;
  const claims = (Array.isArray(rawClaims) ? rawClaims : []).filter(
    (claim) =>
      isPlainRecord(claim) &&
      typeof ownProp(claim, 'id') === 'string' &&
      Array.isArray(ownProp(claim, 'evidenceIds')) &&
      claim.evidenceIds.length > 0
  );
  const seeds = [];
  for (const claim of claims) {
    const entityAliases = useParaphrases ? ownProp(claim, 'entityAliases') : ownProp(claim, 'surfaceEntity');
    const actionAliases = useParaphrases ? ownProp(claim, 'actionAliases') : ownProp(claim, 'surfaceAction');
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
      if (typeof conceptId !== 'string' || !concepts.has(conceptId) || selected.has(claim.id)) continue;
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
    if (!existing || item.score > existing.score || (item.score === existing.score && docId < existing.id)) {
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
