const WINDOW = 200;
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
// Languages without spaces between words, and Korean, which writes particles
// behind the word: 환불 (refund) is in 환불은.
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/**
 * Returns the text from the place that answers the question best: the 200
 * characters with the most words of the question. Without a match, or for a
 * short text, it returns the text itself.
 *
 * insideWords finds a word inside a longer one, as EQL SEARCH does.
 */
export function passageFor(text, question, { insideWords = false } = {}) {
  if (text.replace(/\s+/gu, ' ').length <= WINDOW) return text;
  const matches = findWords(text, wordsOf(question), insideWords);
  const best = bestWindow(matches);
  return best ? text.slice(startOf(text, best.start, best.end)) : text;
}

function wordsOf(question) {
  const words = new Set();
  for (const [word] of question.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const chars = Array.from(fold(word).normalize('NFC'));
    if (!UNSPACED.test(word) || chars.length === 1) words.add(word);
    else chars.slice(1).forEach((c, i) => words.add(chars[i] + c));
  }
  return words;
}

/** Accents and case do not count, as in the search. */
function fold(text) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

function foldWithOffsets(text) {
  let folded = '';
  const offsets = [];
  let at = 0;
  for (const char of text) {
    const piece = char < '\x80' ? char.toLowerCase() : fold(char);
    folded += piece;
    for (let i = 0; i < piece.length; i++) offsets.push(at);
    at += char.length;
  }
  offsets.push(at);
  return { folded, offsets };
}

function findWords(text, words, insideWords) {
  const { folded, offsets } = foldWithOffsets(text);
  const isWordChar = (index) => LETTER_OR_DIGIT.test(folded[index] ?? '');
  const matches = [];
  for (const word of words) {
    const needle = foldWithOffsets(word).folded;
    if (!needle) continue;
    const anywhere = insideWords || UNSPACED.test(word);
    let from = 0;
    let index;
    while ((index = folded.indexOf(needle, from)) >= 0) {
      const end = index + needle.length;
      if (anywhere || (!isWordChar(index - 1) && !isWordChar(end)))
        matches.push({ word, start: offsets[index], end: offsets[end] });
      from = end;
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

/** Different words count, and long words more than short ones such as "the". */
function bestWindow(matches) {
  let best;
  for (let i = 0; i < matches.length; i++) {
    const { start } = matches[i];
    const seen = new Set();
    let score = 0;
    let end = start;
    for (let j = i; j < matches.length; j++) {
      const match = matches[j];
      if (match.end - start > WINDOW) break;
      if (seen.has(match.word)) continue;
      seen.add(match.word);
      score += UNSPACED.test(match.word) ? 4 : Math.min(match.word.length, 8);
      end = match.end;
    }
    // The same words from a later start: more room for the text behind them.
    const tighter = score === best?.score && end === best.end;
    if (!best || score > best.score || tighter) best = { start, end, score };
  }
  return best;
}

/** The start of the line or sentence, when the matches still fit behind it. */
function startOf(text, first, last) {
  const earliest = Math.max(0, last - WINDOW);
  const lead = text.slice(earliest, first);
  const starts = [...lead.matchAll(/\n\s*|[.!?]\s+|[。！？]\s*/gu)].map(
    (m) => earliest + m.index + m[0].length
  );
  if (earliest === 0) starts.unshift(0);
  // A long line without a sentence end: begin with a few words before the match.
  if (starts.length === 0)
    return first - lead.slice(-40).match(/(?:(?<=\s)\S.*)?$/su)[0].length;
  // Near the end of the text, begin earlier to fill the snippet.
  const full = starts.findLast((start) => text.length - start >= WINDOW);
  return full ?? starts[0];
}
