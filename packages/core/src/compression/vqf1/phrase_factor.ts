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

function positionListSize(positions: number[]): number {
  let size = varintSize(positions.length);
  let previous = -1;
  for (const position of positions) {
    size += varintSize(position - previous);
    previous = position;
  }
  return size;
}

export function postingListSize(documents: VqfPhraseDocument[]): number {
  let size = varintSize(documents.length);
  let previousBlock = -1;
  for (const { blockId, positions } of documents) {
    size += varintSize(blockId - previousBlock) + positionListSize(positions);
    previousBlock = blockId;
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

type Occurrence = { blockId: number; start: number };

type Candidate = {
  termIds: number[];
  termOrdinals: number[];
  occurrences: Occurrence[];
  gain?: number;
};

function enumerateCandidates(
  streams: VqfPhraseTermStream[],
  parameters: VqfResolvedPhraseParameters,
  termOrdinals: Map<number, number>
): Candidate[] {
  const tokens = new Map<number, Map<number, number>>();
  for (const { termId, documents } of streams) {
    for (const { blockId, positions } of documents) {
      let block = tokens.get(blockId);
      if (!block) {
        block = new Map();
        tokens.set(blockId, block);
      }
      for (const position of positions) {
        if (block.has(position)) {
          throw new Error(
            'VQF phrase factoring found overlapping term positions.'
          );
        }
        block.set(position, termId);
      }
    }
  }

  const candidates: Candidate[] = [];
  // Extending a prefix can only lose occurrences. Keep *all* starts here:
  // a self-overlap in a prefix need not be a self-overlap in its extension.
  function visit(termIds: number[], occurrences: Occurrence[]): void {
    if (termIds.length >= parameters.minPhraseLength) {
      const ordinals = termIds.map((id) => {
        const ordinal = termOrdinals.get(id);
        if (ordinal === undefined) {
          throw new Error('VQF phrase term is missing a lexicon ordinal.');
        }
        return ordinal;
      });
      candidates.push({ termIds, termOrdinals: ordinals, occurrences });
    }
    if (termIds.length === parameters.maxPhraseLength) return;

    const groups = new Map<number, Occurrence[]>();
    for (const occurrence of occurrences) {
      const { blockId, start } = occurrence;
      const id = tokens.get(blockId)!.get(start + termIds.length);
      if (id === undefined) continue;
      const group = groups.get(id);
      if (group) group.push(occurrence);
      else groups.set(id, [occurrence]);
    }
    for (const [id, group] of groups) {
      if (group.length >= parameters.minPhraseFrequency)
        visit([...termIds, id], group);
    }
  }

  // The posting lists already group potential starts by their first term.
  for (const { termId, documents } of streams) {
    const starts: Occurrence[] = [];
    for (const { blockId, positions } of documents) {
      for (const start of positions) starts.push({ blockId, start });
    }
    if (starts.length >= parameters.minPhraseFrequency) visit([termId], starts);
  }
  return candidates;
}

function availableDocuments(
  candidate: Candidate,
  covered: Map<number, Set<number>>,
  minFrequency: number
): VqfPhraseDocument[] {
  const length = candidate.termIds.length;
  const documents: VqfPhraseDocument[] = [];
  let last: VqfPhraseDocument | undefined;
  let end = 0;
  let count = 0;
  occurrence: for (const { blockId, start } of candidate.occurrences) {
    if (last?.blockId === blockId && start < end) continue;
    const used = covered.get(blockId);
    if (used) {
      for (let i = 0; i < length; i++) {
        if (used.has(start + i)) continue occurrence;
      }
    }
    if (last?.blockId !== blockId) {
      last = { blockId, positions: [] };
      documents.push(last);
    }
    last.positions.push(start);
    end = start + length;
    count++;
  }
  return count >= minFrequency ? documents : [];
}

// Deleting a value from a delta-coded list also changes the next gap.
// Keep the last surviving value as the predecessor for consecutive removals.
function gapSavings(previous: number, removed: number, next?: number): number {
  const bytes = varintSize(removed - previous);
  return next === undefined
    ? bytes
    : bytes + varintSize(next - removed) - varintSize(next - previous);
}

function positionSavings(
  positions: number[],
  starts: number[],
  offsets: number[]
): number {
  const remaining = positions.length - starts.length * offsets.length;
  let saved = varintSize(positions.length) - varintSize(remaining);
  let previous = -1;
  let cursor = 0;
  // Non-overlapping starts and sorted offsets visit removals in order.
  for (const start of starts) {
    for (const offset of offsets) {
      const pos = start + offset;
      const index = positions.indexOf(pos, cursor);
      if (index > cursor) previous = positions[index - 1];
      saved += gapSavings(previous, pos, positions[index + 1]);
      cursor = index + 1;
    }
  }
  return saved;
}

function literalSavings(
  current: VqfPhraseDocument[],
  occurrences: VqfPhraseDocument[],
  offsets: number[]
): number {
  let saved = 0;
  let removed = 0;
  let previousBlock = -1;
  let match = 0;
  for (let i = 0; i < current.length; i++) {
    const { blockId, positions } = current[i];
    const starts =
      occurrences[match]?.blockId === blockId
        ? occurrences[match++].positions
        : undefined;
    if (positions.length === (starts?.length ?? 0) * offsets.length) {
      saved += gapSavings(previousBlock, blockId, current[i + 1]?.blockId);
      saved += positionListSize(positions);
      removed++;
    } else {
      if (starts) saved += positionSavings(positions, starts, offsets);
      previousBlock = blockId;
    }
  }
  return (
    saved + varintSize(current.length) - varintSize(current.length - removed)
  );
}

function candidateGain(
  literals: Map<number, VqfPhraseDocument[]>,
  candidate: Candidate,
  documents: VqfPhraseDocument[],
  phraseIndex: number
): number {
  const { termIds, termOrdinals } = candidate;
  const bytes = postingListSize(documents);
  let cost =
    bytes + phraseDirectorySize(termOrdinals, 0, bytes, documents.length);
  // Phrase length and fanout are capped at 64. The reference count stays
  // one byte wide. Charge one byte per offset, even for a repeated term.
  cost += termIds.length;
  let saved = 0;
  for (let i = 0; i < termIds.length; i++) {
    const id = termIds[i];
    if (termIds.indexOf(id) !== i) continue;
    saved += literalSavings(
      literals.get(id)!,
      documents,
      termOffsets(termIds, id)
    );
    cost += varintSize(phraseIndex) + 1;
  }
  return saved - cost;
}

function markCovered(
  covered: Map<number, Set<number>>,
  documents: VqfPhraseDocument[],
  length: number
): void {
  for (const { blockId, positions } of documents) {
    let used = covered.get(blockId);
    if (!used) {
      used = new Set();
      covered.set(blockId, used);
    }
    for (const start of positions) {
      for (let offset = 0; offset < length; offset++) used.add(start + offset);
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
  const candidates = enumerateCandidates(streams, parameters, termOrdinals);
  if (candidates.length === 0) return empty();

  const literals = new Map(
    streams.map((stream) => [stream.termId, cloneDocuments(stream.documents)])
  );
  const references = new Map<number, VqfPhraseReference[]>();
  const covered = new Map<number, Set<number>>();
  const selected: VqfSelectedPhrase[] = [];
  // Only the gain changes. Scan in tie-break order so the first maximum wins.
  candidates.sort((left, right) => {
    if (left.termIds.length !== right.termIds.length)
      return right.termIds.length - left.termIds.length;
    return (
      compareOrdinals(left.termOrdinals, right.termOrdinals) ||
      phraseKey(left.termIds).localeCompare(phraseKey(right.termIds))
    );
  });
  // A position belongs to exactly one term. A selection can only change
  // overlaps, literal postings or fanout for phrases sharing that term.
  const byTerm = new Map<number, Candidate[]>();
  for (const candidate of candidates) {
    for (const id of new Set(candidate.termIds)) {
      const list = byTerm.get(id);
      if (list) list.push(candidate);
      else byTerm.set(id, [candidate]);
    }
  }

  const remaining = new Set(candidates);
  while (remaining.size) {
    const phraseIndex = selected.length;
    // A wider phrase index changes the cost of every new reference.
    const wider =
      phraseIndex > 0 &&
      varintSize(phraseIndex - 1) !== varintSize(phraseIndex);
    let next: Candidate | undefined;
    let bestGain = -Infinity;
    for (const candidate of remaining) {
      if (candidate.gain === undefined || wider) {
        const documents = availableDocuments(
          candidate,
          covered,
          parameters.minPhraseFrequency
        );
        if (!documents.length) {
          remaining.delete(candidate);
          continue;
        }
        candidate.gain = candidateGain(
          literals,
          candidate,
          documents,
          phraseIndex
        );
      }
      if (candidate.gain > bestGain) {
        next = candidate;
        bestGain = candidate.gain;
      }
    }
    if (!next || bestGain < parameters.minPhraseGainBytes) break;
    remaining.delete(next);
    const { termIds, termOrdinals } = next;
    // Only retain the winning posting list between rounds.
    const documents = availableDocuments(
      next,
      covered,
      parameters.minPhraseFrequency
    );
    selected.push({ termIds, termOrdinals, documents });
    markCovered(covered, documents, termIds.length);
    for (const termId of new Set(termIds)) {
      const refs = references.get(termId) ?? [];
      refs.push({ phraseIndex, offsets: termOffsets(termIds, termId) });
      references.set(termId, refs);
      literals.set(termId, removePositions(literals.get(termId)!, covered));
      for (const affected of byTerm.get(termId)!) {
        if (refs.length >= parameters.maxPhraseFanoutPerTerm)
          remaining.delete(affected);
        else affected.gain = undefined;
      }
    }
  }

  if (selected.length === 0) return empty();
  return {
    used: true,
    parameters,
    literals: streams.map((stream) => ({
      termId: stream.termId,
      term: stream.term,
      documents: literals.get(stream.termId)!,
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
