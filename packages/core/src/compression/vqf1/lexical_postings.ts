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

const HAS_OWN = Object.prototype.hasOwnProperty;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function readOptionalBooleanFlag(
  options: unknown,
  key: string,
  defaultValue: boolean,
  label: string
): boolean {
  if (options === undefined) return defaultValue;
  if (!isPlainRecord(options)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
  const value = ownField(options, key);
  if (value === undefined) return defaultValue;
  if (typeof value !== 'boolean') {
    throw new TypeError(`${label}.${key} must be a boolean.`);
  }
  return value;
}

function snapshotUint32Array(value: unknown): Uint32Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (TYPED_ARRAY_TAG?.call(value) !== 'Uint32Array') return null;
    if (
      !TYPED_ARRAY_BUFFER ||
      !TYPED_ARRAY_BYTE_OFFSET ||
      !TYPED_ARRAY_BYTE_LENGTH
    ) {
      return null;
    }
    const buf = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buf) === true) return null;
      } catch {
        // SharedArrayBuffer has no detached getter.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
    return new Uint32Array(buf, byteOffset, byteLength / 4).slice();
  } catch {
    return null;
  }
}

const readerCache = new WeakMap<
  Uint32Array,
  { offsetBlockIds: boolean; reader: LexicalPostingsReader }
>();

export function createLegacyLexicalPostingsReader(
  postings: Uint32Array,
  options: { offsetBlockIds?: boolean } = {}
): LexicalPostingsReader {
  const snapshot = snapshotUint32Array(postings);
  if (!snapshot) {
    throw new Error('Expected V4 postings.');
  }
  const offsetBlockIds = readOptionalBooleanFlag(
    options,
    'offsetBlockIds',
    true,
    'V4 postings options'
  );
  const cached = readerCache.get(postings);
  if (cached && cached.offsetBlockIds === offsetBlockIds) return cached.reader;
  const reader = new LegacyLexicalPostingsReader(snapshot, offsetBlockIds);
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
  if (!Array.isArray(streams)) {
    throw new TypeError('V4 posting streams must be an array.');
  }
  const offsetBlockIds = readOptionalBooleanFlag(
    options,
    'offsetBlockIds',
    true,
    'V4 postings options'
  );
  const out: number[] = [];
  const seen = new Set<number>();
  const streamCount = streams.length;
  for (let sIdx = 0; sIdx < streamCount; sIdx += 1) {
    if (streams.length !== streamCount || !HAS_OWN.call(streams, sIdx)) {
      throw new TypeError('V4 posting streams must be a dense array.');
    }
    const stream = streams[sIdx];
    if (!isPlainRecord(stream)) {
      throw new TypeError('Each V4 posting stream must be a plain object.');
    }
    const termId = ownField(stream, 'termId');
    if (
      typeof termId !== 'number' ||
      !Number.isSafeInteger(termId) ||
      Object.is(termId, -0) ||
      termId < 1 ||
      termId > 0xffffffff
    ) {
      throw new RangeError('Invalid V4 posting term id.');
    }
    if (seen.has(termId)) throw new Error('Duplicate V4 posting term.');
    seen.add(termId);
    const documents = ownField(stream, 'documents');
    if (!Array.isArray(documents)) {
      throw new TypeError('V4 posting stream documents must be an array.');
    }
    out.push(termId);
    const docCount = documents.length;
    for (let dIdx = 0; dIdx < docCount; dIdx += 1) {
      if (documents.length !== docCount || !HAS_OWN.call(documents, dIdx)) {
        throw new TypeError('V4 posting documents must be a dense array.');
      }
      const document = documents[dIdx];
      if (!isPlainRecord(document)) {
        throw new TypeError('Each V4 posting document must be a plain object.');
      }
      const rawBlockId = ownField(document, 'blockId');
      if (
        typeof rawBlockId !== 'number' ||
        !Number.isSafeInteger(rawBlockId) ||
        Object.is(rawBlockId, -0)
      ) {
        throw new RangeError('Invalid V4 posting block id.');
      }
      const encodedBid = offsetBlockIds ? rawBlockId + 1 : rawBlockId;
      if (
        !Number.isSafeInteger(encodedBid) ||
        encodedBid < 1 ||
        encodedBid > 0xffffffff
      ) {
        throw new RangeError('Invalid V4 posting block id.');
      }
      const positions = ownField(document, 'positions');
      if (!Array.isArray(positions)) {
        throw new TypeError('V4 posting document positions must be an array.');
      }
      out.push(encodedBid);
      const posCount = positions.length;
      for (let pIdx = 0; pIdx < posCount; pIdx += 1) {
        if (positions.length !== posCount || !HAS_OWN.call(positions, pIdx)) {
          throw new TypeError('V4 posting positions must be a dense array.');
        }
        const position = positions[pIdx];
        if (
          typeof position !== 'number' ||
          !Number.isSafeInteger(position) ||
          Object.is(position, -0) ||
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
        if (encodedBid === 0 && !(form.rawBlockIds && documents.length === 0)) {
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
    const copyPositions = readOptionalBooleanFlag(
      options,
      'positions',
      true,
      'V4 postings read options'
    );
    this.query.postingListsRead++;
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
