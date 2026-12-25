import { MULTILINGUAL_V2_ID } from './analyzer.js';
import type { Pack } from './pack.js';
import { ngramSet } from './quality/similarity.js';
import { normalize, tokenize, type Token } from './tokenize.js';

/** How the analyzer profile of a pack turns text into terms. */
export type TextAnalysis = {
  normalize: (text: string) => string;
  /** Terms that the index stores, with their positions. */
  tokenize: (text: string) => Token[];
  /** Terms that a question looks up. */
  queryTerms: (text: string) => string[];
  /** Units that a required phrase must find next to each other. */
  phraseUnits: (text: string) => string[];
  /** True for a piece of unspaced text, which is not a word of its own. */
  isFragment: (term: string) => boolean;
  /** Compares two hits for near-duplicates. Undefined: the default of diversifyAndDedupe. */
  createSimilarity: () =>
    ((a: { text: string }, b: { text: string }) => number) | undefined;
};

const termsOf = (text: string): string[] => tokenize(text).map((t) => t.term);

const SPACED_WORDS: TextAnalysis = {
  normalize,
  tokenize,
  queryTerms: termsOf,
  phraseUnits: termsOf,
  isFragment: () => false,
  createSimilarity: () => undefined,
};

// Chinese, Japanese, Thai, Lao, Khmer, and Burmese have no space between words.
// Korean writes particles and verb endings without a space behind the word.
// The code points are written out, so every engine splits a text the same way,
// whatever its Unicode version. Hermes does not know \p{Script=...} either.
const UNSPACED = [
  '\\u0e00-\\u0eff', // Thai, Lao
  '\\u1000-\\u109f\\ua9e0-\\ua9ff\\uaa60-\\uaa7f', // Burmese
  '\\u1780-\\u17ff', // Khmer
  '\\u1100-\\u11ff\\ua960-\\ua97f\\uac00-\\ud7ff', // Hangul
  '\\u3031-\\u3035\\u3040-\\u30ff\\u31f0-\\u31ff\\u{1aff0}-\\u{1b16f}', // Kana
  '\\u3005-\\u3007\\u3021-\\u3029\\u3038-\\u303c', // Han numbers and repeat marks
  '\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\u{20000}-\\u{3ffff}', // Han
].join('');
const UNSPACED_START_RE = new RegExp(`^[${UNSPACED}]`, 'u');
const RUN_RE = new RegExp(
  `[${UNSPACED}][${UNSPACED}\\p{M}]*|[^${UNSPACED}]+`,
  'gu'
);
/** One character with its vowel signs and tone marks. */
const UNIT_RE = new RegExp(`[${UNSPACED}]\\p{M}*`, 'gu');

const ASCII_RE = /^[\0-\x7f]*$/;
/** Soft hyphens, joiners, zero-width spaces, and variation selectors. */
const INVISIBLE_RE =
  /[\u00ad\u034f\u061c\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\u{e0000}-\u{e0fff}]/gu;
// Accents, Arabic vowel marks, and Hebrew points are optional in a search. A
// vowel sign of Hindi, Bengali, Tamil, or Thai and the two voiced sound marks
// of Japanese make another word, so they stay.
const OPTIONAL_MARK_RE =
  /(?=[\u0300-\u036f\u0483-\u0489\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0711\u0730-\u074a\u0897-\u089f\u08ca-\u08ff\u0951-\u0954\u1ab0-\u1aff\u1cd0-\u1cff\u1dc0-\u1dff\u20d0-\u20ff\u2de0-\u2dff\ufe20-\ufe2f])\p{M}/gu;

function normalizeV2(text: string): string {
  if (typeof text !== 'string' || ASCII_RE.test(text)) return normalize(text);
  return text
    .replace(INVISIBLE_RE, '')
    .normalize('NFKD')
    .replace(OPTIONAL_MARK_RE, '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ');
}

/** Spaced words as strings, and each run of unspaced text as a list of units. */
function splitRuns(text: string): Array<string | string[]> {
  const runs: Array<string | string[]> = [];
  for (const word of normalizeV2(text).split(/\s+/).filter(Boolean)) {
    const parts = word.match(RUN_RE) ?? [];
    for (const part of parts) {
      if (UNSPACED_START_RE.test(part)) {
        runs.push(part.match(UNIT_RE) ?? []);
      } else if (parts.length === 1) {
        runs.push(part);
      } else {
        const bare = part.replace(/^-+|(?<!-)-+$/g, '');
        if (bare) runs.push(bare);
      }
    }
  }
  return runs;
}

/** Like ngramSet(), which drops the vowel signs. The same set for English. */
function fiveGrams(text: string): Set<string> {
  const normalized = normalizeV2(text);
  if (normalized === normalize(text)) return ngramSet(text);
  const chars = Array.from(normalized.trim());
  const count = Math.max(1, chars.length - 4);
  return new Set(
    Array.from({ length: count }, (_, i) => chars.slice(i, i + 5).join(''))
  );
}

const MULTILINGUAL_V2: TextAnalysis = {
  normalize: normalizeV2,
  // The index has each unit and each pair of neighbours. A question for one
  // character finds it, and a longer question looks up pairs only.
  tokenize: (text) => {
    const tokens: Token[] = [];
    let pos = 0;
    for (const run of splitRuns(text)) {
      if (typeof run === 'string') {
        tokens.push({ term: run, pos: pos++ });
        continue;
      }
      for (let i = 0; i < run.length; i++, pos++) {
        tokens.push({ term: run[i], pos });
        if (i + 1 < run.length) tokens.push({ term: run[i] + run[i + 1], pos });
      }
    }
    return tokens;
  },
  queryTerms: (text) =>
    splitRuns(text).flatMap((run) =>
      typeof run === 'string' || run.length === 1
        ? run
        : run.slice(1).map((unit, i) => run[i] + unit)
    ),
  phraseUnits: (text) => splitRuns(text).flat(),
  isFragment: (term) => UNSPACED_START_RE.test(term),
  createSimilarity: () => {
    const gramsByText = new Map<string, Set<string>>();
    const gramsOf = (text: string): Set<string> => {
      let grams = gramsByText.get(text);
      if (!grams) gramsByText.set(text, (grams = fiveGrams(text)));
      return grams;
    };
    return (left, right) => {
      const a = gramsOf(left.text);
      const b = gramsOf(right.text);
      if (a.size === 0 && b.size === 0) return 1;
      let shared = 0;
      for (const gram of a) if (b.has(gram)) shared++;
      return shared / (a.size + b.size - shared);
    };
  },
};

export function textAnalysis(analyzerId: string | undefined): TextAnalysis {
  return analyzerId === MULTILINGUAL_V2_ID ? MULTILINGUAL_V2 : SPACED_WORDS;
}

export function textAnalysisOf(pack: Pack): TextAnalysis {
  return textAnalysis(pack.meta?.analyzer?.id);
}
