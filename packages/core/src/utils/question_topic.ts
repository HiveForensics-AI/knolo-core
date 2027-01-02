/** Punctuation written around a word in a question, not marks inside it such as `node.js`. */
const PUNCTUATION_BEFORE = '([{"\'\u2018\u201c\u00bf\u00a1';
const PUNCTUATION_AFTER =
  ')]}"\'\u2019\u201d?!.,;:\u2026\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f';

const words = (list: string): Set<string> => new Set(list.split(' '));
const ASKING = words('how what when where which who whom whose why');
const VERBS = words(
  'am are be can could did do does had has have is may might must shall should was were will would'
);
const SOMEONE = words(
  'a an any he i it my our she that the their there these they this those we you your'
);
/** Words that phrase a question. They say nothing about its topic. */
const QUESTION_WORDS = new Set([
  ...ASKING,
  ...VERBS,
  ...SOMEONE,
  ...words(
    "about and as at been by for from how's i'm i've if in into it's its me of on or please so tell than that's " +
      "them then there's to us we what's when's where's who's why's with"
  ),
]);

/**
 * The part of a question that a search looks for: "How do refunds work?" gives
 * "refunds work?". With the other words a V4 pack ranks pages by `how` and `do`,
 * and a V5 image finds nothing, because a chunk must have every word.
 *
 * Only a question is changed, not a search such as "A record" or "May report".
 * Quoted parts stay, and so do the last word ("a will") and words with a capital
 * letter inside a sentence ("IT", "May").
 */
export function topicOfQuestion(text: string): string {
  // The same quotation marks as in parsePhrases().
  const parts =
    text.match(
      /["\u201c\u201d\u201e][^"\u201c\u201d\u201e]*["\u201c\u201d]|[^\s"\u201c\u201d\u201e]+/gu
    ) ?? [];
  const terms = parts.map((part, index) =>
    termOf(part, index === 0 || endsSentence(parts[index - 1]))
  );
  if (!isQuestion(terms, text)) return text;
  const last = parts.map((part) => bareWord(part) !== '').lastIndexOf(true);
  const topic = parts.filter(
    (_, index) =>
      index === last ||
      !QUESTION_WORDS.has(terms[index]) ||
      // "Do I pay?", but "Type I error"
      (terms[index] === 'i' &&
        index > 0 &&
        !endsSentence(parts[index - 1]) &&
        !QUESTION_WORDS.has(terms[index - 1]))
  );
  return topic.length < parts.length ? topic.join(' ') : text;
}

/** "how to", "which ... does", "what's", "can you", "is the", "tell me", or "Are ...?". */
function isQuestion(terms: string[], text: string): boolean {
  let asking = false;
  for (const [index, term] of terms.entries()) {
    const next = terms[index + 1] ?? '';
    if (asking && VERBS.has(term)) return true;
    if (ASKING.has(term)) asking = true;
    if (
      (ASKING.has(term) && next === 'to') ||
      (/^(?:how|what|when|where|who|why)'s$/u.test(term) && next !== '') ||
      (VERBS.has(term) && SOMEONE.has(next)) ||
      (term === 'tell' && (next === 'me' || next === 'us'))
    ) {
      return true;
    }
  }
  return VERBS.has(terms[0]) && terms[0] !== 'may' && text.includes('?');
}

/** The word in lower case. A quoted part and a name such as "IT" give no question word. */
function termOf(part: string, first: boolean): string {
  if (/^["\u201c\u201d\u201e]/u.test(part)) return '';
  const word = bareWord(part).replace('\u2019', "'");
  return first || /^I(?!\p{L})/u.test(word)
    ? word.charAt(0).toLowerCase() + word.slice(1)
    : word;
}

function endsSentence(part: string): boolean {
  return /[.?!]$/u.test(part) && !/^(?:dr|mrs?|ms|prof|st|vs)\.$/iu.test(part);
}

/** The word without the punctuation around it. */
export function bareWord(word: string): string {
  let start = 0;
  let end = word.length;
  while (start < end && PUNCTUATION_BEFORE.includes(word[start])) start += 1;
  while (end > start && PUNCTUATION_AFTER.includes(word[end - 1])) end -= 1;
  return word.slice(start, end);
}
