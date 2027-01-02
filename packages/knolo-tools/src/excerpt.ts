import type { KnowledgeTextQueryTermV1 } from '@knolo/core';

const MAX_PIECE_LENGTH = 200;

type Piece = { start: number; end: number; counts: number[] };

/**
 * Choose where a search excerpt starts: at the line whose window of `maximum`
 * bytes holds the most different search terms, then the most matches. The top
 * of the text wins a tie. Returns a byte offset that starts a character.
 */
export function findExcerptStart(
  bytes: Uint8Array,
  terms: readonly KnowledgeTextQueryTermV1[],
  maximum: number
): number {
  if (bytes.length <= maximum || terms.length === 0) return 0;
  const text = decode(bytes);
  if (text === undefined) return 0;
  const patterns = terms.map((term) => wholeWords(term.text));
  const pieces = splitPieces(
    text,
    patterns,
    Math.min(MAX_PIECE_LENGTH, maximum)
  );

  // Slide the window over the pieces, keeping the match count of each term.
  const inside = patterns.map(() => 0);
  let bestStart = 0;
  let bestTerms = -1;
  let bestMatches = -1;
  let next = 0;
  for (const [index, piece] of pieces.entries()) {
    while (next < pieces.length && pieces[next]!.end - piece.start <= maximum) {
      pieces[next]!.counts.forEach((count, term) => (inside[term]! += count));
      next += 1;
    }
    const isMatch = piece.counts.some((count) => count > 0);
    if (index === 0 || isMatch) {
      const found = inside.filter((count) => count > 0).length;
      const matches = inside.reduce((sum, count) => sum + count, 0);
      if (found > bestTerms || (found === bestTerms && matches > bestMatches)) {
        bestStart = piece.start;
        bestTerms = found;
        bestMatches = matches;
      }
    }
    if (next > index)
      piece.counts.forEach((count, term) => (inside[term]! -= count));
    else next = index + 1;
  }
  return bestStart;
}

/** The byte offsets need a byte order mark to stay in the text. */
function decode(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
  } catch {
    return undefined;
  }
}

/** Match a term as `matchesTextQuery` in core does: no letter on either side. */
function wholeWords(term: string): RegExp {
  const source = term
    .trim()
    .replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
    .replace(/\s+/gu, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{M}])${source}(?![\\p{L}\\p{M}])`, 'gu');
}

/** Split the text into lines, and long lines at spaces. */
function splitPieces(
  text: string,
  patterns: readonly RegExp[],
  maxLength: number
): Piece[] {
  const encoder = new TextEncoder();
  const pieces: Piece[] = [];
  let start = 0;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    for (const part of splitLongLine(line, maxLength)) {
      const lower = part.toLowerCase();
      const end = start + encoder.encode(part).length;
      const counts = patterns.map((pattern) => {
        return lower.match(pattern)?.length ?? 0;
      });
      pieces.push({ start, end, counts });
      start = end;
    }
  }
  return pieces;
}

function splitLongLine(line: string, maxLength: number): string[] {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > maxLength) {
    const space = rest.lastIndexOf(' ', maxLength - 1);
    const cut = space > 0 ? space + 1 : maxLength;
    const isPair = /[\uD800-\uDBFF]/.test(rest[cut - 1]!);
    parts.push(rest.slice(0, isPair ? cut + 1 : cut));
    rest = rest.slice(isPair ? cut + 1 : cut);
  }
  return rest ? [...parts, rest] : parts;
}
