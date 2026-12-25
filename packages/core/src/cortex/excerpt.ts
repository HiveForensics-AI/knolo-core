import { normalize } from '../tokenize.js';

const MIN_PREFIX_LENGTH = 4;
const MAX_LEAD_CHARS = 80;
const COMMON_WORDS = new Set(
  (
    'a about an and any are as at be been but by can could did do does for ' +
    'from had has have how i if in into is it its may me my no not of on or ' +
    'our should so than that the their them then there these they this those ' +
    'to was we were what when where which who why will with would you your'
  ).split(' ')
);

type Match = { start: number; end: number; term: number };

/**
 * Cut the part of a text that a query is about, at most `maxChars` long.
 * Terms that are rare in the text count for more, and words such as "how" do
 * not count. The start of the text wins a tie.
 */
export function matchingExcerpt(
  text: string,
  query: string,
  maxChars: number
): string {
  if (text.length <= maxChars) return text;
  const matches = findMatches(text, query);
  const frequency = new Map<number, number>();
  for (const { term } of matches)
    frequency.set(term, (frequency.get(term) ?? 0) + 1);

  // Slide a window over the matches, keeping the match count of each term.
  const inside = new Map<number, number>();
  let best = 0;
  let bestScore = 0;
  let first = 0;
  let next = 0;
  for (const start of [
    0,
    ...matches.map((match) => entry(text, match.start)),
  ]) {
    while (next < matches.length && matches[next]!.end <= start + maxChars)
      count(inside, matches[next++]!.term, 1);
    while (first < next && matches[first]!.start < start)
      count(inside, matches[first++]!.term, -1);
    let score = 0;
    for (const [term, found] of inside)
      if (found > 0) score += 1 / frequency.get(term)!;
    if (score > bestScore) {
      best = start;
      bestScore = score;
    }
  }
  return truncateExcerpt(text.slice(best), maxChars);
}

export function truncateExcerpt(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;
  const before = text.charCodeAt(maxChars - 1);
  const after = text.charCodeAt(maxChars);
  const splitsPair =
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? maxChars - 1 : maxChars);
}

/** Find query words in the text. A long enough word also matches as a prefix. */
function findMatches(text: string, query: string): Match[] {
  const asked = [...new Set(words(query).map((word) => word.text))];
  const topic = asked.filter((word) => !COMMON_WORDS.has(word));
  const terms = topic.length > 0 ? topic : asked;
  const known = new Map<string, number>();
  const matches: Match[] = [];
  for (const word of words(text)) {
    let term = known.get(word.text);
    if (term === undefined) {
      term = terms.indexOf(word.text);
      if (term < 0)
        term = terms.findIndex(
          (item) =>
            item.length >= MIN_PREFIX_LENGTH && word.text.startsWith(item)
        );
      known.set(word.text, term);
    }
    if (term >= 0) matches.push({ start: word.start, end: word.end, term });
  }
  return matches;
}

function words(
  text: string
): Array<{ text: string; start: number; end: number }> {
  return Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (match) => ({
    text: normalize(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** Start at the line of a match, or a few words before it in a long line. */
function entry(text: string, match: number): number {
  const line = text.lastIndexOf('\n', match - 1) + 1;
  if (match - line <= MAX_LEAD_CHARS) return match === 0 ? 0 : line;
  const space = text.slice(match - MAX_LEAD_CHARS, match).search(/\s\S/u);
  return space < 0 ? match : match - MAX_LEAD_CHARS + space + 1;
}

function count(
  inside: Map<number, number>,
  term: number,
  change: number
): void {
  inside.set(term, (inside.get(term) ?? 0) + change);
}
