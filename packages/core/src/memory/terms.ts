import type { Token } from '../tokenize.js';

// Chinese, Japanese, Thai, Lao, Khmer, and Burmese have no space between words.
// Korean writes particles and verb endings without a space behind the word.
// The code points are written out, because Hermes does not know
// \p{Script=...} and engines differ in their Unicode version.
const UNSPACED = [
  '\\u0e00-\\u0eff', // Thai, Lao
  '\\u1000-\\u109f\\ua9e0-\\ua9ff\\uaa60-\\uaa7f', // Burmese
  '\\u1780-\\u17ff', // Khmer
  '\\u1100-\\u11ff\\ua960-\\ua97f\\uac00-\\ud7ff', // Hangul
  '\\u3031-\\u3035\\u3040-\\u30ff\\u31f0-\\u31ff\\u{1aff0}-\\u{1b16f}', // Kana
  '\\u3005-\\u3007\\u3021-\\u3029\\u3038-\\u303c', // Han numbers and repeat marks
  '\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\u{20000}-\\u{3ffff}', // Han
].join('');
const UNSPACED_RE = new RegExp(`[${UNSPACED}]`, 'u');
const RUN_RE = new RegExp(`[${UNSPACED}]+|[^${UNSPACED}]+`, 'gu');

/**
 * The terms of a question. A word in a script without spaces becomes its pairs
 * of neighbouring characters: 영수증 gives 영수 and 수증. Other words stay.
 */
export function questionTerms(tokens: readonly Token[]): string[] {
  return tokens.flatMap(({ term }) =>
    splitTerm(term, (chars) => (chars.length === 1 ? chars : pairsOf(chars)))
  );
}

/** The terms of a stored field: also each single character, for 책 or 茶. */
export function fieldTerms(tokens: readonly Token[]): string[] {
  return tokens.flatMap(({ term }) =>
    splitTerm(term, (chars) => [...chars, ...pairsOf(chars)])
  );
}

function splitTerm(
  term: string,
  termsOf: (chars: string[]) => string[]
): string[] {
  if (!UNSPACED_RE.test(term)) return [term];
  // tokenize() takes a Korean syllable apart. NFC puts it together again.
  const runs = term.normalize('NFC').match(RUN_RE) ?? [];
  return runs.flatMap((run) => {
    if (UNSPACED_RE.test(run)) return termsOf(Array.from(run));
    const word = run.replace(/^-+|(?<!-)-+$/g, '');
    return word ? [word] : [];
  });
}

function pairsOf(chars: readonly string[]): string[] {
  return chars.slice(1).map((char, index) => chars[index] + char);
}
