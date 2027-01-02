/**
 * Optional shared phrase factoring for VQF lexical indexes. Selected phrases
 * reconstruct exact original positions; factoring is disabled when equivalence
 * or positive total encoded savings cannot be shown.
 */

import { varintSize } from './table_utils.js';

export type VqfCompressionProfile = 'fast' | 'balanced' | 'max';

export type VqfPhraseDocument = {
  blockId: number;
  positions: number[];
};

export type VqfPhraseTermStream = {
  termId: number;
  term: string;
  documents: VqfPhraseDocument[];
};

export type VqfPhraseFactoringOptions = {
  minPhraseLength?: number;
  maxPhraseLength?: number;
  minPhraseFrequency?: number;
  maxPhraseFanoutPerTerm?: number;
  minPhraseGainBytes?: number;
};

export type VqfResolvedPhraseParameters = {
  minPhraseLength: number;
  maxPhraseLength: number;
  minPhraseFrequency: number;
  maxPhraseFanoutPerTerm: number;
  minPhraseGainBytes: number;
  /** Reserved wire field; exact artifact-gain selection is not implemented. */
  exactGain: boolean;
};

export type VqfPhraseReference = {
  phraseIndex: number;
  offsets: number[];
};

export type VqfSelectedPhrase = {
  termIds: number[];
  termOrdinals: number[];
  documents: VqfPhraseDocument[];
};

export type VqfFactoredPhrases = {
  used: boolean;
  parameters: VqfResolvedPhraseParameters;
  literals: VqfPhraseTermStream[];
  phrases: VqfSelectedPhrase[];
  references: Map<number, VqfPhraseReference[]>;
};

export const VQF_LEXICAL_PHRASE_FLAG = 0x01;

export const VQF_PHRASE_PROFILE_DEFAULTS: Record<
  VqfCompressionProfile,
  { phraseFactoring: boolean } & VqfResolvedPhraseParameters
> = {
  fast: {
    phraseFactoring: false,
    minPhraseLength: 2,
    maxPhraseLength: 8,
    minPhraseFrequency: 4,
    maxPhraseFanoutPerTerm: 6,
    minPhraseGainBytes: 16,
    exactGain: false,
  },
  balanced: {
    phraseFactoring: true,
    minPhraseLength: 2,
    maxPhraseLength: 8,
    minPhraseFrequency: 4,
    maxPhraseFanoutPerTerm: 6,
    minPhraseGainBytes: 16,
    exactGain: false,
  },
  max: {
    phraseFactoring: true,
    minPhraseLength: 2,
    maxPhraseLength: 12,
    minPhraseFrequency: 2,
    maxPhraseFanoutPerTerm: 8,
    minPhraseGainBytes: 1,
    exactGain: false,
  },
};

export type VqfPhraseProfileOptions = {
  profile?: VqfCompressionProfile;
  phraseFactoring?: boolean | VqfPhraseFactoringOptions;
};

function requirePositiveInt(
  name: string,
  value: number,
  maximum: number
): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new RangeError(`Invalid VQF phrase ${name}.`);
  }
  return value;
}

export function resolveVqfPhraseOptions(
  options: VqfPhraseProfileOptions = {}
): {
  enabled: boolean;
  profile: VqfCompressionProfile;
  parameters: VqfResolvedPhraseParameters;
} {
  const profile = options.profile ?? 'fast';
  const defaults = VQF_PHRASE_PROFILE_DEFAULTS[profile];
  if (!defaults) throw new RangeError('Unsupported VQF compression profile.');
  const override =
    typeof options.phraseFactoring === 'object' && options.phraseFactoring
      ? options.phraseFactoring
      : {};
  const parameters: VqfResolvedPhraseParameters = {
    minPhraseLength: requirePositiveInt(
      'minPhraseLength',
      override.minPhraseLength ?? defaults.minPhraseLength,
      64
    ),
    maxPhraseLength: requirePositiveInt(
      'maxPhraseLength',
      override.maxPhraseLength ?? defaults.maxPhraseLength,
      64
    ),
    minPhraseFrequency: requirePositiveInt(
      'minPhraseFrequency',
      override.minPhraseFrequency ?? defaults.minPhraseFrequency,
      16_000_000
    ),
    maxPhraseFanoutPerTerm: requirePositiveInt(
      'maxPhraseFanoutPerTerm',
      override.maxPhraseFanoutPerTerm ?? defaults.maxPhraseFanoutPerTerm,
      64
    ),
    minPhraseGainBytes: requirePositiveInt(
      'minPhraseGainBytes',
      override.minPhraseGainBytes ?? defaults.minPhraseGainBytes,
      16_000_000
    ),
    exactGain: false,
  };
  if (parameters.minPhraseLength > parameters.maxPhraseLength) {
    throw new RangeError('VQF phrase min length exceeds max length.');
  }
  const enabled =
    options.phraseFactoring === false
      ? false
      : options.phraseFactoring === true ||
          typeof options.phraseFactoring === 'object'
        ? true
        : defaults.phraseFactoring;
  return { enabled, profile, parameters };
}

export function postingListSize(documents: VqfPhraseDocument[]): number {
  let size = varintSize(documents.length);
  let previousBlock = -1;
  for (const document of documents) {
    size +=
      previousBlock < 0
        ? varintSize(document.blockId + 1)
        : varintSize(document.blockId - previousBlock);
    size += varintSize(document.positions.length);
    let previousPosition = -1;
    for (const position of document.positions) {
      size +=
        previousPosition < 0
          ? varintSize(position + 1)
          : varintSize(position - previousPosition);
      previousPosition = position;
    }
    previousBlock = document.blockId;
  }
  return size;
}

function phraseDefinitionSize(termOrdinals: number[]): number {
  let size = varintSize(termOrdinals.length);
  for (const ordinal of termOrdinals) size += varintSize(ordinal);
  return size;
}

function phraseDirectorySize(
  termOrdinals: number[],
  offset: number,
  length: number,
  documentFrequency: number
): number {
  return (
    phraseDefinitionSize(termOrdinals) +
    varintSize(offset) +
    varintSize(length) +
    varintSize(documentFrequency)
  );
}

function referenceListSize(references: VqfPhraseReference[]): number {
  let size = varintSize(references.length);
  for (const reference of references) {
    size += varintSize(reference.phraseIndex);
    size += varintSize(reference.offsets.length);
    for (const offset of reference.offsets) size += varintSize(offset);
  }
  return size;
}

function cloneDocuments(documents: VqfPhraseDocument[]): VqfPhraseDocument[] {
  return documents.map((document) => ({
    blockId: document.blockId,
    positions: document.positions.slice(),
  }));
}

function removePositions(
  documents: VqfPhraseDocument[],
  removals: Map<number, Set<number>>
): VqfPhraseDocument[] {
  const next: VqfPhraseDocument[] = [];
  for (const document of documents) {
    const covered = removals.get(document.blockId);
    const positions = covered
      ? document.positions.filter((position) => !covered.has(position))
      : document.positions.slice();
    if (positions.length > 0)
      next.push({ blockId: document.blockId, positions });
  }
  return next;
}

function termOffsets(termIds: number[], termId: number): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < termIds.length; i++) {
    if (termIds[i] === termId) offsets.push(i);
  }
  return offsets;
}

function uniqueTermIds(termIds: number[]): number[] {
  const seen = new Set<number>();
  const unique: number[] = [];
  for (const termId of termIds) {
    if (seen.has(termId)) continue;
    seen.add(termId);
    unique.push(termId);
  }
  return unique;
}

function compareOrdinals(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  for (let i = 0; i < length; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

function phraseKey(termIds: number[]): string {
  return termIds.join(',');
}

type Candidate = {
  termIds: number[];
  termOrdinals: number[];
  occurrences: Array<{ blockId: number; start: number }>;
};

type LiteralTermState = {
  documents: VqfPhraseDocument[];
  docPosBytes: number[];
  totalBytes: number;
};

type CandidateTermSpec = {
  termId: number;
  offsets: number[];
  offsetsVarintBytes: number;
};

type RankedCandidate = {
  candidate: Candidate;
  key: string;
  phraseDefBytes: number;
  termSpecs: CandidateTermSpec[];
  blockIds: number[];
  occurrences: Array<{ blockId: number; start: number }>;
  gain: number;
  heapIndex: number;
};

function enumerateCandidates(
  streams: VqfPhraseTermStream[],
  parameters: VqfResolvedPhraseParameters,
  termOrdinals: Map<number, number>
): Candidate[] {
  const tokens = new Map<number, Map<number, number>>();
  for (const stream of streams) {
    for (const document of stream.documents) {
      let positions = tokens.get(document.blockId);
      if (!positions) {
        positions = new Map();
        tokens.set(document.blockId, positions);
      }
      for (const position of document.positions) {
        if (positions.has(position)) {
          throw new Error(
            'VQF phrase factoring found overlapping term positions.'
          );
        }
        positions.set(position, stream.termId);
      }
    }
  }
  const grouped = new Map<string, Candidate>();
  for (const [blockId, positionMap] of [...tokens.entries()].sort(
    (left, right) => left[0] - right[0]
  )) {
    const ordered = [...positionMap.keys()].sort((a, b) => a - b);
    let run: Array<{ pos: number; termId: number }> = [];
    const flush = () => {
      if (run.length < parameters.minPhraseLength) {
        run = [];
        return;
      }
      for (
        let length = parameters.minPhraseLength;
        length <= parameters.maxPhraseLength && length <= run.length;
        length++
      ) {
        for (let start = 0; start + length <= run.length; start++) {
          if (run[start + length - 1].pos !== run[start].pos + length - 1) {
            continue;
          }
          const termIds = run
            .slice(start, start + length)
            .map((token) => token.termId);
          const key = phraseKey(termIds);
          let candidate = grouped.get(key);
          if (!candidate) {
            candidate = {
              termIds,
              termOrdinals: termIds.map((termId) => {
                const ordinal = termOrdinals.get(termId);
                if (ordinal === undefined) {
                  throw new Error(
                    'VQF phrase term is missing a lexicon ordinal.'
                  );
                }
                return ordinal;
              }),
              occurrences: [],
            };
            grouped.set(key, candidate);
          }
          candidate.occurrences.push({ blockId, start: run[start].pos });
        }
      }
      run = [];
    };
    for (const position of ordered) {
      const termId = positionMap.get(position);
      if (termId === undefined) continue;
      if (run.length === 0 || position === run[run.length - 1].pos + 1) {
        run.push({ pos: position, termId });
      } else {
        flush();
        run.push({ pos: position, termId });
      }
    }
    flush();
  }
  return [...grouped.values()].map((candidate) => {
    candidate.occurrences.sort((left, right) =>
      left.blockId === right.blockId
        ? left.start - right.start
        : left.blockId - right.blockId
    );
    return candidate;
  });
}

function documentPositionsSize(positions: number[]): number {
  let size = varintSize(positions.length);
  let previousPosition = -1;
  for (let i = 0; i < positions.length; i++) {
    const position = positions[i];
    size +=
      previousPosition < 0
        ? varintSize(position + 1)
        : varintSize(position - previousPosition);
    previousPosition = position;
  }
  return size;
}

function createLiteralTermState(
  documents: VqfPhraseDocument[]
): LiteralTermState {
  const cloned = cloneDocuments(documents);
  const docPosBytes = new Array<number>(cloned.length);
  let bodyBytes = 0;
  let previousBlock = -1;
  for (let i = 0; i < cloned.length; i++) {
    const document = cloned[i];
    const posBytes = documentPositionsSize(document.positions);
    docPosBytes[i] = posBytes;
    bodyBytes +=
      (previousBlock < 0
        ? varintSize(document.blockId + 1)
        : varintSize(document.blockId - previousBlock)) + posBytes;
    previousBlock = document.blockId;
  }
  return {
    documents: cloned,
    docPosBytes,
    totalBytes: varintSize(cloned.length) + bodyBytes,
  };
}

function nonOverlappingOccurrences(
  occurrences: Array<{ blockId: number; start: number }>,
  length: number,
  covered: Map<number, Set<number>>
): Array<{ blockId: number; start: number }> {
  const selected: Array<{ blockId: number; start: number }> = [];
  let lastBlock = -1;
  let lastEnd = -1;
  let cachedBlock = -1;
  let cachedCovered: Set<number> | undefined;
  for (let i = 0; i < occurrences.length; i++) {
    const occurrence = occurrences[i];
    const blockId = occurrence.blockId;
    if (blockId === lastBlock && occurrence.start < lastEnd) continue;
    if (blockId !== cachedBlock) {
      cachedBlock = blockId;
      cachedCovered = covered.get(blockId);
    }
    if (cachedCovered) {
      let overlaps = false;
      for (let offset = 0; offset < length; offset++) {
        if (cachedCovered.has(occurrence.start + offset)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
    }
    selected.push(occurrence);
    lastBlock = blockId;
    lastEnd = occurrence.start + length;
  }
  return selected;
}

function occurrencesAsDocuments(
  occurrences: Array<{ blockId: number; start: number }>
): VqfPhraseDocument[] {
  const documents: VqfPhraseDocument[] = [];
  let i = 0;
  while (i < occurrences.length) {
    const blockId = occurrences[i].blockId;
    const positions: number[] = [];
    while (i < occurrences.length && occurrences[i].blockId === blockId) {
      positions.push(occurrences[i].start);
      i += 1;
    }
    documents.push({ blockId, positions });
  }
  return documents;
}

function occurrencesPostingStats(
  occurrences: Array<{ blockId: number; start: number }>
): { docCount: number; listBytes: number } {
  let docCount = 0;
  let bodyBytes = 0;
  let previousBlock = -1;
  let i = 0;
  while (i < occurrences.length) {
    const blockId = occurrences[i].blockId;
    let end = i + 1;
    while (end < occurrences.length && occurrences[end].blockId === blockId) {
      end += 1;
    }
    docCount += 1;
    bodyBytes +=
      previousBlock < 0
        ? varintSize(blockId + 1)
        : varintSize(blockId - previousBlock);
    bodyBytes += varintSize(end - i);
    let previousPosition = -1;
    for (let j = i; j < end; j++) {
      const position = occurrences[j].start;
      bodyBytes +=
        previousPosition < 0
          ? varintSize(position + 1)
          : varintSize(position - previousPosition);
      previousPosition = position;
    }
    previousBlock = blockId;
    i = end;
  }
  return { docCount, listBytes: varintSize(docCount) + bodyBytes };
}

function coverageMap(
  occurrences: Array<{ blockId: number; start: number }>,
  termId: number,
  termIds: number[]
): Map<number, Set<number>> {
  const offsets = termOffsets(termIds, termId);
  const coverage = new Map<number, Set<number>>();
  for (const occurrence of occurrences) {
    let positions = coverage.get(occurrence.blockId);
    if (!positions) {
      positions = new Set();
      coverage.set(occurrence.blockId, positions);
    }
    for (const offset of offsets) positions.add(occurrence.start + offset);
  }
  return coverage;
}

function postingListSizeAfterRemoval(
  state: LiteralTermState,
  occurrences: Array<{ blockId: number; start: number }>,
  offsets: number[]
): number {
  const { documents, docPosBytes } = state;
  let docCount = 0;
  let bodyBytes = 0;
  let previousBlock = -1;
  let occIndex = 0;
  const occLength = occurrences.length;
  const singleOffset = offsets.length === 1 ? offsets[0] : -1;

  for (let d = 0; d < documents.length; d++) {
    const document = documents[d];
    const blockId = document.blockId;
    while (occIndex < occLength && occurrences[occIndex].blockId < blockId) {
      occIndex += 1;
    }
    if (occIndex >= occLength || occurrences[occIndex].blockId !== blockId) {
      docCount += 1;
      bodyBytes +=
        (previousBlock < 0
          ? varintSize(blockId + 1)
          : varintSize(blockId - previousBlock)) + docPosBytes[d];
      previousBlock = blockId;
      continue;
    }
    let occEnd = occIndex + 1;
    while (occEnd < occLength && occurrences[occEnd].blockId === blockId) {
      occEnd += 1;
    }
    const positions = document.positions;
    let remainingCount = 0;
    let posBytes = 0;
    let previousPosition = -1;
    if (singleOffset >= 0) {
      let ptr = occIndex;
      for (let i = 0; i < positions.length; i++) {
        const position = positions[i];
        while (
          ptr < occEnd &&
          occurrences[ptr].start + singleOffset < position
        ) {
          ptr += 1;
        }
        if (
          ptr < occEnd &&
          occurrences[ptr].start + singleOffset === position
        ) {
          continue;
        }
        remainingCount += 1;
        posBytes +=
          previousPosition < 0
            ? varintSize(position + 1)
            : varintSize(position - previousPosition);
        previousPosition = position;
      }
    } else {
      const removed = new Set<number>();
      for (let j = occIndex; j < occEnd; j++) {
        const start = occurrences[j].start;
        for (let k = 0; k < offsets.length; k++) {
          removed.add(start + offsets[k]);
        }
      }
      for (let i = 0; i < positions.length; i++) {
        const position = positions[i];
        if (removed.has(position)) continue;
        remainingCount += 1;
        posBytes +=
          previousPosition < 0
            ? varintSize(position + 1)
            : varintSize(position - previousPosition);
        previousPosition = position;
      }
    }
    occIndex = occEnd;
    if (remainingCount > 0) {
      docCount += 1;
      bodyBytes +=
        (previousBlock < 0
          ? varintSize(blockId + 1)
          : varintSize(blockId - previousBlock)) +
        varintSize(remainingCount) +
        posBytes;
      previousBlock = blockId;
    }
  }
  return varintSize(docCount) + bodyBytes;
}

function candidateGain(
  literals: Map<number, LiteralTermState>,
  references: Map<number, VqfPhraseReference[]>,
  entry: RankedCandidate,
  occurrences: Array<{ blockId: number; start: number }>,
  phraseIndexVarintBytes: number
): number {
  const { docCount, listBytes } = occurrencesPostingStats(occurrences);
  const phraseBytes =
    entry.phraseDefBytes +
    varintSize(0) +
    varintSize(listBytes) +
    varintSize(docCount) +
    listBytes;
  let saved = 0;
  for (let i = 0; i < entry.termSpecs.length; i++) {
    const spec = entry.termSpecs[i];
    const current = literals.get(spec.termId);
    if (current) {
      saved +=
        current.totalBytes -
        postingListSizeAfterRemoval(current, occurrences, spec.offsets);
    }
    const currentRefCount = references.get(spec.termId)?.length ?? 0;
    saved -=
      varintSize(currentRefCount + 1) -
      varintSize(currentRefCount) +
      phraseIndexVarintBytes +
      spec.offsetsVarintBytes;
  }
  return saved - phraseBytes;
}

function sameOccurrences(
  left: Array<{ blockId: number; start: number }>,
  right: Array<{ blockId: number; start: number }>
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (
      left[i].blockId !== right[i].blockId ||
      left[i].start !== right[i].start
    ) {
      return false;
    }
  }
  return true;
}

function compareRanked(left: RankedCandidate, right: RankedCandidate): number {
  if (left.gain !== right.gain) return right.gain - left.gain;
  if (left.candidate.termIds.length !== right.candidate.termIds.length) {
    return right.candidate.termIds.length - left.candidate.termIds.length;
  }
  const ordinals = compareOrdinals(
    left.candidate.termOrdinals,
    right.candidate.termOrdinals
  );
  if (ordinals !== 0) return ordinals;
  return left.key.localeCompare(right.key);
}

function markCovered(
  covered: Map<number, Set<number>>,
  occurrences: Array<{ blockId: number; start: number }>,
  length: number
): void {
  for (const occurrence of occurrences) {
    let positions = covered.get(occurrence.blockId);
    if (!positions) {
      positions = new Set();
      covered.set(occurrence.blockId, positions);
    }
    for (let offset = 0; offset < length; offset++) {
      positions.add(occurrence.start + offset);
    }
  }
}

export function factorLexicalPhrases(
  streams: VqfPhraseTermStream[],
  parameters: VqfResolvedPhraseParameters,
  termOrdinals: Map<number, number>
): VqfFactoredPhrases {
  const empty = (): VqfFactoredPhrases => ({
    used: false,
    parameters,
    literals: streams.map((stream) => ({
      termId: stream.termId,
      term: stream.term,
      documents: cloneDocuments(stream.documents),
    })),
    phrases: [],
    references: new Map(),
  });
  if (streams.length === 0) return empty();
  const candidates = enumerateCandidates(
    streams,
    parameters,
    termOrdinals
  ).filter(
    (candidate) => candidate.occurrences.length >= parameters.minPhraseFrequency
  );
  if (candidates.length === 0) return empty();

  const literals = new Map<number, LiteralTermState>(
    streams.map((stream) => [
      stream.termId,
      createLiteralTermState(stream.documents),
    ])
  );
  const references = new Map<number, VqfPhraseReference[]>();
  const covered = new Map<number, Set<number>>();
  const selected: VqfSelectedPhrase[] = [];
  const fanout = new Map<number, number>();

  const entriesByTerm = new Map<number, RankedCandidate[]>();
  const entriesByBlock = new Map<number, RankedCandidate[]>();
  const heap: RankedCandidate[] = [];

  const swap = (i: number, j: number): void => {
    const tmp = heap[i];
    heap[i] = heap[j];
    heap[j] = tmp;
    heap[i].heapIndex = i;
    heap[j].heapIndex = j;
  };
  const siftUp = (index: number): void => {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (compareRanked(heap[i], heap[parent]) >= 0) break;
      swap(i, parent);
      i = parent;
    }
  };
  const siftDown = (index: number): void => {
    let i = index;
    const len = heap.length;
    while (true) {
      const left = (i << 1) + 1;
      if (left >= len) break;
      const right = left + 1;
      let best = left;
      if (right < len && compareRanked(heap[right], heap[left]) < 0) {
        best = right;
      }
      if (compareRanked(heap[best], heap[i]) >= 0) break;
      swap(i, best);
      i = best;
    }
  };
  const heapPop = (): RankedCandidate | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    top.heapIndex = -1;
    if (heap.length > 0) {
      heap[0] = last;
      last.heapIndex = 0;
      siftDown(0);
    }
    return top;
  };
  const heapRemoveAt = (index: number): void => {
    const last = heap.pop()!;
    if (index < heap.length) {
      heap[index].heapIndex = -1;
      heap[index] = last;
      last.heapIndex = index;
      siftUp(index);
      siftDown(last.heapIndex);
    } else {
      last.heapIndex = -1;
    }
  };
  const heapUpdateAt = (index: number): void => {
    const entry = heap[index];
    siftUp(index);
    siftDown(entry.heapIndex);
  };
  const heapRebuild = (): void => {
    for (let i = (heap.length >> 1) - 1; i >= 0; i--) {
      siftDown(i);
    }
  };

  let phraseIndexVarintBytes = varintSize(0);
  for (const candidate of candidates) {
    const occurrences = nonOverlappingOccurrences(
      candidate.occurrences,
      candidate.termIds.length,
      covered
    );
    if (occurrences.length < parameters.minPhraseFrequency) continue;
    const terms = uniqueTermIds(candidate.termIds);
    const termSpecs: CandidateTermSpec[] = terms.map((termId) => {
      const offsets = termOffsets(candidate.termIds, termId);
      let offsetsVarintBytes = varintSize(offsets.length);
      for (const offset of offsets) offsetsVarintBytes += varintSize(offset);
      return { termId, offsets, offsetsVarintBytes };
    });
    const blockIds: number[] = [];
    let prevBlock = -1;
    for (let i = 0; i < candidate.occurrences.length; i++) {
      const b = candidate.occurrences[i].blockId;
      if (b !== prevBlock) {
        blockIds.push(b);
        prevBlock = b;
      }
    }
    const entry: RankedCandidate = {
      candidate,
      key: phraseKey(candidate.termIds),
      phraseDefBytes: phraseDefinitionSize(candidate.termOrdinals),
      termSpecs,
      blockIds,
      occurrences,
      gain: 0,
      heapIndex: heap.length,
    };
    entry.gain = candidateGain(
      literals,
      references,
      entry,
      occurrences,
      phraseIndexVarintBytes
    );
    heap.push(entry);
    for (const spec of termSpecs) {
      let list = entriesByTerm.get(spec.termId);
      if (!list) {
        list = [];
        entriesByTerm.set(spec.termId, list);
      }
      list.push(entry);
    }
    for (const blockId of blockIds) {
      let list = entriesByBlock.get(blockId);
      if (!list) {
        list = [];
        entriesByBlock.set(blockId, list);
      }
      list.push(entry);
    }
  }
  heapRebuild();

  while (heap.length > 0) {
    const next = heapPop();
    if (!next) break;
    // Remaining heap entries are all eligible (frequency & fanout pruned) and
    // have gain <= next.gain; skipping mutates nothing, so no later entry can pass.
    if (next.gain < parameters.minPhraseGainBytes) break;

    const phraseIndex = selected.length;
    selected.push({
      termIds: next.candidate.termIds,
      termOrdinals: next.candidate.termOrdinals,
      documents: occurrencesAsDocuments(next.occurrences),
    });

    const termDirty = new Set<RankedCandidate>();
    const dirty = new Set<RankedCandidate>();
    for (const spec of next.termSpecs) {
      const termId = spec.termId;
      fanout.set(termId, (fanout.get(termId) ?? 0) + 1);
      const refs = references.get(termId) ?? [];
      refs.push({
        phraseIndex,
        offsets: spec.offsets,
      });
      references.set(termId, refs);
      const current = literals.get(termId);
      literals.set(
        termId,
        createLiteralTermState(
          removePositions(
            current ? current.documents : [],
            coverageMap(next.occurrences, termId, next.candidate.termIds)
          )
        )
      );
      const termEntries = entriesByTerm.get(termId);
      if (termEntries) {
        for (let i = 0; i < termEntries.length; i++) {
          const entry = termEntries[i];
          if (entry.heapIndex >= 0) {
            termDirty.add(entry);
            dirty.add(entry);
          }
        }
      }
    }

    markCovered(covered, next.occurrences, next.candidate.termIds.length);
    let prevTouchedBlock = -1;
    for (let i = 0; i < next.occurrences.length; i++) {
      const blockId = next.occurrences[i].blockId;
      if (blockId === prevTouchedBlock) continue;
      prevTouchedBlock = blockId;
      const blockEntries = entriesByBlock.get(blockId);
      if (blockEntries) {
        for (let j = 0; j < blockEntries.length; j++) {
          const entry = blockEntries[j];
          if (entry.heapIndex >= 0) dirty.add(entry);
        }
      }
    }

    const nextPhraseIndexVarintBytes = varintSize(selected.length);
    const varintDelta = nextPhraseIndexVarintBytes - phraseIndexVarintBytes;
    phraseIndexVarintBytes = nextPhraseIndexVarintBytes;
    if (varintDelta !== 0) {
      for (let i = 0; i < heap.length; i++) {
        const entry = heap[i];
        if (!dirty.has(entry)) {
          entry.gain -= entry.termSpecs.length * varintDelta;
        }
      }
    }

    for (const entry of dirty) {
      if (entry.heapIndex < 0) continue;
      const isTermDirty = termDirty.has(entry);
      if (isTermDirty) {
        let overFanout = false;
        for (let i = 0; i < entry.termSpecs.length; i++) {
          if (
            (fanout.get(entry.termSpecs[i].termId) ?? 0) + 1 >
            parameters.maxPhraseFanoutPerTerm
          ) {
            overFanout = true;
            break;
          }
        }
        if (overFanout) {
          heapRemoveAt(entry.heapIndex);
          continue;
        }
      }
      const nextOccurrences = nonOverlappingOccurrences(
        entry.candidate.occurrences,
        entry.candidate.termIds.length,
        covered
      );
      if (nextOccurrences.length < parameters.minPhraseFrequency) {
        heapRemoveAt(entry.heapIndex);
        continue;
      }
      if (!isTermDirty && sameOccurrences(nextOccurrences, entry.occurrences)) {
        if (varintDelta !== 0) {
          entry.gain -= entry.termSpecs.length * varintDelta;
        }
        continue;
      }
      entry.occurrences = nextOccurrences;
      entry.gain = candidateGain(
        literals,
        references,
        entry,
        nextOccurrences,
        phraseIndexVarintBytes
      );
      if (varintDelta === 0) {
        heapUpdateAt(entry.heapIndex);
      }
    }
    if (varintDelta !== 0) {
      heapRebuild();
    }
  }

  if (selected.length === 0) return empty();
  return {
    used: true,
    parameters,
    literals: streams.map((stream) => ({
      termId: stream.termId,
      term: stream.term,
      documents: literals.get(stream.termId)?.documents ?? [],
    })),
    phrases: selected,
    references,
  };
}

export function mergePhrasePositions(
  literal: VqfPhraseDocument[],
  phrases: VqfSelectedPhrase[],
  references: VqfPhraseReference[]
): VqfPhraseDocument[] {
  const merged = new Map<number, Set<number>>();
  const add = (blockId: number, position: number) => {
    let positions = merged.get(blockId);
    if (!positions) {
      positions = new Set();
      merged.set(blockId, positions);
    }
    positions.add(position);
  };
  for (const document of literal) {
    for (const position of document.positions) add(document.blockId, position);
  }
  for (const reference of references) {
    const phrase = phrases[reference.phraseIndex];
    if (!phrase) throw new Error('VQF phrase reference is out of range.');
    for (const offset of reference.offsets) {
      if (offset < 0 || offset >= phrase.termIds.length) {
        throw new Error('VQF phrase term offset is out of range.');
      }
    }
    for (const document of phrase.documents) {
      for (const start of document.positions) {
        for (const offset of reference.offsets)
          add(document.blockId, start + offset);
      }
    }
  }
  return [...merged.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([blockId, positions]) => ({
      blockId,
      positions: [...positions].sort((a, b) => a - b),
    }));
}

export function reconstructLexicalStreams(
  literals: VqfPhraseTermStream[],
  phrases: VqfSelectedPhrase[],
  references: Map<number, VqfPhraseReference[]>
): VqfPhraseTermStream[] {
  return literals.map((stream) => ({
    termId: stream.termId,
    term: stream.term,
    documents: mergePhrasePositions(
      stream.documents,
      phrases,
      references.get(stream.termId) ?? []
    ),
  }));
}

export function phraseSectionOverheadBytes(
  parameters: VqfResolvedPhraseParameters,
  factored: VqfFactoredPhrases
): number {
  if (!factored.used) return 0;
  let size =
    varintSize(parameters.minPhraseLength) +
    varintSize(parameters.maxPhraseLength) +
    varintSize(parameters.minPhraseFrequency) +
    varintSize(parameters.maxPhraseFanoutPerTerm) +
    varintSize(parameters.minPhraseGainBytes) +
    1 +
    varintSize(factored.phrases.length);
  let streamBytes = 0;
  for (const phrase of factored.phrases) {
    const list = postingListSize(phrase.documents);
    size += phraseDirectorySize(
      phrase.termOrdinals,
      streamBytes,
      list,
      phrase.documents.length
    );
    streamBytes += list;
  }
  size += varintSize(streamBytes) + streamBytes;
  for (const stream of factored.literals) {
    size += referenceListSize(factored.references.get(stream.termId) ?? []);
  }
  return size;
}
