import { queryKnowledgeImageV5 } from '@knolo/core';

/** Words that phrase a question. They say nothing about its topic. */
const QUESTION_WORDS = new Set(
  (
    'a about an and any are as at be by can could did do does for from had ' +
    'has have how i if in into is it its me my not of on or our should so ' +
    'than that the their them then there these they this those to was we ' +
    'were what when where which who why will with would you your'
  ).split(' ')
);

/** Punctuation around a word, not marks inside it as in `node.js` or `c#`. */
const LEADING_PUNCTUATION = /^[([{'"\u2018\u201c\u00ab\u00bf\u00a1]+/u;
const TRAILING_PUNCTUATION =
  /[)\]}'"\u2019\u201d\u00bb?!.,;:\u2026\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f]+$/u;

/**
 * Finds passages for a question in a mounted V5 image, best first. EQL SEARCH
 * needs every word of the question, with its punctuation, and returns passages
 * in object ID order. That suits a query language, but not a retriever.
 *
 * Returns `{ hit, result, match }` for each passage. `match` is `all` when the
 * passage has every topic word and `partial` when no passage does.
 */
export function searchV5Passages(image, question, limit) {
  const words = topicWords(question);
  if (words.length === 0) return [];
  const passages = new Map();
  const collect = (match, query) => {
    const result = queryKnowledgeImageV5(image, query);
    for (const hit of result.hits) {
      if (passages.size === limit) return;
      if (!passages.has(hit.objectId)) {
        passages.set(hit.objectId, { hit, result, match });
      }
    }
  };

  collect('all', wordQuery('all', words, limit));
  if (passages.size < limit) {
    // SEARCH also finds a word inside a longer one: "refund" in "refunds".
    const text = words.join(' ').replace(/[\\"]/g, '\\$&');
    collect('all', `FROM chunk SEARCH "${text}" LIMIT ${limit}`);
  }
  if (passages.size === 0)
    collect('partial', wordQuery('partial', words, limit));
  return [...passages.values()];
}

/** `"How do refunds work?"` is about `refunds` and `work`. */
function topicWords(question) {
  const words = question
    .toLowerCase()
    .split(/\s+/u)
    .filter(Boolean)
    .map(
      (word) =>
        word
          .replace(LEADING_PUNCTUATION, '')
          .replace(TRAILING_PUNCTUATION, '') || word
    );
  const topic = words.filter((word) => !QUESTION_WORDS.has(word));
  return [...new Set(topic.length > 0 ? topic : words)];
}

function wordQuery(mode, words, limit) {
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: {
      mode,
      terms: words.map((text) => ({ text, phrase: false })),
      rank: 'relevance',
    },
  };
}
