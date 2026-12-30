/**
 * Blind frontier generators for KAR Experiment 2.
 *
 * Inputs are the query string and, for the cue harvester, raw document
 * text. This module does not read labels, fact ids, required
 * frontiers, or any hand-authored opposing query.
 *
 * The cue list and the morphological operators were frozen before the
 * run. They are general English function cues and rewrites of the query's
 * own tokens. They are not a list of terms copied from hidden evidence.
 */

export const FRONTIER_VERSION = 'kar-frontier-blind-1';

const IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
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

function snapshotDenseArray(value, label) {
  if (!isArraySafe(value)) {
    throw new TypeError(`${label} must be an array`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new RangeError(`${label} has an invalid array length`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwnSafe(value, i)) {
      throw new TypeError(`${label} must not be a sparse array`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(`${label} element read failed`);
    }
    out.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} mutated during iteration`);
  }
  return out;
}

function extractTerms(tokenize, text) {
  const raw = tokenize(text);
  const items = snapshotDenseArray(raw, 'tokenize output');
  const terms = [];
  for (const token of items) {
    if (token !== null && typeof token === 'object') {
      const term = ownProp(token, 'term');
      if (typeof term === 'string') terms.push(term);
    }
  }
  return terms;
}

const CUES = [
  'cannot',
  'except',
  'unless',
  'notwithstanding',
  'prohibited',
  'forbidden',
  'waiver',
  'exception',
  'ineligible',
  'supersede',
  'superseded',
  'void',
];

const STOP = new Set([
  'that',
  'with',
  'from',
  'this',
  'under',
  'when',
  'only',
  'same',
  'text',
  'copy',
  'into',
  'than',
  'then',
  'them',
  'they',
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
]);

function contentTokens(tokenize, query) {
  const seen = new Set();
  const out = [];
  for (const term of extractTerms(tokenize, query)) {
    if (term.length < 4) continue;
    if (STOP.has(term)) continue;
    if (seen.has(term)) continue;
    seen.add(term);
    out.push(term);
  }
  return out;
}

/** Query-only rewrites. No corpus and no fixture metadata. */
export function morphologicalFrontier(query, tokenize) {
  if (typeof query !== 'string') {
    throw new TypeError('morphologicalFrontier query must be a string');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('morphologicalFrontier tokenize must be a function');
  }
  const tokens = contentTokens(tokenize, query);
  const pieces = [];
  for (const token of tokens) {
    pieces.push(`non-${token}`);
    pieces.push(`cannot ${token}`);
    pieces.push(`may not ${token}`);
    pieces.push(`no ${token}`);
    pieces.push(`${token} prohibited`);
    pieces.push(`without ${token}`);
  }
  return {
    version: FRONTIER_VERSION,
    kind: 'morphology',
    query: pieces.join(' '),
    terms: pieces,
  };
}

/** Closed-class cue query. The words are the frozen list, not harvested terms. */
export function cueFrontier() {
  return {
    version: FRONTIER_VERSION,
    kind: 'cues',
    query: CUES.join(' '),
    terms: CUES.slice(),
  };
}

/**
 * Terms that sit in a sentence containing a frozen cue.
 * Document order does not affect the counts. Ties break on the term string.
 */
export function harvestFrontier(query, texts, tokenize, limit = 8) {
  if (typeof query !== 'string') {
    throw new TypeError('harvestFrontier query must be a string');
  }
  if (typeof tokenize !== 'function') {
    throw new TypeError('harvestFrontier tokenize must be a function');
  }
  if (
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    Object.is(limit, -0) ||
    limit < 0
  ) {
    throw new RangeError(
      'harvestFrontier limit must be a non-negative integer'
    );
  }
  const textList = snapshotDenseArray(texts, 'harvestFrontier texts');
  const queryTerms = new Set(extractTerms(tokenize, query));
  const counts = new Map();
  let cueSentences = 0;
  for (const text of textList) {
    if (typeof text !== 'string') continue;
    const sentences = text.split(/(?<=[.?!])\s+/);
    for (const sentence of sentences) {
      const tokens = extractTerms(tokenize, sentence);
      if (!tokens.some((term) => CUES.includes(term))) continue;
      cueSentences += 1;
      const local = new Set(tokens);
      for (const term of local) {
        if (term.length < 4) continue;
        if (queryTerms.has(term)) continue;
        if (CUES.includes(term)) continue;
        if (STOP.has(term)) continue;
        counts.set(term, (counts.get(term) ?? 0) + 1);
      }
    }
  }
  const ranked = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
  );
  const selected = ranked.slice(0, limit);
  return {
    version: FRONTIER_VERSION,
    kind: 'cue-harvest',
    query: selected.map(([term]) => term).join(' '),
    terms: selected.map(([term, count]) => ({ term, count })),
    cueSentences,
    distinctTerms: counts.size,
  };
}
