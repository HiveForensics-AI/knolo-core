import type { BuildInputDoc } from '../builder.js';
import type { CortexV1 } from './cortex.js';
import type { MemoryEngramV1 } from './engram.js';
import {
  matchesMemoryLabels,
  normalizeMemoryLabel,
  validateMemoryLabels,
} from './label.js';
import { normalize } from '../tokenize.js';

const MAX_CONSOLIDATE_MEMORIES = 100_000;
const MAX_FILTER_ENTRIES = 10_000;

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

function isBuiltInNonRecord(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean
  );
}

function safeIsArray(value: unknown): boolean {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (isBuiltInNonRecord(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnEnumerable(
  record: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (!desc || !desc.enumerable) return undefined;
    return desc.get ? desc.get.call(record) : desc.value;
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotArray(
  value: unknown,
  errorMessage: string,
  maxItems: number
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new Error(errorMessage);
  }
  if (!isArr) {
    throw new Error(errorMessage);
  }
  const arr = value as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new Error(errorMessage);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > maxItems
  ) {
    throw new Error(errorMessage);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let currentLen: number;
    let desc: PropertyDescriptor | undefined;
    try {
      currentLen = arr.length;
      desc = Object.getOwnPropertyDescriptor(arr, i);
    } catch {
      throw new Error(errorMessage);
    }
    if (currentLen !== len || !desc || !desc.enumerable) {
      throw new Error(errorMessage);
    }
    let item: unknown;
    try {
      item = desc.get ? desc.get.call(arr) : desc.value;
    } catch {
      throw new Error(errorMessage);
    }
    out.push(item);
  }
  return out;
}

function compareUtf16(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function validateRatioOption(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    throw new Error(
      `Memory consolidation ${name} must be a finite number between 0 and 1.`
    );
  }
  return value;
}

function validateAgeOption(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(
      `Memory consolidation ${name} must be a non-negative finite number.`
    );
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
  const items = snapshotArray(
    value,
    `Memory consolidation ${field} must be a string or string array.`,
    MAX_FILTER_ENTRIES
  );
  const out: string[] = [];
  for (const entry of items) {
    if (typeof entry !== 'string') {
      throw new Error(`Memory consolidation ${field} entries must be strings.`);
    }
    out.push(entry);
  }
  return out;
}

type MemorySnapshot = {
  id: string;
  kind: string;
  text: string;
  labels: string[];
  namespace: string | undefined;
  importance: number;
  confidence: number;
  ts: number;
};

function snapshotMemory(raw: unknown): MemorySnapshot {
  if (!isRecordObject(raw)) {
    throw new Error('Memory consolidation memory entry must be an object.');
  }
  const id = readOwnEnumerable(
    raw,
    'id',
    'Memory consolidation memory id is invalid.'
  );
  const kind = readOwnEnumerable(
    raw,
    'kind',
    'Memory consolidation memory kind is invalid.'
  );
  const text = readOwnEnumerable(
    raw,
    'text',
    'Memory consolidation memory text is invalid.'
  );
  const rawLabels = readOwnEnumerable(
    raw,
    'labels',
    'Memory consolidation memory labels are invalid.'
  );
  const namespace = readOwnEnumerable(
    raw,
    'namespace',
    'Memory consolidation memory namespace is invalid.'
  );
  const importance = readOwnEnumerable(
    raw,
    'importance',
    'Memory consolidation memory importance is invalid.'
  );
  const confidence = readOwnEnumerable(
    raw,
    'confidence',
    'Memory consolidation memory confidence is invalid.'
  );
  const ts = readOwnEnumerable(
    raw,
    'ts',
    'Memory consolidation memory ts is invalid.'
  );

  if (typeof id !== 'string') {
    throw new Error('Memory consolidation memory id must be a string.');
  }
  if (typeof kind !== 'string') {
    throw new Error('Memory consolidation memory kind must be a string.');
  }
  if (typeof text !== 'string') {
    throw new Error('Memory consolidation memory text must be a string.');
  }
  if (typeof ts !== 'number' || !Number.isFinite(ts)) {
    throw new Error('Memory consolidation memory ts must be a finite number.');
  }
  if (namespace !== undefined && typeof namespace !== 'string') {
    throw new Error('Memory consolidation memory namespace must be a string.');
  }
  const labelItems = snapshotArray(
    rawLabels,
    'Memory consolidation memory labels must be an array.',
    MAX_FILTER_ENTRIES
  );
  const labels: string[] = [];
  for (const label of labelItems) {
    if (typeof label !== 'string') {
      throw new Error(
        'Memory consolidation memory labels entries must be strings.'
      );
    }
    labels.push(label);
  }
  return {
    id,
    kind,
    text,
    labels,
    namespace,
    importance: valueOrDefault(importance, 0.5),
    confidence: valueOrDefault(confidence, 0.5),
    ts,
  };
}

export function consolidateMemories(
  cortexOrMemories: CortexV1 | readonly MemoryEngramV1[],
  opts: ConsolidateMemoriesOptionsV1 = {}
): BuildInputDoc[] {
  if (!isRecordObject(opts)) {
    throw new Error('Memory consolidation options must be an object.');
  }
  const cortex = isCortex(cortexOrMemories) ? cortexOrMemories : undefined;
  const rawMemories = cortex
    ? readOwnEnumerable(
        cortex as unknown as Record<string, unknown>,
        'memories',
        'Memory consolidation requires a cortex or memories array.'
      )
    : cortexOrMemories;
  const rawList = snapshotArray(
    rawMemories,
    'Memory consolidation requires a cortex or memories array.',
    MAX_CONSOLIDATE_MEMORIES
  );

  const cortexNow = cortex
    ? readOwnEnumerable(
        cortex as unknown as Record<string, unknown>,
        'now',
        'Memory consolidation now must be a finite number.'
      )
    : undefined;
  const now = validateNowOption(
    readOwnEnumerable(
      opts,
      'now',
      'Memory consolidation now must be a finite number.'
    ),
    () =>
      typeof cortexNow === 'function'
        ? (cortexNow as () => number)()
        : Date.now()
  );
  const minImportance = validateRatioOption(
    readOwnEnumerable(
      opts,
      'minImportance',
      'Memory consolidation minImportance is invalid.'
    ),
    'minImportance'
  );
  const minConfidence = validateRatioOption(
    readOwnEnumerable(
      opts,
      'minConfidence',
      'Memory consolidation minConfidence is invalid.'
    ),
    'minConfidence'
  );
  const minAgeMs = validateAgeOption(
    readOwnEnumerable(
      opts,
      'minAgeMs',
      'Memory consolidation minAgeMs is invalid.'
    ),
    'minAgeMs'
  );
  const maxAgeMs = validateAgeOption(
    readOwnEnumerable(
      opts,
      'maxAgeMs',
      'Memory consolidation maxAgeMs is invalid.'
    ),
    'maxAgeMs'
  );
  const namespacePrefix = normalizeNamespacePrefix(
    readOwnEnumerable(
      opts,
      'namespacePrefix',
      'Memory consolidation namespacePrefix is invalid.'
    )
  );
  const kindFilters = normalizeKindFilters(
    readOwnEnumerable(opts, 'kind', 'Memory consolidation kind is invalid.')
  );
  const labelsFilter = validateMemoryLabels(
    readOwnEnumerable(
      opts,
      'labels',
      'Memory consolidation labels is invalid.'
    ) as string | readonly string[] | undefined
  );
  const namespaceFilters = normalizeNamespaceFilters(
    readOwnEnumerable(
      opts,
      'namespace',
      'Memory consolidation namespace is invalid.'
    )
  );

  const kindFilterSet = new Set(kindFilters);
  const matched: MemorySnapshot[] = [];
  for (const rawEntry of rawList) {
    const memory = snapshotMemory(rawEntry);
    if (
      kindFilterSet.size > 0 &&
      !kindFilterSet.has(normalizeKind(memory.kind))
    )
      continue;
    if (
      labelsFilter.length > 0 &&
      !matchesMemoryLabels(memory.labels, labelsFilter)
    )
      continue;
    if (
      namespaceFilters.length > 0 &&
      !matchesNamespace(memory.namespace, namespaceFilters)
    )
      continue;
    if (minImportance !== undefined && memory.importance < minImportance)
      continue;
    if (minConfidence !== undefined && memory.confidence < minConfidence)
      continue;
    const ageMs = now - memory.ts;
    if (minAgeMs !== undefined && ageMs < minAgeMs) continue;
    if (maxAgeMs !== undefined && ageMs > maxAgeMs) continue;
    matched.push(memory);
  }

  matched.sort((a, b) => {
    if (a.ts < b.ts) return -1;
    if (a.ts > b.ts) return 1;
    return compareUtf16(a.id, b.id);
  });

  const docs: BuildInputDoc[] = [];
  for (const memory of matched) {
    docs.push({
      id: memory.id,
      heading: `${memory.kind}: ${memory.labels.join('/')}`,
      namespace: `${namespacePrefix}.${memory.kind}`,
      text: memory.text,
    });
  }
  return docs;
}

function isCortex(
  input: CortexV1 | readonly MemoryEngramV1[]
): input is CortexV1 {
  if (!isRecordObject(input)) return false;
  try {
    if (safeIsArray(input)) return false;
    return Object.prototype.hasOwnProperty.call(input, 'memories');
  } catch {
    return false;
  }
}

function normalizeNamespacePrefix(value?: unknown): string {
  if (value !== undefined && typeof value !== 'string') {
    throw new Error('Memory consolidation namespacePrefix must be a string.');
  }
  const normalized = normalizeMemoryLabel(
    (value as string | undefined) ?? 'memory'
  );
  return normalized || 'memory';
}

function normalizeKindFilters(kind?: unknown): string[] {
  const values = normalizeStringList(kind, 'kind');
  const set = new Set<string>();
  for (const v of values) {
    const normalized = normalizeKind(v);
    if (normalized) set.add(normalized);
  }
  return [...set].sort(compareUtf16);
}

function normalizeNamespaceFilters(value?: unknown): string[] {
  const values = normalizeStringList(value, 'namespace');
  const set = new Set<string>();
  for (const entry of values) {
    const normalized = normalizeMemoryLabel(entry);
    if (normalized) set.add(normalized);
  }
  return [...set].sort(compareUtf16);
}

function normalizeKind(kind: string): string {
  return normalize(kind).replace(/\s+/g, ' ').trim();
}

function matchesNamespace(
  value: string | undefined,
  filters: string[]
): boolean {
  if (!value) return false;
  const normalized = normalizeMemoryLabel(value);
  return filters.some(
    (filter) => normalized === filter || normalized.startsWith(`${filter}.`)
  );
}

function valueOrDefault(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
