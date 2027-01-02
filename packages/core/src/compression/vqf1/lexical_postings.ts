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

type LegacyDocument = {
  blockId: number;
  positions: number[];
};

type LegacyTerm = {
  order: number;
  documents: LegacyDocument[];
};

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
 * Returns true if the entire stream starting at `start` parses as a valid
 * V4 posting stream (unique term ids, strictly increasing block ids and
 * positions, and no zero padding between or after terms).
 */
function isValidLegacyPostingsStream(
  postings: Uint32Array,
  start: number,
  rawBlockIds: boolean,
  rawPositions: boolean
): boolean {
  let i = start;
  const seenTerms = new Set<number>();
  while (i < postings.length) {
    const termId = postings[i++];
    if (termId === 0 || seenTerms.has(termId)) return false;
    seenTerms.add(termId);
    let docCount = 0;
    let prevBlockId = -1;
    while (true) {
      if (i >= postings.length) return false;
      const encodedBid = postings[i++];
      if (
        encodedBid === 0 &&
        !(rawBlockIds && rawPositions && docCount === 0)
      ) {
        break;
      }
      const blockId = rawBlockIds ? encodedBid : encodedBid - 1;
      if (docCount > 0 && blockId <= prevBlockId) return false;
      prevBlockId = blockId;
      let posCount = 0;
      let prevPos = -1;
      while (true) {
        if (i >= postings.length) return false;
        const encodedPos = postings[i++];
        if (encodedPos === 0 && !(rawPositions && posCount === 0)) break;
        const pos = rawPositions ? encodedPos : encodedPos - 1;
        if (posCount > 0 && pos <= prevPos) return false;
        prevPos = pos;
        posCount++;
      }
      docCount++;
    }
  }
  return true;
}

/**
 * The first term is the first word of the first block that has words, so its
 * first position is 0: stored as 1 today and as 0 by the old versions.
 * Validate the full stream before treating an ambiguous leading 0 as a legacy
 * raw position so offset streams with empty document or position lists do not
 * drop terms or corrupt postings (requires unique terms and ascending block ids
 * and positions). Byte-identical two-doc or multi-term offset
 * streams (for example [1,1,0,2,0,0] or [1,1,0,0,2,6,11,0,0]) cannot be told
 * apart from valid legacy raw-position streams and keep the legacy reading.
 */
function legacyPostingsForm(
  postings: Uint32Array,
  offsetBlockIds: boolean
): LegacyPostingsForm {
  let first = 0;
  while (first < postings.length && postings[first] === 0) first++;
  if (first + 4 >= postings.length || postings[first + 2] !== 0) {
    // Neither offset nor raw blockId encodings emit [term, 0, 0, ...] for a
    // short stream; treat it as legacy so truncated inputs fail closed.
    if (
      first + 4 >= postings.length &&
      first + 2 < postings.length &&
      postings[first + 1] === 0 &&
      postings[first + 2] === 0
    ) {
      return { rawBlockIds: true, rawPositions: true };
    }
    return { rawBlockIds: !offsetBlockIds, rawPositions: false };
  }
  const rawBlockIds = !offsetBlockIds || postings[first + 1] === 0;
  if (isValidLegacyPostingsStream(postings, first, rawBlockIds, true)) {
    return { rawBlockIds, rawPositions: true };
  }
  // Prefer offset form only when the whole stream parses as valid offset
  // postings, so truncated or duplicate legacy streams keep their errors.
  if (
    !(offsetBlockIds && rawBlockIds) &&
    isValidLegacyPostingsStream(postings, first, !offsetBlockIds, false)
  ) {
    return { rawBlockIds: !offsetBlockIds, rawPositions: false };
  }
  return { rawBlockIds, rawPositions: true };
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
  private readonly terms = new Map<number, LegacyTerm>();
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
    const form = legacyPostingsForm(postings, offsetBlockIds);
    let i = 0;
    let constructionIntegers = 0;
    let documentPostingCount = 0;
    let positionCount = 0;
    while (i < postings.length) {
      const termId = postings[i++];
      constructionIntegers++;
      if (termId === 0) continue;
      if (this.terms.has(termId)) throw new Error('Duplicate V4 posting term.');
      const documents: LegacyDocument[] = [];
      while (true) {
        if (i >= postings.length) throw new Error('Truncated V4 postings.');
        const encodedBid = postings[i++];
        constructionIntegers++;
        if (
          encodedBid === 0 &&
          !(form.rawBlockIds && form.rawPositions && documents.length === 0)
        ) {
          break;
        }
        const blockId = form.rawBlockIds ? encodedBid : encodedBid - 1;
        const positions: number[] = [];
        while (true) {
          if (i >= postings.length) throw new Error('Truncated V4 postings.');
          const encodedPos = postings[i++];
          constructionIntegers++;
          if (
            encodedPos === 0 &&
            !(form.rawPositions && positions.length === 0)
          ) {
            break;
          }
          positions.push(form.rawPositions ? encodedPos : encodedPos - 1);
        }
        documents.push({ blockId, positions });
        documentPostingCount++;
        positionCount += positions.length;
      }
      this.terms.set(termId, { order: this.terms.size, documents });
    }
    this.construction = {
      termCount: this.terms.size,
      documentPostingCount,
      positionCount,
      constructionIntegers,
      microblockCount: 0,
      phraseCount: 0,
    };
  }

  hasTerm(termId: number): boolean {
    this.query.termsLookedUp++;
    const found = this.terms.has(termId);
    if (!found) this.query.missingTermLookups++;
    return found;
  }

  documentFrequency(termId: number): number {
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent V4 posting term.');
    return term.documents.length;
  }

  termIds(): Iterable<number> {
    return this.terms.keys();
  }

  termOrder(termId: number): number {
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent V4 posting term.');
    return term.order;
  }

  read(
    termId: number,
    options: LexicalPostingsReadOptions = {}
  ): Iterable<LexicalPosting> {
    const term = this.terms.get(termId);
    if (!term) throw new Error('Absent V4 posting term.');
    this.query.postingListsRead++;
    const copyPositions = options.positions !== false;
    const out: LexicalPosting[] = [];
    for (const document of term.documents) {
      this.query.documentsVisited++;
      const positions = copyPositions ? document.positions.slice() : [];
      if (copyPositions) this.query.positionsCopied += positions.length;
      out.push({
        blockId: document.blockId,
        positions,
        termFrequency: document.positions.length,
      });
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
