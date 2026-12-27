import type { BuildInputDoc } from '../builder.js';
import type { CortexV1 } from './cortex.js';
import type { MemoryEngramV1 } from './engram.js';
import { normalizeMemoryLabel, validateMemoryLabels } from './label.js';
import { normalize } from '../tokenize.js';

export type ConsolidateMemoriesOptionsV1 = {
  namespacePrefix?: string;
  kind?: string | readonly string[];
  labels?: string | readonly string[];
  namespace?: string | readonly string[];
  minImportance?: number;
  minConfidence?: number;
  minAgeMs?: number;
  maxAgeMs?: number;
  now?: number;
};

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || isArraySafe(value)) {
    return false;
  }
  return !isExoticBuiltinObject(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function validateRatioOption(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0) ||
    value < 0 ||
    value > 1
  ) {
    throw new Error(`Memory consolidation ${name} must be a finite number between 0 and 1.`);
  }
  return value;
}

function validateAgeOption(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new Error(`Memory consolidation ${name} must be a non-negative finite number.`);
  }
  return value;
}

function validateNowOption(value: unknown, fallback: () => number): number {
  const resolved = value === undefined ? fallback() : value;
  if (typeof resolved !== 'number' || !Number.isFinite(resolved)) {
    throw new Error('Memory consolidation now must be a finite number.');
  }
  return resolved;
}

function normalizeStringList(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (!isArraySafe(value)) {
    throw new Error(`Memory consolidation ${field} must be a string or string array.`);
  }
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(value, i) || typeof value[i] !== 'string') {
      throw new Error(`Memory consolidation ${field} entries must be strings.`);
    }
    out.push(value[i]);
  }
  return out;
}

export function consolidateMemories(
  cortexOrMemories: CortexV1 | readonly MemoryEngramV1[],
  opts: ConsolidateMemoriesOptionsV1 = {}
): BuildInputDoc[] {
  if (!isPlainRecord(opts)) {
    throw new Error('Memory consolidation options must be an object.');
  }
  const cortex = isCortex(cortexOrMemories) ? cortexOrMemories : undefined;
  const memories = cortex ? cortex.memories : cortexOrMemories;
  if (!isArraySafe(memories)) {
    throw new Error('Memory consolidation requires a cortex or memories array.');
  }

  const now = validateNowOption(
    ownProp(opts, 'now'),
    () => (cortex && typeof cortex.now === 'function' ? cortex.now() : Date.now())
  );
  const minImportance = validateRatioOption(ownProp(opts, 'minImportance'), 'minImportance');
  const minConfidence = validateRatioOption(ownProp(opts, 'minConfidence'), 'minConfidence');
  const minAgeMs = validateAgeOption(ownProp(opts, 'minAgeMs'), 'minAgeMs');
  const maxAgeMs = validateAgeOption(ownProp(opts, 'maxAgeMs'), 'maxAgeMs');
  const namespacePrefix = normalizeNamespacePrefix(ownProp(opts, 'namespacePrefix'));
  const kindFilters = normalizeKindFilters(ownProp(opts, 'kind'));
  const labelsFilter = validateMemoryLabels(ownProp(opts, 'labels') as string | readonly string[] | undefined);
  const namespaceFilters = normalizeNamespaceFilters(ownProp(opts, 'namespace'));

  const kindFilterSet = kindFilters.length > 0 ? new Set(kindFilters) : null;
  const labelFilterSet = labelsFilter.length > 0 ? new Set(labelsFilter) : null;
  const namespaceFilterSet = namespaceFilters.length > 0 ? new Set(namespaceFilters) : null;
  const kindMatchCache = kindFilterSet ? new Map<string, boolean>() : null;
  const labelMatchCache = labelFilterSet ? new Map<string, boolean>() : null;
  const namespaceMatchCache = namespaceFilterSet ? new Map<string, boolean>() : null;

  return memories
    .filter((memory) => {
      if (kindFilterSet && !matchesKindCached(memory.kind, kindFilterSet, kindMatchCache!)) return false;
      if (labelFilterSet && !matchesPreparedMemoryLabels(memory.labels, labelFilterSet, labelMatchCache!)) return false;
      if (namespaceFilterSet && !matchesNamespaceCached(memory.namespace, namespaceFilterSet, namespaceMatchCache!)) return false;
      if (minImportance !== undefined && valueOrDefault(memory.importance, 0.5) < minImportance) return false;
      if (minConfidence !== undefined && valueOrDefault(memory.confidence, 0.5) < minConfidence) return false;
      const ageMs = now - memory.ts;
      if (minAgeMs !== undefined && ageMs < minAgeMs) return false;
      if (maxAgeMs !== undefined && ageMs > maxAgeMs) return false;
      return true;
    })
    .slice()
    .sort((a, b) => a.ts - b.ts || compareCodeUnits(a.id, b.id))
    .map((memory) => ({
      id: memory.id,
      heading: `${memory.kind}: ${memory.labels.join('/')}`,
      namespace: `${namespacePrefix}.${memory.kind}`,
      text: memory.text,
    }));
}

// Order by UTF-16 code units, the same order as Array.prototype.sort() with no
// comparator. localeCompare() depends on the host's ICU locale, which would let
// the same input produce different results on different machines.
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isCortex(
  input: CortexV1 | readonly MemoryEngramV1[]
): input is CortexV1 {
  return (
    !isArraySafe(input) &&
    typeof input === 'object' &&
    input !== null &&
    Object.prototype.hasOwnProperty.call(input, 'memories')
  );
}

function normalizeNamespacePrefix(value?: unknown): string {
  if (value !== undefined && typeof value !== 'string') {
    throw new Error('Memory consolidation namespacePrefix must be a string.');
  }
  const normalized = normalizeMemoryLabel((value as string | undefined) ?? 'memory');
  return normalized || 'memory';
}

function normalizeKindFilters(kind?: unknown): string[] {
  const values = normalizeStringList(kind, 'kind');
  return [...new Set(values.map(normalizeKind).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function normalizeNamespaceFilters(value?: unknown): string[] {
  const values = normalizeStringList(value, 'namespace');
  return [...new Set(values.map((entry) => normalizeMemoryLabel(entry)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function normalizeKind(kind: string): string {
  return normalize(kind).replace(/\s+/g, ' ').trim();
}

function matchesNormalizedPrefix(
  normalized: string,
  filterSet: ReadonlySet<string>
): boolean {
  if (!normalized) return false;
  if (filterSet.has(normalized)) return true;
  let dot = normalized.lastIndexOf('.');
  while (dot > 0) {
    if (filterSet.has(normalized.slice(0, dot))) return true;
    dot = normalized.lastIndexOf('.', dot - 1);
  }
  return false;
}

function matchesKindCached(
  kind: string,
  filterSet: ReadonlySet<string>,
  cache: Map<string, boolean>
): boolean {
  const cached = cache.get(kind);
  if (cached !== undefined) return cached;
  const matched = filterSet.has(normalizeKind(kind));
  cache.set(kind, matched);
  return matched;
}

function matchesLabelCached(
  rawLabel: string,
  filterSet: ReadonlySet<string>,
  cache: Map<string, boolean>
): boolean {
  const cached = cache.get(rawLabel);
  if (cached !== undefined) return cached;
  const matched = matchesNormalizedPrefix(normalizeMemoryLabel(rawLabel), filterSet);
  cache.set(rawLabel, matched);
  return matched;
}

function isArraySafe(value: unknown): value is readonly any[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function matchesPreparedMemoryLabels(
  memoryLabels: unknown,
  filterSet: ReadonlySet<string>,
  cache: Map<string, boolean>
): boolean {
  if (memoryLabels === undefined || memoryLabels === null) return false;
  if (typeof memoryLabels === 'string') {
    return matchesLabelCached(memoryLabels, filterSet, cache);
  }
  if (!isArraySafe(memoryLabels)) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }
  const len = memoryLabels.length;
  let matched = false;
  for (let i = 0; i < len; i += 1) {
    if (memoryLabels.length !== len) {
      throw new Error('Memory labels array length changed during validation.');
    }
    if (!Object.prototype.hasOwnProperty.call(memoryLabels, i)) {
      throw new Error('Memory labels must not contain sparse holes.');
    }
    const label = memoryLabels[i];
    if (memoryLabels.length !== len) {
      throw new Error('Memory labels array length changed during validation.');
    }
    if (typeof label !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    if (!matched && matchesLabelCached(label, filterSet, cache)) {
      matched = true;
    }
  }
  if (memoryLabels.length !== len) {
    throw new Error('Memory labels array length changed during validation.');
  }
  return matched;
}

function matchesNamespaceCached(
  value: string | undefined,
  filterSet: ReadonlySet<string>,
  cache: Map<string, boolean>
): boolean {
  if (!value) return false;
  const cached = cache.get(value);
  if (cached !== undefined) return cached;
  const matched = matchesNormalizedPrefix(normalizeMemoryLabel(value), filterSet);
  cache.set(value, matched);
  return matched;
}

function valueOrDefault(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}
