/**
 * Directly addressable lexical postings. The V4 adapter preserves existing
 * sentinel-array block-ID and position conventions. Native varint streams,
 * lexicon pages and microblocks live in postings.ts.
 */

export type LexicalPosting = {
  blockId: number;
  positions: number[];
  termFrequency: number;
};

export type LexicalPostingsReadOptions = {
  positions?: boolean;
};

export type LexicalPostingsStats = {
  termCount: number;
  documentPostingCount: number;
  positionCount: number;
  constructionIntegers: number;
  termsLookedUp: number;
  postingListsRead: number;
  documentsVisited: number;
  positionsCopied: number;
  missingTermLookups: number;
  microblockCount: number;
  microblocksRead: number;
  postingBytesRead: number;
  phraseCount: number;
  phraseStreamsRead: number;
  phraseBytesRead: number;
};

export interface LexicalPostingsReader {
  hasTerm(termId: number): boolean;
  documentFrequency(termId: number): number;
  termIds(): Iterable<number>;
  termOrder(termId: number): number;
  read(
    termId: number,
    options?: LexicalPostingsReadOptions
  ): Iterable<LexicalPosting>;
  stats(): LexicalPostingsStats;
  resetQueryStats(): void;
}

const readerCache = new WeakMap<
  Uint32Array,
  { offsetBlockIds: boolean; reader: LexicalPostingsReader }
>();

export function createLegacyLexicalPostingsReader(
  postings: Uint32Array,
  options: { offsetBlockIds?: boolean } = {}
): LexicalPostingsReader {
  if (!(postings instanceof Uint32Array)) {
    throw new Error('Expected V4 postings.');
  }
  const offsetBlockIds = options.offsetBlockIds !== false;
  const cached = readerCache.get(postings);
  if (cached && cached.offsetBlockIds === offsetBlockIds) return cached.reader;
  const reader = new LegacyLexicalPostingsReader(postings, offsetBlockIds);
  readerCache.set(postings, { offsetBlockIds, reader });
  return reader;
}

export function encodeLegacyLexicalPostings(
  streams: Array<{
    termId: number;
    documents: Array<{ blockId: number; positions: number[] }>;
  }>,
  options: { offsetBlockIds?: boolean } = {}
): Uint32Array {
  const offsetBlockIds = options.offsetBlockIds !== false;
  const out: number[] = [];
  const seen = new Set<number>();
  for (const stream of streams) {
    const termId = stream.termId;
    if (!Number.isSafeInteger(termId) || termId < 1 || termId > 0xffffffff) {
      throw new RangeError('Invalid V4 posting term id.');
    }
    if (seen.has(termId)) throw new Error('Duplicate V4 posting term.');
    seen.add(termId);
    out.push(termId);
    for (const document of stream.documents) {
      const encodedBid = offsetBlockIds
        ? document.blockId + 1
        : document.blockId;
      if (
        !Number.isSafeInteger(encodedBid) ||
        encodedBid < 1 ||
        encodedBid > 0xffffffff
      ) {
        throw new RangeError('Invalid V4 posting block id.');
      }
      out.push(encodedBid);
      for (const position of document.positions) {
        if (
          !Number.isSafeInteger(position) ||
          position < 0 ||
          position >= 0xffffffff
        ) {
          throw new RangeError('Invalid V4 posting position.');
        }
        out.push(position + 1);
      }
      out.push(0);
    }
    out.push(0);
  }
  return Uint32Array.from(out);
}

/**
 * How the integers of a V4 posting stream are stored. Versions before 3.2.4
 * wrote positions as they are, and versions before 0.3.0 also wrote block ids
 * as they are. Such a stream uses 0 both as a value and as the end mark. Block
 * ids and positions only go up, so a 0 is a value only at the start of a list.
 */
type LegacyPostingsForm = { rawBlockIds: boolean; rawPositions: boolean };

/**
 * The first term is the first word of the first block that has words, so its
 * first position is 0: stored as 1 today and as 0 by the old versions.
 */
function legacyPostingsForm(
  postings: Uint32Array,
  offsetBlockIds: boolean
): LegacyPostingsForm {
  let first = 0;
  while (first < postings.length && postings[first] === 0) first++;
  return {
    rawBlockIds: !offsetBlockIds || postings[first + 1] === 0,
    rawPositions: postings[first + 2] === 0,
  };
}

/**
 * Returns the postings in the form that this version writes: block ids and
 * positions plus one. Postings that already have this form are returned as is.
 */
export function toOffsetLexicalPostings(
  postings: Uint32Array,
  options: { offsetBlockIds?: boolean } = {}
): Uint32Array {
  const form = legacyPostingsForm(postings, options.offsetBlockIds !== false);
  if (!form.rawBlockIds && !form.rawPositions) return postings;
  const reader = createLegacyLexicalPostingsReader(postings, options);
  return encodeLegacyLexicalPostings(
    Array.from(reader.termIds(), (termId) => ({
      termId,
      documents: Array.from(reader.read(termId)),
    }))
  );
}

class LegacyLexicalPostingsReader implements LexicalPostingsReader {
  private readonly postings: Uint32Array;
  private readonly rawBlockIds: boolean;
  private readonly rawPositions: boolean;
  private readonly termOrderMap = new Map<number, number>();
  private readonly termStarts: Uint32Array;
  private readonly termDocFreqs: Uint32Array;
  private readonly construction: {
    termCount: number;
    documentPostingCount: number;
    positionCount: number;
    constructionIntegers: number;
    microblockCount: number;
    phraseCount: number;
  };
  private query = emptyQueryStats();

  constructor(postings: Uint32Array, offsetBlockIds: boolean) {
    this.postings = postings;
    const form = legacyPostingsForm(postings, offsetBlockIds);
    this.rawBlockIds = form.rawBlockIds;
    this.rawPositions = form.rawPositions;
    const starts: number[] = [];
    const docFreqs: number[] = [];
    let i = 0;
    let constructionIntegers = 0;
    let documentPostingCount = 0;
    let positionCount = 0;
    while (i < postings.length) {
      const termId = postings[i++];
      constructionIntegers++;
      if (termId === 0) continue;
      if (this.termOrderMap.has(termId)) {
        throw new Error('Duplicate V4 posting term.');
      }
      const termStart = i;
      let docCount = 0;
      while (true) {
        if (i >= postings.length) throw new Error('Truncated V4 postings.');
        const encodedBid = postings[i++];
        constructionIntegers++;
        if (encodedBid === 0 && !(form.rawBlockIds && docCount === 0)) {
          break;
        }
        let posCount = 0;
        while (true) {
          if (i >= postings.length) throw new Error('Truncated V4 postings.');
          const encodedPos = postings[i++];
          constructionIntegers++;
          if (encodedPos === 0 && !(form.rawPositions && posCount === 0)) {
            break;
          }
          posCount++;
        }
        docCount++;
        documentPostingCount++;
        positionCount += posCount;
      }
      this.termOrderMap.set(termId, starts.length);
      starts.push(termStart);
      docFreqs.push(docCount);
    }
    this.termStarts = Uint32Array.from(starts);
    this.termDocFreqs = Uint32Array.from(docFreqs);
    this.construction = {
      termCount: this.termOrderMap.size,
      documentPostingCount,
      positionCount,
      constructionIntegers,
      microblockCount: 0,
      phraseCount: 0,
    };
  }

  hasTerm(termId: number): boolean {
    this.query.termsLookedUp++;
    const found = this.termOrderMap.has(termId);
    if (!found) this.query.missingTermLookups++;
    return found;
  }

  documentFrequency(termId: number): number {
    const order = this.termOrderMap.get(termId);
    if (order === undefined) throw new Error('Absent V4 posting term.');
    return this.termDocFreqs[order];
  }

  termIds(): Iterable<number> {
    return this.termOrderMap.keys();
  }

  termOrder(termId: number): number {
    const order = this.termOrderMap.get(termId);
    if (order === undefined) throw new Error('Absent V4 posting term.');
    return order;
  }

  read(
    termId: number,
    options: LexicalPostingsReadOptions = {}
  ): Iterable<LexicalPosting> {
    const order = this.termOrderMap.get(termId);
    if (order === undefined) throw new Error('Absent V4 posting term.');
    this.query.postingListsRead++;
    const copyPositions = options.positions !== false;
    const postings = this.postings;
    const rawBlockIds = this.rawBlockIds;
    const rawPositions = this.rawPositions;
    const docCount = this.termDocFreqs[order];
    const out: LexicalPosting[] = new Array(docCount);
    let i = this.termStarts[order];
    for (let d = 0; d < docCount; d++) {
      if (i >= postings.length) throw new Error('Truncated V4 postings.');
      const encodedBid = postings[i++];
      const blockId = rawBlockIds ? encodedBid : encodedBid - 1;
      this.query.documentsVisited++;
      if (copyPositions) {
        const positions: number[] = [];
        while (true) {
          if (i >= postings.length) throw new Error('Truncated V4 postings.');
          const encodedPos = postings[i++];
          if (encodedPos === 0 && !(rawPositions && positions.length === 0)) {
            break;
          }
          positions.push(rawPositions ? encodedPos : encodedPos - 1);
        }
        this.query.positionsCopied += positions.length;
        out[d] = { blockId, positions, termFrequency: positions.length };
      } else {
        let termFrequency = 0;
        while (true) {
          if (i >= postings.length) throw new Error('Truncated V4 postings.');
          const encodedPos = postings[i++];
          if (encodedPos === 0 && !(rawPositions && termFrequency === 0)) {
            break;
          }
          termFrequency++;
        }
        out[d] = { blockId, positions: [], termFrequency };
      }
    }
    return out;
  }

  stats(): LexicalPostingsStats {
    return { ...this.construction, ...this.query };
  }

  resetQueryStats(): void {
    this.query = emptyQueryStats();
  }
}

function emptyQueryStats(): {
  termsLookedUp: number;
  postingListsRead: number;
  documentsVisited: number;
  positionsCopied: number;
  missingTermLookups: number;
  microblocksRead: number;
  postingBytesRead: number;
  phraseStreamsRead: number;
  phraseBytesRead: number;
} {
  return {
    termsLookedUp: 0,
    postingListsRead: 0,
    documentsVisited: 0,
    positionsCopied: 0,
    missingTermLookups: 0,
    microblocksRead: 0,
    postingBytesRead: 0,
    phraseStreamsRead: 0,
    phraseBytesRead: 0,
  };
}
