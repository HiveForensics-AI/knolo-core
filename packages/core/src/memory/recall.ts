import { tokenize, normalize } from '../tokenize.js';
import { PROMISE_THEN } from '../utils/promise_then.js';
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
  const rawMemories = resolveMemories(cortexOrMemories);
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

  const memories: MemoryEngramV1[] = [];
  rawMemories.forEach((entry) => {
    if (isMemoryRecord(entry)) {
      memories.push({ ...entry });
    }
  });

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
    typeof rawTopK === 'number' &&
    Number.isSafeInteger(rawTopK) &&
    rawTopK > 0
      ? rawTopK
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
  if (filters.since !== undefined && !(memory.ts >= filters.since)) {
    return false;
  }
  if (filters.until !== undefined && !(memory.ts <= filters.until)) {
    return false;
  }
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
    tokenize(typeof memory.text === 'string' ? memory.text : '').map(
      (token) => token.term
    )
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
  const normalizedLabels = validateMemoryLabels(memory.labels);
  if (labelFilters.length > 0) {
    const matched = labelFilters.filter((filter) =>
      normalizedLabels.some(
        (label) => label === filter || label.startsWith(`${filter}.`)
      )
    );
    return matched.length / labelFilters.length;
  }
  return scoreTokenOverlap(
    queryTerms,
    tokenize(normalizedLabels.join(' ')).map((token) => token.term)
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
  const length = value.length;
  const out: string[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!OBJ_HAS_OWN_PROPERTY.call(value, i)) {
      throw new Error(`Recall ${field} filter must contain only strings.`);
    }
    const item = value[i];
    if (typeof item !== 'string') {
      throw new Error(`Recall ${field} filter must contain only strings.`);
    }
    out.push(item);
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
  return normalize(typeof kind === 'string' ? kind : '')
    .replace(/\s+/g, ' ')
    .trim();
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

function compareCodeUnits(left: string, right: string): number {
  const a = typeof left === 'string' ? left : '';
  const b = typeof right === 'string' ? right : '';
  return a < b ? -1 : a > b ? 1 : 0;
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_PROBE: object = {};

const BUILTIN_BRAND_CALLS: ReadonlyArray<
  readonly [Function, readonly unknown[]]
> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    if (OBJ_HAS_OWN_PROPERTY.call(value, Symbol.toStringTag)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

const NOOP = (): void => {};

/** These three stay hidden from hasBuiltinBrand() behind another prototype. */
function hasHiddenBrand(value: object): boolean {
  for (const method of [
    PROMISE_THEN,
    WEAK_REF_DEREF,
    FINALIZATION_REGISTRY_UNREGISTER,
  ]) {
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, [NOOP, NOOP]);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

/**
 * A stored memory may be a class instance, such as an ORM row, or an object
 * from another realm. Its own fields are the record, as in
 * consolidateMemories(). Only primitives, arrays and built-ins are skipped.
 */
function isMemoryRecord(value: unknown): value is MemoryEngramV1 {
  if (!value || typeof value !== 'object') return false;
  try {
    return (
      !Array.isArray(value) &&
      !ArrayBuffer.isView(value) &&
      !(Symbol.toStringTag in value) &&
      REFLECT_APPLY(OBJ_TO_STRING, value, []) === '[object Object]' &&
      !hasBuiltinBrand(value) &&
      !hasHiddenBrand(value)
    );
  } catch {
    return false;
  }
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return OBJ_HAS_OWN_PROPERTY.call(obj, key) ? obj[key] : undefined;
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

function resolveMemories(
  input: CortexV1 | readonly MemoryEngramV1[]
): readonly MemoryEngramV1[] {
  if (Array.isArray(input)) {
    return input;
  }
  if (isPlainObject(input)) {
    const candidate = ownField(input, 'memories');
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }
  throw new TypeError(
    'Recall source must be a cortex or an array of memories.'
  );
}
