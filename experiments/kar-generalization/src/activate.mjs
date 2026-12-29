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
const MAX_ARRAY_ITEMS = 100_000;
const MAX_TOTAL_ELEMENTS = 200_000;
const MAX_PHRASE_STEPS = 500_000;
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
  if (!isObjectRecord(record))
    return { ok: false, present: false, value: undefined };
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

function readFirstEvidenceId(value) {
  try {
    if (!Array.isArray(value)) return null;
    const length = value.length;
    if (!Number.isSafeInteger(length) || length <= 0) return null;
    if (!ownProp.call(value, 0)) return null;
    const first = value[0];
    return typeof first === 'string' && first.length > 0 ? first : null;
  } catch {
    return null;
  }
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
  const rawTokens = safeReadArray(raw, budget);
  if (!rawTokens.ok) {
    if (rawTokens.reason === 'limit' || rawTokens.reason === 'budget') {
      throw new RangeError('tokenize result exceeds maximum allowed length');
    }
    throw new TypeError('tokenize must return an array of token objects');
  }
  const terms = [];
  for (const token of rawTokens.items) {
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

function aliasHit(queryTokens, querySet, aliases, budget, phraseCtx) {
  const arr = safeReadArray(aliases, budget);
  if (!arr.ok) {
    if (arr.reason === 'budget' || arr.reason === 'limit') {
      throw new RangeError('activate aliases exceed maximum allowed element budget');
    }
    return false;
  }
  for (const alias of arr.items) {
    if (typeof alias !== 'string' || alias.length === 0) continue;
    chargePhrase(alias, phraseCtx.budget);
    if (alias.includes(' ')) {
      if (hasPhrase(queryTokens, alias, phraseCtx.starts, phraseCtx.budget, true)) return true;
    } else if (querySet.has(alias)) {
      return true;
    }
  }
  return false;
}

function frontierOf(relation) {
  if (typeof relation !== 'string') return null;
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
    throw new TypeError('activate requires a string query');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('activate requires a tokenize function');
  }
  const effectiveFlags = flags === undefined ? {} : flags;
  if (!isObjectRecord(effectiveFlags)) {
    throw new TypeError('activate flags must be an object');
  }

  const modeRead = safeOwnRead(effectiveFlags, 'mode');
  if (!modeRead.ok) {
    throw new TypeError('unreadable flags.mode');
  }
  const mode =
    modeRead.present && modeRead.value !== undefined ? modeRead.value : 'dual';
  if (typeof mode !== 'string' || !VALID_MODES.has(mode)) {
    const modeLabel = typeof mode === 'string' ? mode : typeof mode;
    throw new RangeError(`unsupported activation mode: ${modeLabel}`);
  }

  const paraphrasesRead = safeOwnRead(effectiveFlags, 'paraphrases');
  if (!paraphrasesRead.ok) {
    throw new TypeError('unreadable flags.paraphrases');
  }
  if (
    paraphrasesRead.present &&
    paraphrasesRead.value !== undefined &&
    typeof paraphrasesRead.value !== 'boolean'
  ) {
    throw new TypeError('activate flags.paraphrases must be a boolean');
  }
  const useParaphrases =
    !paraphrasesRead.present || paraphrasesRead.value !== false;

  const budget = { remaining: MAX_TOTAL_ELEMENTS };

  let rawClaims = [];
  if (artifact !== null && artifact !== undefined) {
    if (!isObjectRecord(artifact)) {
      throw new TypeError('activate artifact must be an object');
    }
    const claimsRead = safeOwnRead(artifact, 'claims');
    if (!claimsRead.ok) {
      throw new TypeError('unreadable artifact.claims');
    }
    if (
      claimsRead.present &&
      claimsRead.value !== undefined &&
      claimsRead.value !== null
    ) {
      const arr = safeReadArray(claimsRead.value, budget);
      if (!arr.ok) {
        if (arr.reason === 'limit' || arr.reason === 'budget') {
          throw new RangeError(
            'activate artifact.claims exceeds maximum allowed length'
          );
        }
        throw new TypeError('activate artifact.claims must be an array');
      }
      rawClaims = arr.items;
    }
  }

  const queryTokens = tokensOf(query, tokenize, budget);
  const querySet = new Set(queryTokens);
  const phraseCtx = {
    starts: indexTokens(queryTokens),
    budget: { remaining: MAX_PHRASE_STEPS },
  };

  const claims = [];
  for (const rawClaim of rawClaims) {
    if (!isObjectRecord(rawClaim)) continue;
    const idRead = safeOwnRead(rawClaim, 'id');
    const relationRead = safeOwnRead(rawClaim, 'relation');
    const evidenceRead = safeOwnRead(rawClaim, 'evidenceIds');
    if (
      !idRead.ok ||
      !idRead.present ||
      typeof idRead.value !== 'string' ||
      idRead.value.length === 0
    ) {
      continue;
    }
    if (
      !relationRead.ok ||
      !relationRead.present ||
      typeof relationRead.value !== 'string'
    ) {
      continue;
    }
    if (!evidenceRead.ok || !evidenceRead.present) continue;
    const docId = readFirstEvidenceId(evidenceRead.value);
    if (!docId) continue;

    const conceptRead = safeOwnRead(rawClaim, 'conceptId');
    const conceptId =
      conceptRead.ok &&
      conceptRead.present &&
      typeof conceptRead.value === 'string' &&
      conceptRead.value.length > 0
        ? conceptRead.value
        : null;

    const entityKey = useParaphrases ? 'entityAliases' : 'surfaceEntity';
    const actionKey = useParaphrases ? 'actionAliases' : 'surfaceAction';
    const entityRead = safeOwnRead(rawClaim, entityKey);
    const actionRead = safeOwnRead(rawClaim, actionKey);

    claims.push({
      id: idRead.value,
      relation: relationRead.value,
      docId,
      conceptId,
      entityAliases:
        entityRead.ok && entityRead.present ? entityRead.value : [],
      actionAliases:
        actionRead.ok && actionRead.present ? actionRead.value : [],
    });
  }

  const seeds = [];
  for (const claim of claims) {
    const entityHit = aliasHit(queryTokens, querySet, claim.entityAliases, budget, phraseCtx);
    const actionHit = aliasHit(queryTokens, querySet, claim.actionAliases, budget, phraseCtx);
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
    if (!existing || item.score > existing.score) {
      buckets[frontier].set(docId, { id: docId, score: item.score });
    }
  }
  const frontiers = {};
  for (const [name, bucket] of Object.entries(buckets)) {
    frontiers[name] = [...bucket.values()]
      .sort((a, b) => b.score - a.score || compareText(a.id, b.id))
      .map((item) => item.id);
  }
  return { frontiers };
}
