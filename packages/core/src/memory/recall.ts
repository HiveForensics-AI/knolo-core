import { tokenize, normalize } from '../tokenize.js';
import type { CortexV1 } from './cortex.js';
import type { MemoryEngramV1 } from './engram.js';
import { matchesMemoryLabels, validateMemoryLabels } from './label.js';
import { normalizeMemoryLabel } from './label.js';

export type RecallOptionsV1 = {
  topK?: number;
  kind?: string | readonly string[];
  labels?: string | readonly string[];
  namespace?: string | readonly string[];
  source?: string | readonly string[];
  since?: number;
  until?: number;
  minImportance?: number;
  minConfidence?: number;
};

export type MemoryRecallHitV1 = MemoryEngramV1 & {
  score: number;
  lexicalScore: number;
  metadataScore: number;
  kindScore: number;
  labelScore: number;
  namespaceScore: number;
  sourceScore: number;
};

export function recall(
  cortexOrMemories: CortexV1 | readonly MemoryEngramV1[],
  query: string,
  opts: RecallOptionsV1 = {}
): MemoryRecallHitV1[] {
  if (typeof query !== 'string') {
    throw new TypeError('Recall query must be a string.');
  }
  if (!isPlainObject(opts)) {
    throw new TypeError('Recall options must be a plain object.');
  }
  const memories = isCortex(cortexOrMemories)
    ? cortexOrMemories.memories
    : cortexOrMemories;
  if (!Array.isArray(memories)) {
    throw new TypeError(
      'Recall source must be a cortex or an array of memories.'
    );
  }
  const rawKind = ownField(opts, 'kind') as RecallOptionsV1['kind'];
  const rawLabels = ownField(opts, 'labels') as RecallOptionsV1['labels'];
  const rawNamespace = ownField(
    opts,
    'namespace'
  ) as RecallOptionsV1['namespace'];
  const rawSource = ownField(opts, 'source') as RecallOptionsV1['source'];
  const since = normalizeOptionalFiniteNumber(ownField(opts, 'since'), 'since');
  const until = normalizeOptionalFiniteNumber(ownField(opts, 'until'), 'until');
  const minImportance = normalizeOptionalFiniteNumber(
    ownField(opts, 'minImportance'),
    'minImportance'
  );
  const minConfidence = normalizeOptionalFiniteNumber(
    ownField(opts, 'minConfidence'),
    'minConfidence'
  );
  const rawTopK = ownField(opts, 'topK');

  const queryTerms = tokenize(query).map((token) => token.term);
  const hasQuery = queryTerms.length > 0;
  const kindFilters = normalizeKinds(rawKind);
  const namespaceFilters = normalizeHierarchicalFilters(rawNamespace);
  const sourceFilters = normalizeSourceFilters(rawSource);
  const labelFilters = validateMemoryLabels(rawLabels);
  const hasFilters =
    kindFilters.length > 0 ||
    labelFilters.length > 0 ||
    namespaceFilters.length > 0 ||
    sourceFilters.length > 0 ||
    since !== undefined ||
    until !== undefined ||
    minImportance !== undefined ||
    minConfidence !== undefined;

  if (!hasQuery && !hasFilters) return [];

  const hits = memories
    .filter((memory) =>
      passesFilters(memory, {
        kindFilters,
        labelFilters,
        namespaceFilters,
        sourceFilters,
        since,
        until,
        minImportance,
        minConfidence,
      })
    )
    .map((memory) =>
      scoreMemory(memory, queryTerms, {
        kindFilters,
        labelFilters,
        namespaceFilters,
        sourceFilters,
      })
    )
    .sort(
      (a, b) => b.score - a.score || b.ts - a.ts || compareCodeUnits(a.id, b.id)
    );

  const topK =
    Number.isInteger(rawTopK) && (rawTopK as number) > 0
      ? (rawTopK as number)
      : 10;
  const visibleHits = hasQuery ? hits.filter((hit) => hit.score > 0) : hits;
  return visibleHits.slice(0, topK);
}

function passesFilters(
  memory: MemoryEngramV1,
  filters: {
    kindFilters: string[];
    labelFilters: string[];
    namespaceFilters: string[];
    sourceFilters: string[];
    since?: number;
    until?: number;
    minImportance?: number;
    minConfidence?: number;
  }
): boolean {
  if (
    filters.kindFilters.length > 0 &&
    !filters.kindFilters.includes(normalizeKind(memory.kind))
  ) {
    return false;
  }
  if (
    filters.labelFilters.length > 0 &&
    !matchesMemoryLabels(memory.labels, filters.labelFilters)
  ) {
    return false;
  }
  if (
    filters.namespaceFilters.length > 0 &&
    !matchesHierarchicalValue(memory.namespace, filters.namespaceFilters)
  ) {
    return false;
  }
  if (
    filters.sourceFilters.length > 0 &&
    !matchesSource(memory.source, filters.sourceFilters)
  ) {
    return false;
  }
  if (filters.since !== undefined && memory.ts < filters.since) return false;
  if (filters.until !== undefined && memory.ts > filters.until) return false;
  if (
    filters.minImportance !== undefined &&
    valueOrDefault(memory.importance, 0.5) < filters.minImportance
  )
    return false;
  if (
    filters.minConfidence !== undefined &&
    valueOrDefault(memory.confidence, 0.5) < filters.minConfidence
  )
    return false;
  return true;
}

function scoreMemory(
  memory: MemoryEngramV1,
  queryTerms: string[],
  filters: {
    kindFilters: string[];
    labelFilters: string[];
    namespaceFilters: string[];
    sourceFilters: string[];
  }
): MemoryRecallHitV1 {
  const lexicalScore = scoreTokenOverlap(
    queryTerms,
    tokenize(memory.text).map((token) => token.term)
  );
  const kindScore = scoreKind(memory, queryTerms, filters.kindFilters);
  const labelScore = scoreLabelSignal(memory, queryTerms, filters.labelFilters);
  const namespaceScore = scoreNamespaceSignal(
    memory,
    queryTerms,
    filters.namespaceFilters
  );
  const sourceScore = scoreSourceSignal(
    memory,
    queryTerms,
    filters.sourceFilters
  );
  const metadataScore =
    kindScore * 0.2 +
    labelScore * 0.1 +
    namespaceScore * 0.15 +
    sourceScore * 0.1;
  const score = lexicalScore * 0.45 + metadataScore;

  return {
    ...memory,
    score,
    lexicalScore,
    metadataScore,
    kindScore,
    labelScore,
    namespaceScore,
    sourceScore,
  };
}

function scoreKind(
  memory: MemoryEngramV1,
  queryTerms: string[],
  kindFilters: string[]
): number {
  const kind = normalizeKind(memory.kind);
  if (kindFilters.length > 0) {
    return kindFilters.includes(kind) ? 1 : 0;
  }
  return scoreTokenOverlap(
    queryTerms,
    tokenize(kind).map((token) => token.term)
  );
}

function scoreLabelSignal(
  memory: MemoryEngramV1,
  queryTerms: string[],
  labelFilters: string[]
): number {
  if (labelFilters.length > 0) {
    const matched = labelFilters.filter((filter) =>
      memory.labels.some(
        (label) => label === filter || label.startsWith(`${filter}.`)
      )
    );
    return matched.length / labelFilters.length;
  }
  return scoreTokenOverlap(
    queryTerms,
    tokenize(memory.labels.join(' ')).map((token) => token.term)
  );
}

function scoreNamespaceSignal(
  memory: MemoryEngramV1,
  queryTerms: string[],
  namespaceFilters: string[]
): number {
  if (namespaceFilters.length > 0) {
    return matchesHierarchicalValue(memory.namespace, namespaceFilters) ? 1 : 0;
  }
  return scoreTokenOverlap(
    queryTerms,
    tokenize(String(memory.namespace ?? '')).map((token) => token.term)
  );
}

function scoreSourceSignal(
  memory: MemoryEngramV1,
  queryTerms: string[],
  sourceFilters: string[]
): number {
  if (sourceFilters.length > 0) {
    return matchesSource(memory.source, sourceFilters) ? 1 : 0;
  }
  return scoreTokenOverlap(
    queryTerms,
    tokenize(String(memory.source ?? '')).map((token) => token.term)
  );
}

function scoreTokenOverlap(queryTerms: string[], fieldTerms: string[]): number {
  const q = new Set(queryTerms.filter(Boolean));
  const f = new Set(fieldTerms.filter(Boolean));
  if (q.size === 0 || f.size === 0) return 0;
  let matched = 0;
  for (const term of q) {
    if (f.has(term)) matched++;
  }
  return matched / q.size;
}

function readStringFilterList(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (!Array.isArray(value)) {
    throw new Error(
      `Recall ${field} filter must be a string or an array of strings.`
    );
  }
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(value, i) ||
      typeof value[i] !== 'string'
    ) {
      throw new Error(`Recall ${field} filter must contain only strings.`);
    }
    out.push(value[i]);
  }
  return out;
}

function normalizeKinds(kind?: string | readonly string[]): string[] {
  return uniqueSorted(
    readStringFilterList(kind, 'kind').map(normalizeKind).filter(Boolean)
  );
}

function normalizeHierarchicalFilters(
  value?: string | readonly string[]
): string[] {
  return uniqueSorted(
    readStringFilterList(value, 'namespace')
      .map(normalizeMemoryLabel)
      .filter(Boolean)
  );
}

function normalizeSourceFilters(value?: string | readonly string[]): string[] {
  return uniqueSorted(
    readStringFilterList(value, 'source').map(normalizeSource).filter(Boolean)
  );
}

function normalizeKind(kind: string): string {
  return normalize(kind).replace(/\s+/g, ' ').trim();
}

function normalizeSource(source?: string): string {
  return normalize(String(source ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesHierarchicalValue(
  value: string | undefined,
  filters: string[]
): boolean {
  if (!value) return false;
  const normalized = normalizeMemoryLabel(value);
  return filters.some(
    (filter) => normalized === filter || normalized.startsWith(`${filter}.`)
  );
}

function matchesSource(value: string | undefined, filters: string[]): boolean {
  if (!value) return false;
  const normalized = normalizeSource(value);
  return filters.includes(normalized);
}

// Order by UTF-16 code units, the same order as Array.prototype.sort() with no
// comparator. localeCompare() depends on the host's ICU locale, which would let
// the same input produce different results on different machines.
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function normalizeOptionalFiniteNumber(
  value: unknown,
  field: string
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Recall ${field} filter must be a finite number.`);
  }
  return value === 0 ? 0 : value;
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort(compareCodeUnits);
}

function valueOrDefault(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}

function isCortex(
  input: CortexV1 | readonly MemoryEngramV1[]
): input is CortexV1 {
  return (
    isPlainObject(input) &&
    Object.prototype.hasOwnProperty.call(input, 'memories') &&
    Array.isArray(input.memories)
  );
}
