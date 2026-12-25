import { createLegacyLexicalPostingsReader } from './compression/vqf1/lexical_postings.js';
import { createVqfLexicalPostingsReader } from './compression/vqf1/postings.js';
import type { Pack } from './pack.runtime.js';
import { normalize } from './tokenize.js';

const MAX_PASSAGE_LENGTH = 240;

export type TextRange = { start: number; end: number };
type WordMatch = TextRange & { term: string };

/**
 * Weigh each query word by how rare it is in the pack, so that "refunded"
 * counts for more than "how".
 */
export function queryTermWeights(
  pack: Pack,
  query: string
): Map<string, number> {
  const postings = pack.vqfLexicalIndex
    ? createVqfLexicalPostingsReader(pack.vqfLexicalIndex)
    : createLegacyLexicalPostingsReader(pack.postings, {
        offsetBlockIds: (pack.meta?.version ?? 1) >= 3,
      });
  const blocks = pack.blocks.length;
  const weights = new Map<string, number>();
  for (const term of normalize(query).split(/\s+/)) {
    const id = pack.lexicon.get(term);
    if (id === undefined || !postings.hasTerm(id)) continue;
    const frequency = Math.min(postings.documentFrequency(id), blocks);
    weights.set(
      term,
      Math.log(1 + (blocks - frequency + 0.5) / (frequency + 0.5))
    );
  }
  return weights;
}

/**
 * Find the passage of `text` that holds the most query weight in the least
 * space. The score is the share of the block's query weight that the passage
 * covers, minus the distance from its first word to its last as a share of the
 * maximum length. Returns undefined when no query word is in the text.
 */
export function findEvidencePassage(
  text: string,
  weights: ReadonlyMap<string, number>
): TextRange | undefined {
  const matches = findWords(text, weights);
  let total = 0;
  for (const term of new Set(matches.map((match) => match.term))) {
    total += weights.get(term) ?? 0;
  }
  let best: TextRange | undefined;
  let bestScore = -Infinity;
  for (let last = 0; last < matches.length; last += 1) {
    const { start: lastStart, end } = matches[last];
    const seen = new Set<string>();
    let covered = 0;
    for (let first = last; first >= 0; first -= 1) {
      const { start, term } = matches[first];
      if (first < last && end - start > MAX_PASSAGE_LENGTH) break;
      if (seen.has(term)) continue;
      seen.add(term);
      covered += (weights.get(term) ?? 0) / total;
      const score = covered - (lastStart - start) / MAX_PASSAGE_LENGTH;
      if (score > bestScore) {
        best = { start, end };
        bestScore = score;
      }
    }
  }
  return best;
}

/** Find query words in the text, with offsets into the original spelling. */
function findWords(
  text: string,
  weights: ReadonlyMap<string, number>
): WordMatch[] {
  const matches: WordMatch[] = [];
  for (const chunk of text.matchAll(/\S+/gu)) {
    for (const word of normalize(chunk[0]).matchAll(/\S+/gu)) {
      const term = word[0];
      if (!weights.has(term)) continue;
      const range = originalRange(chunk[0], word.index, term.length);
      matches.push({
        term,
        start: chunk.index + range.start,
        end: chunk.index + range.end,
      });
    }
  }
  return matches;
}

/**
 * Map a range of the normalized chunk back to the chunk. Normalizing can
 * expand one character ("ﬃ" becomes "ffi") and drops combining marks, so a
 * mark stays with the letter before it.
 */
function originalRange(
  chunk: string,
  offset: number,
  length: number
): TextRange {
  let position = 0;
  let start = 0;
  for (const unit of chunk.matchAll(/\P{M}\p{M}*/gu)) {
    if (position <= offset) start = unit.index;
    position += normalize(unit[0]).length;
    if (position >= offset + length) {
      return { start, end: unit.index + unit[0].length };
    }
  }
  return { start, end: chunk.length };
}
