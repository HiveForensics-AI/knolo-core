/*
 * indexer.ts
 *
 * Implements a basic inverted index builder. Given an array of blocks, it
 * produces a lexicon mapping each unique term to a term identifier and a
 * flattened postings array. This representation is intentionally naïve to
 * prioritise clarity and portability over maximum compression. The pack
 * builder can later swap this implementation for a more compact format.
 */

import { tokenize } from './tokenize.js';

export type Block = { id: number; text: string; heading?: string };

export type IndexBuildResult = {
  lexicon: Array<[string, number]>;
  postings: Uint32Array;
};

/**
 * Build an inverted index from an array of blocks. The postings list format
 * encodes, for each term, a header containing the termId, followed by
 * sequences of blockId and positions for that term, with zeros as delimiters.
 * The structure looks like:
 *
 *     [termId, blockId+1, pos+1, pos+1, 0, blockId+1, pos+1, 0, 0, termId, ...]
 *
 * Block IDs are stored as bid+1 so that 0 can remain a sentinel delimiter.
 * Positions are also stored as pos+1 for the same reason. Each block section
 * ends with a 0, and each term section ends with a 0. The entire array can be
 * streamed sequentially without needing to know the sizes of individual lists
 * ahead of time.
 */
export function buildIndex(blocks: Block[]): IndexBuildResult {
  if (!Array.isArray(blocks)) {
    throw new TypeError('Blocks must be an array.');
  }
  // Map term to termId and interim map of termId -> blockId -> positions
  const term2id = new Map<string, number>();
  const termBlockPositions: Map<number, Map<number, number[]>> = new Map();

  const getTermId = (t: string): number => {
    let id = term2id.get(t);
    if (id === undefined) {
      id = term2id.size + 1; // term IDs start at 1
      term2id.set(t, id);
    }
    return id;
  };

  // Build a local term frequency map per block, then populate the global map
  const seenBlockIds = new Set<number>();
  for (let index = 0; index < blocks.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(blocks, index)) {
      throw new TypeError('Blocks must be a dense array.');
    }
    const block = blocks[index];
    if (!block || typeof block !== 'object' || Array.isArray(block)) {
      throw new TypeError('Each block must be an object.');
    }
    if (
      !Object.prototype.hasOwnProperty.call(block, 'id') ||
      !Object.prototype.hasOwnProperty.call(block, 'text')
    ) {
      throw new TypeError('Each block must have own id and text properties.');
    }
    // Block IDs are stored as id + 1 in a Uint32Array with 0 as the
    // delimiter, so id must leave room for the +1 without wrapping to 0.
    const blockId: unknown = block.id;
    if (
      typeof blockId !== 'number' ||
      !Number.isSafeInteger(blockId) ||
      Object.is(blockId, -0) ||
      blockId < 0 ||
      blockId > 4_294_967_294
    ) {
      throw new RangeError('Block ID must be a non-negative safe integer.');
    }
    if (seenBlockIds.has(blockId)) {
      throw new RangeError(`Duplicate block ID: ${blockId}.`);
    }
    seenBlockIds.add(blockId);
    const text: unknown = block.text;
    if (typeof text !== 'string') {
      throw new TypeError('Block text must be a string.');
    }
    const toks = tokenize(text);
    const perTermPositions = new Map<number, number[]>();
    for (const tk of toks) {
      const termId = getTermId(tk.term);
      let positions = perTermPositions.get(termId);
      if (!positions) {
        positions = [];
        perTermPositions.set(termId, positions);
      }
      positions.push(tk.pos);
    }
    // Merge into global structure
    for (const [tid, positions] of perTermPositions) {
      let blockMap = termBlockPositions.get(tid);
      if (!blockMap) {
        blockMap = new Map();
        termBlockPositions.set(tid, blockMap);
      }
      blockMap.set(blockId, positions);
    }
  }

  // Pre-compute exact postings length so we can fill Uint32Array directly
  // without intermediate array growth or call-stack overflow from spreading
  // large position lists into push().
  let totalLength = 0;
  for (const blockMap of termBlockPositions.values()) {
    totalLength += 2; // termId + end-of-term delimiter
    for (const positions of blockMap.values()) {
      totalLength += positions.length + 2; // (blockId+1) + positions + end-of-block delimiter
    }
  }
  const postings = new Uint32Array(totalLength);
  let offset = 0;
  for (const [tid, blockMap] of termBlockPositions) {
    postings[offset++] = tid;
    for (const [bid, positions] of blockMap) {
      postings[offset++] = bid + 1;
      for (let i = 0; i < positions.length; i++) {
        postings[offset++] = positions[i] + 1;
      }
      postings[offset++] = 0;
    }
    postings[offset++] = 0; // end of term
  }
  // Convert lexicon to array for serialization
  const lexicon = Array.from(term2id.entries());
  return { lexicon, postings };
}
