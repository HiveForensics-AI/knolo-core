import type { BuildInputDoc } from '../builder.js';
import type { CortexV1 } from './cortex.js';
import type { MemoryEngramV1 } from './engram.js';
import { matchesMemoryLabels, validateMemoryLabels } from './label.js';
import { normalizeMemoryLabel } from './label.js';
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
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

function isOptionsObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    let depth = 0;
    while (proto !== null && proto !== Object.prototype) {
      if (++depth > 16) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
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
    throw new Error(
      `Memory consolidation ${name} must be a finite number between 0 and 1.`
    );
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
    throw new Error(
      `Memory consolidation ${name} must be a non-negative finite number.`
    );
  }
  return value;
}

function validateNowOption(value: unknown, fallback: () => number): number {
  const resolved = value === undefined ? fallback() : value;
  if (
    typeof resolved !== 'number' ||
    !Number.isFinite(resolved) ||
    Object.is(resolved, -0)
  ) {
    throw new Error('Memory consolidation now must be a finite number.');
  }
  return resolved;
}

function normalizeStringList(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (!ARRAY_IS_ARRAY(value)) {
    throw new Error(
      `Memory consolidation ${field} must be a string or string array.`
    );
  }
  const len = value.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(value).length < len
  ) {
    throw new Error(
      `Memory consolidation ${field} must be a dense string array.`
    );
  }
  const out: string[] = [];
  for (let i = 0; i < len; i++) {
    if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
      throw new Error(`Memory consolidation ${field} entries must be strings.`);
    }
    const item = value[i];
    if (value.length !== len) {
      throw new Error(
        `Memory consolidation ${field} array mutated during traversal.`
      );
    }
    if (typeof item !== 'string') {
      throw new Error(`Memory consolidation ${field} entries must be strings.`);
    }
    out.push(item);
  }
  return out;
}

function snapshotMemoriesList(raw: unknown): MemoryEngramV1[] {
  if (!ARRAY_IS_ARRAY(raw)) {
    throw new Error(
      'Memory consolidation requires a cortex or memories array.'
    );
  }
  const len = raw.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(raw).length < len
  ) {
    throw new Error('Memory consolidation memories array must be dense.');
  }
  const out: MemoryEngramV1[] = [];
  for (let i = 0; i < len; i++) {
    if (!REFLECT_APPLY(HAS_OWN, raw, [i])) {
      throw new Error('Memory consolidation memories array must be dense.');
    }
    const item = raw[i];
    if (raw.length !== len) {
      throw new Error(
        'Memory consolidation memories array mutated during traversal.'
      );
    }
    if (!isPlainRecord(item)) {
      throw new Error(
        'Memory consolidation memory entry must be a plain object.'
      );
    }
    out.push(item as MemoryEngramV1);
  }
  return out;
}

export function consolidateMemories(
  cortexOrMemories: CortexV1 | readonly MemoryEngramV1[],
  opts: ConsolidateMemoriesOptionsV1 = {}
): BuildInputDoc[] {
  if (!isOptionsObject(opts)) {
    throw new Error('Memory consolidation options must be an object.');
  }
  const cortex = isCortex(cortexOrMemories) ? cortexOrMemories : undefined;
  const rawMemories = cortex
    ? ownProp(cortex as unknown as Record<string, unknown>, 'memories')
    : cortexOrMemories;
  const memories = snapshotMemoriesList(rawMemories);

  const now = validateNowOption(ownProp(opts, 'now'), () =>
    cortex && typeof cortex.now === 'function' ? cortex.now() : Date.now()
  );
  const minImportance = validateRatioOption(
    ownProp(opts, 'minImportance'),
    'minImportance'
  );
  const minConfidence = validateRatioOption(
    ownProp(opts, 'minConfidence'),
    'minConfidence'
  );
  const minAgeMs = validateAgeOption(ownProp(opts, 'minAgeMs'), 'minAgeMs');
  const maxAgeMs = validateAgeOption(ownProp(opts, 'maxAgeMs'), 'maxAgeMs');
  const namespacePrefix = normalizeNamespacePrefix(
    ownProp(opts, 'namespacePrefix')
  );
  const kindFilters = normalizeKindFilters(ownProp(opts, 'kind'));
  const labelsFilter = validateMemoryLabels(
    ownProp(opts, 'labels') as string | readonly string[] | undefined
  );
  const namespaceFilters = normalizeNamespaceFilters(
    ownProp(opts, 'namespace')
  );

  return memories
    .filter((memory) => {
      if (
        kindFilters.length > 0 &&
        !kindFilters.includes(normalizeKind(memory.kind))
      )
        return false;
      if (
        labelsFilter.length > 0 &&
        !matchesMemoryLabels(memory.labels, labelsFilter)
      )
        return false;
      if (
        namespaceFilters.length > 0 &&
        !matchesNamespace(memory.namespace, namespaceFilters)
      )
        return false;
      if (
        minImportance !== undefined &&
        valueOrDefault(memory.importance, 0.5) < minImportance
      )
        return false;
      if (
        minConfidence !== undefined &&
        valueOrDefault(memory.confidence, 0.5) < minConfidence
      )
        return false;
      const ageMs = now - memory.ts;
      if (minAgeMs !== undefined && ageMs < minAgeMs) return false;
      if (maxAgeMs !== undefined && ageMs > maxAgeMs) return false;
      return true;
    })
    .slice()
    .sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
    .map((memory) => ({
      id: memory.id,
      heading: `${memory.kind}: ${memory.labels.join('/')}`,
      namespace: `${namespacePrefix}.${memory.kind}`,
      text: memory.text,
    }));
}

function isCortex(
  input: CortexV1 | readonly MemoryEngramV1[]
): input is CortexV1 {
  return (
    !Array.isArray(input) &&
    typeof input === 'object' &&
    input !== null &&
    Object.prototype.hasOwnProperty.call(input, 'memories')
  );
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
  return [...new Set(values.map(normalizeKind).filter(Boolean))].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0
  );
}

function normalizeNamespaceFilters(value?: unknown): string[] {
  const values = normalizeStringList(value, 'namespace');
  return [
    ...new Set(
      values.map((entry) => normalizeMemoryLabel(entry)).filter(Boolean)
    ),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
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

function valueOrDefault(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}
