const MAX_CLOSE_WORDS = 3;

/**
 * Finds the words of a question that no document of the pack has. `close`
 * lists words of the pack that are spelled almost the same.
 */
export function unknownWords(question, lexicon) {
  return [...new Set(wordsOf(question))]
    .filter((word) => !lexicon.has(word))
    .map((word) => ({ word, close: closeWords(word, lexicon.keys()) }));
}

/** The lines that tell a person about them, below the hits or without any. */
export function describeUnknownWords(words, hasHits) {
  const lines = words
    .filter(({ close }) => close.length > 0)
    .map(
      ({ word, close }) =>
        `The pack has no word "${word}". Close words: ${close.join(', ')}`
    );
  const others = words.filter(({ close }) => close.length === 0);
  // Most questions have a word that no document needs, such as "please".
  if (!hasHits && others.length > 0)
    lines.push(`Not in the pack: ${others.map(({ word }) => word).join(', ')}`);
  return lines;
}

/** Splits text the way the search does (`tokenize` in the core library). */
function wordsOf(text) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);
}

function closeWords(word, candidates) {
  // A short word is close to many others, and so is a number.
  if (word.length < 5 || /\p{N}/u.test(word)) return [];
  const limit = word.length < 8 ? 1 : 2;
  const found = [];
  for (const candidate of candidates) {
    if (candidate[0] !== word[0]) continue;
    if (Math.abs(candidate.length - word.length) > limit) continue;
    const distance = editDistance(word, candidate);
    if (distance <= limit) found.push({ candidate, distance });
  }
  return found
    .sort(
      (a, b) => a.distance - b.distance || (a.candidate < b.candidate ? -1 : 1)
    )
    .slice(0, MAX_CLOSE_WORDS)
    .map(({ candidate }) => candidate);
}

/** Letters to add, drop, replace, or swap with the next one. */
function editDistance(a, b) {
  let beforeLast = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(
        last[j] + 1,
        row[j - 1] + 1,
        last[j - 1] + (same ? 0 : 1)
      );
      if (a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
    }
    [beforeLast, last] = [last, row];
  }
  return last[b.length];
}
