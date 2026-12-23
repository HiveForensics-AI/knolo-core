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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

function compareStringsCodeUnit(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export const VQF_LEXICAL_PHRASE_FLAG = 0x01;

export const VQF_PHRASE_PROFILE_DEFAULTS: Readonly<
  Record<
    VqfCompressionProfile,
    Readonly<{ phraseFactoring: boolean } & VqfResolvedPhraseParameters>
  >
> = Object.freeze({
  fast: Object.freeze({
    phraseFactoring: false,
    minPhraseLength: 2,
    maxPhraseLength: 8,
    minPhraseFrequency: 4,
    maxPhraseFanoutPerTerm: 6,
    minPhraseGainBytes: 16,
    exactGain: false,
  }),
  balanced: Object.freeze({
    phraseFactoring: true,
    minPhraseLength: 2,
    maxPhraseLength: 8,
    minPhraseFrequency: 4,
    maxPhraseFanoutPerTerm: 6,
    minPhraseGainBytes: 16,
    exactGain: false,
  }),
  max: Object.freeze({
    phraseFactoring: true,
    minPhraseLength: 2,
    maxPhraseLength: 12,
    minPhraseFrequency: 2,
    maxPhraseFanoutPerTerm: 8,
    minPhraseGainBytes: 1,
    exactGain: false,
  }),
});

export type VqfPhraseProfileOptions = {
  profile?: VqfCompressionProfile;
  phraseFactoring?: boolean | VqfPhraseFactoringOptions;
};

function requirePositiveInt(
  name: string,
  value: unknown,
  maximum: number
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > maximum
  ) {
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
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF phrase profile options must be a plain object.');
  }
  const rawProfile = ownField(options, 'profile');
  const profile = rawProfile === undefined ? 'fast' : rawProfile;
  if (
    typeof profile !== 'string' ||
    !REFLECT_APPLY(HAS_OWN, VQF_PHRASE_PROFILE_DEFAULTS, [profile])
  ) {
    throw new RangeError('Unsupported VQF compression profile.');
  }
  const defaults =
    VQF_PHRASE_PROFILE_DEFAULTS[profile as VqfCompressionProfile];
  const rawPhraseFactoring = ownField(options, 'phraseFactoring');
  let enabled: boolean;
  let override: Record<string, unknown>;
  if (rawPhraseFactoring === undefined) {
    enabled = defaults.phraseFactoring;
    override = {};
  } else if (typeof rawPhraseFactoring === 'boolean') {
    enabled = rawPhraseFactoring;
    override = {};
  } else if (isPlainRecord(rawPhraseFactoring)) {
    enabled = true;
    override = rawPhraseFactoring;
  } else {
    throw new TypeError(
      'VQF phraseFactoring option must be a boolean or plain object.'
    );
  }
  const rawMinLen = ownField(override, 'minPhraseLength');
  const rawMaxLen = ownField(override, 'maxPhraseLength');
  const rawMinFreq = ownField(override, 'minPhraseFrequency');
  const rawMaxFanout = ownField(override, 'maxPhraseFanoutPerTerm');
  const rawMinGain = ownField(override, 'minPhraseGainBytes');
  const parameters: VqfResolvedPhraseParameters = {
    minPhraseLength: requirePositiveInt(
      'minPhraseLength',
      rawMinLen === undefined ? defaults.minPhraseLength : rawMinLen,
      64
    ),
    maxPhraseLength: requirePositiveInt(
      'maxPhraseLength',
      rawMaxLen === undefined ? defaults.maxPhraseLength : rawMaxLen,
      64
    ),
    minPhraseFrequency: requirePositiveInt(
      'minPhraseFrequency',
      rawMinFreq === undefined ? defaults.minPhraseFrequency : rawMinFreq,
      16_000_000
    ),
    maxPhraseFanoutPerTerm: requirePositiveInt(
      'maxPhraseFanoutPerTerm',
      rawMaxFanout === undefined
        ? defaults.maxPhraseFanoutPerTerm
        : rawMaxFanout,
      64
    ),
    minPhraseGainBytes: requirePositiveInt(
      'minPhraseGainBytes',
      rawMinGain === undefined ? defaults.minPhraseGainBytes : rawMinGain,
      16_000_000
    ),
    exactGain: false,
  };
  if (parameters.minPhraseLength > parameters.maxPhraseLength) {
    throw new RangeError('VQF phrase min length exceeds max length.');
  }
  return {
    enabled,
    profile: profile as VqfCompressionProfile,
    parameters,
  };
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

function nonOverlappingOccurrences(
  occurrences: Array<{ blockId: number; start: number }>,
  length: number,
  covered: Map<number, Set<number>>
): Array<{ blockId: number; start: number }> {
  const selected: Array<{ blockId: number; start: number }> = [];
  const local = new Map<number, Set<number>>();
  for (const occurrence of occurrences) {
    let overlaps = false;
    for (let offset = 0; offset < length; offset++) {
      const position = occurrence.start + offset;
      if (covered.get(occurrence.blockId)?.has(position)) {
        overlaps = true;
        break;
      }
      if (local.get(occurrence.blockId)?.has(position)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    selected.push(occurrence);
    let positions = local.get(occurrence.blockId);
    if (!positions) {
      positions = new Set();
      local.set(occurrence.blockId, positions);
    }
    for (let offset = 0; offset < length; offset++) {
      positions.add(occurrence.start + offset);
    }
  }
  return selected;
}

function occurrencesAsDocuments(
  occurrences: Array<{ blockId: number; start: number }>
): VqfPhraseDocument[] {
  const grouped = new Map<number, number[]>();
  for (const occurrence of occurrences) {
    const starts = grouped.get(occurrence.blockId);
    if (starts) starts.push(occurrence.start);
    else grouped.set(occurrence.blockId, [occurrence.start]);
  }
  return [...grouped.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([blockId, positions]) => ({
      blockId,
      positions: [...positions].sort((a, b) => a - b),
    }));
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

function candidateGain(
  literals: Map<number, VqfPhraseDocument[]>,
  references: Map<number, VqfPhraseReference[]>,
  candidate: Candidate,
  occurrences: Array<{ blockId: number; start: number }>,
  phraseIndex: number
): number {
  const documents = occurrencesAsDocuments(occurrences);
  const phraseBytes =
    phraseDirectorySize(
      candidate.termOrdinals,
      0,
      postingListSize(documents),
      documents.length
    ) + postingListSize(documents);
  let saved = 0;
  for (const termId of uniqueTermIds(candidate.termIds)) {
    const current = literals.get(termId) ?? [];
    const next = removePositions(
      current,
      coverageMap(occurrences, termId, candidate.termIds)
    );
    saved += postingListSize(current) - postingListSize(next);
    const currentRefs = references.get(termId) ?? [];
    const nextRefs = [
      ...currentRefs,
      { phraseIndex, offsets: termOffsets(candidate.termIds, termId) },
    ];
    saved += referenceListSize(currentRefs) - referenceListSize(nextRefs);
  }
  return saved - phraseBytes;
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

  const literals = new Map(
    streams.map((stream) => [stream.termId, cloneDocuments(stream.documents)])
  );
  const references = new Map<number, VqfPhraseReference[]>();
  const covered = new Map<number, Set<number>>();
  const selected: VqfSelectedPhrase[] = [];
  const fanout = new Map<number, number>();

  const ranked = candidates.map((candidate) => ({
    candidate,
    occurrences: candidate.occurrences,
    gain: 0,
  }));

  while (ranked.length > 0) {
    for (const entry of ranked) {
      entry.occurrences = nonOverlappingOccurrences(
        entry.candidate.occurrences,
        entry.candidate.termIds.length,
        covered
      );
      entry.gain = candidateGain(
        literals,
        references,
        entry.candidate,
        entry.occurrences,
        selected.length
      );
    }
    ranked.sort((left, right) => {
      if (left.gain !== right.gain) return right.gain - left.gain;
      if (left.candidate.termIds.length !== right.candidate.termIds.length) {
        return right.candidate.termIds.length - left.candidate.termIds.length;
      }
      const ordinals = compareOrdinals(
        left.candidate.termOrdinals,
        right.candidate.termOrdinals
      );
      if (ordinals !== 0) return ordinals;
      return compareStringsCodeUnit(
        phraseKey(left.candidate.termIds),
        phraseKey(right.candidate.termIds)
      );
    });
    const next = ranked.shift();
    if (!next) break;
    if (next.occurrences.length < parameters.minPhraseFrequency) continue;
    if (next.gain < parameters.minPhraseGainBytes) continue;
    const terms = uniqueTermIds(next.candidate.termIds);
    if (
      terms.some(
        (termId) =>
          (fanout.get(termId) ?? 0) + 1 > parameters.maxPhraseFanoutPerTerm
      )
    ) {
      continue;
    }
    const phraseIndex = selected.length;
    selected.push({
      termIds: next.candidate.termIds,
      termOrdinals: next.candidate.termOrdinals,
      documents: occurrencesAsDocuments(next.occurrences),
    });
    for (const termId of terms) {
      fanout.set(termId, (fanout.get(termId) ?? 0) + 1);
      const refs = references.get(termId) ?? [];
      refs.push({
        phraseIndex,
        offsets: termOffsets(next.candidate.termIds, termId),
      });
      references.set(termId, refs);
      literals.set(
        termId,
        removePositions(
          literals.get(termId) ?? [],
          coverageMap(next.occurrences, termId, next.candidate.termIds)
        )
      );
    }
    markCovered(covered, next.occurrences, next.candidate.termIds.length);
  }

  if (selected.length === 0) return empty();
  return {
    used: true,
    parameters,
    literals: streams.map((stream) => ({
      termId: stream.termId,
      term: stream.term,
      documents: literals.get(stream.termId) ?? [],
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
    const phraseIndex = reference.phraseIndex;
    if (
      typeof phraseIndex !== 'number' ||
      !Number.isSafeInteger(phraseIndex) ||
      phraseIndex < 0 ||
      Object.is(phraseIndex, -0) ||
      phraseIndex >= phrases.length
    ) {
      throw new Error('VQF phrase reference is out of range.');
    }
    const phrase = phrases[phraseIndex];
    if (!phrase) throw new Error('VQF phrase reference is out of range.');
    for (const offset of reference.offsets) {
      if (
        typeof offset !== 'number' ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        Object.is(offset, -0) ||
        offset >= phrase.termIds.length
      ) {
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
