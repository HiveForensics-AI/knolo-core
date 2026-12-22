/*
 * fielded_terms.ts
 *
 * Term lookup for fielded V4 chunks. A mounted pack does not change between
 * queries, so its fielded text is tokenized once and every later query reads
 * only the chunks that contain one of its terms.
 */

import type { PackChunk } from './pack.runtime.js';
import type { Token } from './tokenize.js';

/** The tokenizer that also splits the question. A pack always uses the same one. */
type Tokenize = (text: string) => Token[];

/**
 * `chunks` holds the indexes of the chunks that contain each term, grouped by
 * term and ascending within a term. Slot `s` owns `starts[s]` to
 * `starts[s + 1]`. `texts` holds the text that each chunk had when it was read.
 */
type FieldedTermIndex = {
  texts: string[];
  slots: Map<string, number>;
  starts: Uint32Array;
  chunks: Uint32Array;
};

const indexes = new WeakMap<PackChunk[], FieldedTermIndex>();

export function chunkFieldedText(chunk: PackChunk): string {
  return chunk.fieldedText ?? chunk.text;
}

/**
 * Return the `terms` that each chunk contains, in the order of `terms`. Keys are
 * indexes in `chunks`, ascending. Chunks without a match are left out.
 */
export function matchFieldedTerms(
  chunks: PackChunk[],
  terms: Set<string>,
  tokenize: Tokenize
): Map<number, string[]> {
  let index = indexes.get(chunks);
  if (!index || !isCurrent(index, chunks)) {
    index = buildFieldedTermIndex(chunks, tokenize);
    indexes.set(chunks, index);
  }
  const matches = new Map<number, string[]>();
  for (const term of terms) {
    const slot = index.slots.get(term);
    if (slot === undefined) continue;
    for (let i = index.starts[slot]; i < index.starts[slot + 1]; i++) {
      const matched = matches.get(index.chunks[i]);
      if (matched) matched.push(term);
      else matches.set(index.chunks[i], [term]);
    }
  }
  return new Map([...matches].sort((a, b) => a[0] - b[0]));
}

/** Return where each of `terms` occurs in `text`. */
export function termPositions(
  text: string,
  terms: Set<string>,
  tokenize: Tokenize
): Map<string, number[]> {
  const positionsByTerm = new Map<string, number[]>();
  for (const { term, pos } of tokenize(text)) {
    if (!terms.has(term)) continue;
    const positions = positionsByTerm.get(term);
    if (positions) positions.push(pos);
    else positionsByTerm.set(term, [pos]);
  }
  return positionsByTerm;
}

/** Pack objects are not frozen, so a caller that edits a chunk gets a new index. */
function isCurrent(index: FieldedTermIndex, chunks: PackChunk[]): boolean {
  return (
    index.texts.length === chunks.length &&
    index.texts.every((text, i) => text === chunkFieldedText(chunks[i]))
  );
}

function buildFieldedTermIndex(
  chunks: PackChunk[],
  tokenize: Tokenize
): FieldedTermIndex {
  const texts: string[] = [];
  const slots = new Map<string, number>();
  const chunkCounts: number[] = [];
  const lastChunk: number[] = [];
  // One entry per distinct term of each chunk; `ends` closes each chunk's run.
  const found: number[] = [];
  const ends: number[] = [];
  for (const chunk of chunks) {
    const text = chunkFieldedText(chunk);
    for (const { term } of tokenize(text)) {
      let slot = slots.get(term);
      if (slot === undefined) {
        slot = slots.size;
        slots.set(term, slot);
        chunkCounts.push(0);
        lastChunk.push(-1);
      }
      if (lastChunk[slot] === texts.length) continue;
      lastChunk[slot] = texts.length;
      chunkCounts[slot]++;
      found.push(slot);
    }
    ends.push(found.length);
    texts.push(text);
  }

  const starts = new Uint32Array(slots.size + 1);
  for (let slot = 0; slot < slots.size; slot++)
    starts[slot + 1] = starts[slot] + chunkCounts[slot];
  const next = starts.slice();
  const grouped = new Uint32Array(found.length);
  for (let chunk = 0, i = 0; chunk < ends.length; chunk++) {
    for (; i < ends[chunk]; i++) grouped[next[found[i]]++] = chunk;
  }
  return { texts, slots, starts, chunks: grouped };
}
