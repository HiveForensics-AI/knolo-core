/**
 * Plain-word search for V5 images. The rules are the ones that `knolo_search`
 * in @knolo/tools uses, so both give the same result for the same question.
 */

export const V5_SEARCH_STOPWORDS = new Set(
  (
    'a about after also an and are as at be been before being between but by ' +
    'can could do during for from had has have he her here how i if in into ' +
    'is it its just me my not of off on only our out over she should so than ' +
    'that the their them then there these they this those through to under up ' +
    'was we were what when where which who why will with within without would ' +
    'you your'
  ).split(' ')
);
const MIN_WORD_LENGTH = 3;
const LEADING_PUNCTUATION = /^[(\[{'\u2018\u201c]+/u;
const TRAILING_PUNCTUATION = /[)\]}'\u2019\u201d?!.,;:]+$/u;
// A closed quote, an open quote, or a run without quotes.
const SEGMENTS = /"((?:[^"\\]|\\["\\])*)"|(")|([^"]+)/gu;

/**
 * Find chunks that hold every word of the question. When no chunk does, find
 * the chunks that hold most of them.
 */
export function searchKnowledgeImageV5(core, image, question, limit) {
  const { mode, terms } = parseQuestion(question);
  if (!terms.length)
    throw new Error(
      'The question has no word to search for. Use a word of at least 3 letters that is not a common word such as "how".'
    );
  const run = (chosen) =>
    core.queryKnowledgeImageV5(image, {
      version: 1,
      source: 'knowledge-image-v5',
      kind: 'chunk',
      filters: [],
      search: null,
      limit,
      textQuery: { mode: chosen, terms, rank: 'relevance' },
    });
  const result = run(mode);
  if (mode === 'any' || result.hits.length) return result;
  const partial = run('partial');
  return partial.hits.length ? partial : result;
}

function parseQuestion(question) {
  const text = squeeze(question.normalize('NFKC')).toLowerCase();
  let mode = 'all';
  const terms = new Map();
  for (const [, phrase, open, plain] of text.matchAll(SEGMENTS)) {
    if (open) throw new Error('Search phrase is missing its closing quote.');
    if (phrase !== undefined) {
      const words = squeeze(phrase.replace(/\\(["\\])/gu, '$1'));
      if (words) terms.set(`"${words}`, { text: words, phrase: true });
      continue;
    }
    for (const part of plain.split(/\s+/u)) {
      const word = part
        .replace(LEADING_PUNCTUATION, '')
        .replace(TRAILING_PUNCTUATION, '');
      if (word === 'or') mode = 'any';
      else if (word.length >= MIN_WORD_LENGTH && !V5_SEARCH_STOPWORDS.has(word))
        terms.set(word, { text: word, phrase: false });
    }
  }
  return { mode, terms: [...terms.values()] };
}

function squeeze(text) {
  return text.replace(/\s+/gu, ' ').trim();
}
