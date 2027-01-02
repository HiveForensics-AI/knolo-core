import { normalize } from './tokenize.js';

type Match = { word: string; start: number; end: number };

// Thai, Korean, Japanese, Chinese and others. Most have no space between words,
// and Korean writes particles behind the word: 환불 (refund) is in 환불은.
const UNSPACED = /[\u0e00-\u{10ffff}]/u;
const LETTER_OR_DIGIT = /^(?![\u0e00-\uffff])[\p{L}\p{N}]$/u;

/** The time grows with question times text, so a long question is cut. */
const MAX_QUESTION = 4_000;

/**
 * Where a text that is cut to `width` characters has to begin to show the most
 * words of the question. 0 when the text is short or has none of the words.
 */
export function passageStart(
  text: string,
  question: string,
  width: number
): number {
  if (text.length <= width) return 0;
  const best = bestWindow(
    findWords(text, wordsOf(question.slice(0, MAX_QUESTION))),
    width
  );
  return best ? startOf(text, best.start, best.end, width) : 0;
}

/** The words as the search compares them: without case and accents. */
function wordsOf(question: string): Set<string> {
  const words = new Set<string>();
  for (const word of question.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    // normalize() takes a Korean syllable apart. NFC puts it together again.
    const chars = Array.from(normalize(word).normalize('NFC'));
    if (chars.length === 1 || !UNSPACED.test(chars.join('')))
      words.add(normalize(word));
    else chars.slice(1).forEach((c, i) => words.add(normalize(chars[i] + c)));
  }
  words.delete('');
  return words;
}

function normalizeWithOffsets(text: string): {
  normal: string;
  offsets: number[];
} {
  const known = new Map<string, string>();
  const pieces: string[] = [];
  const offsets: number[] = [];
  let at = 0;
  for (const char of text) {
    let piece = known.get(char);
    if (piece === undefined) known.set(char, (piece = normalize(char)));
    pieces.push(piece);
    for (let i = 0; i < piece.length; i++) offsets.push(at);
    at += char.length;
  }
  offsets.push(at);
  return { normal: pieces.join(''), offsets };
}

function findWords(text: string, words: Set<string>): Match[] {
  const { normal, offsets } = normalizeWithOffsets(text);
  const inWord = (index: number) => LETTER_OR_DIGIT.test(normal[index] ?? '');
  const matches: Match[] = [];
  for (const word of words) {
    const anywhere = UNSPACED.test(word);
    let index = normal.indexOf(word);
    while (index >= 0) {
      const end = index + word.length;
      if (anywhere || (!inWord(index - 1) && !inWord(end)))
        matches.push({ word, start: offsets[index], end: offsets[end] });
      index = normal.indexOf(word, end);
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

const weight = ({ word }: Match) => Math.min(word.length, 8);

/** Different words count, and long words more than short ones such as "the". */
function bestWindow(
  matches: Match[],
  width: number
): { start: number; end: number } | undefined {
  const inside = new Map<string, number>();
  let best: { start: number; end: number } | undefined;
  let bestScore = 0;
  let score = 0;
  let first = 0;
  for (const match of matches) {
    const count = inside.get(match.word) ?? 0;
    inside.set(match.word, count + 1);
    if (count === 0) score += weight(match);
    // Drop what does not fit, and a word at the start that comes again later.
    while (matches[first] !== match) {
      const { word, start } = matches[first];
      const left = inside.get(word)! - 1;
      if (left === 0 && match.end - start <= width) break;
      inside.set(word, left);
      if (left === 0) score -= weight(matches[first]);
      first++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = { start: matches[first].start, end: match.end };
    }
  }
  return best;
}

/** The start of a line or sentence, when the words still fit behind it. */
function startOf(
  text: string,
  first: number,
  last: number,
  width: number
): number {
  const earliest = Math.max(0, last - width);
  if (earliest === 0) return 0;
  const lead = text.slice(earliest, first);
  const starts = Array.from(
    lead.matchAll(/\n\s*|[.!?]\s+|[。！？]\s*/gu),
    (m) => earliest + m.index! + m[0].length
  );
  // A long line without a sentence end: begin a few words before the match.
  if (starts.length === 0)
    return first - (/\s(\S.*)$/su.exec(lead.slice(-40))?.[1].length ?? 0);
  // Near the end of the text, begin earlier to fill the snippet.
  const full = starts.filter((start) => text.length - start >= width);
  return full[full.length - 1] ?? starts[0];
}
