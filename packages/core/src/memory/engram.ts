import { normalize } from '../tokenize.js';
import { normalizeMemoryLabel, validateMemoryLabels } from './label.js';

export type MemoryKind = string;

export type MemoryLinkV1 = {
  version: 1;
  id: string;
  from: string;
  to: string;
  relation: string;
  ts: number;
  actor: string;
  confidence?: number;
};

export type MemoryEngramV1 = {
  version: 1;
  id: string;
  kind: MemoryKind;
  text: string;
  labels: string[];
  namespace?: string;
  source?: string;
  importance?: number;
  confidence?: number;
  ts: number;
  actor: string;
  links: MemoryLinkV1[];
};

export type MemoryInputV1 = {
  kind: MemoryKind;
  text: string;
  labels?: string | readonly string[];
  namespace?: string;
  source?: string;
  importance?: number;
  confidence?: number;
  ts?: number;
  actor?: string;
};

export type MemoryProvenanceV1 = {
  ts?: number;
  actor?: string;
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
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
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

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  ...(WEAK_REF_DEREF ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>) : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<[Function, unknown[]]>)
    : []),
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  ...(BIGINT_VALUE_OF ? ([[BIGINT_VALUE_OF, []]] as Array<[Function, unknown[]]>) : []),
];

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    return value instanceof Error;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (hasErrorBrand(value)) return true;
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
    DATA_VIEW_BUFFER,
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
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (proto !== null && REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownField<T extends object, K extends keyof T>(
  obj: T,
  key: K
): T[K] | undefined {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

export function createMemoryId(
  input: Pick<MemoryEngramV1, 'kind' | 'text' | 'ts' | 'actor'>
): string {
  if (!isPlainObject(input)) {
    throw new Error('Memory id input must be an object.');
  }
  const kind = normalizeMemoryKind(ownField(input, 'kind') as string);
  if (!kind) {
    throw new Error('Memory kind must be a non-empty string.');
  }
  const rawText = ownField(input, 'text') as string;
  if (!normalizeMemoryText(rawText)) {
    throw new Error('Memory text must be a non-empty string.');
  }
  const ts = normalizeMemoryTimestamp(ownField(input, 'ts') as number);
  const actor = normalizeMemoryActor(ownField(input, 'actor') as string);
  if (!actor) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const payload = [kind, normalizeMemoryTextForId(rawText), ts, actor].join(
    '\u0001'
  );
  return `mem_${hash64Hex(payload)}`;
}

export function normalizeMemoryInput(
  input: MemoryInputV1,
  provenance: MemoryProvenanceV1 = {}
): MemoryEngramV1 {
  if (!isPlainObject(input)) {
    throw new Error('Memory input must be an object.');
  }
  if (!isPlainObject(provenance)) {
    throw new Error('Memory provenance must be an object.');
  }
  const kind = normalizeMemoryKind(ownField(input, 'kind') as string);
  if (!kind) {
    throw new Error('Memory kind must be a non-empty string.');
  }

  const text = normalizeMemoryText(ownField(input, 'text') as string);
  if (!text) {
    throw new Error('Memory text must be a non-empty string.');
  }

  const ts = normalizeMemoryTimestamp(
    (ownField(input, 'ts') ?? ownField(provenance, 'ts') ?? 0) as number
  );
  const actor = normalizeMemoryActor(
    (ownField(input, 'actor') ??
      ownField(provenance, 'actor') ??
      'cortex') as string
  );
  if (!actor) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const rawLabels = ownField(input, 'labels');
  let labelSnapshot: string | string[] | null | undefined;
  if (
    rawLabels === undefined ||
    rawLabels === null ||
    typeof rawLabels === 'string'
  ) {
    labelSnapshot = rawLabels;
  } else {
    if (!Array.isArray(rawLabels)) {
      throw new Error('Memory labels must be a string or an array of strings.');
    }
    const len = rawLabels.length;
    const copied: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(rawLabels, i)) {
        throw new Error('Memory labels must be strings.');
      }
      const item = rawLabels[i];
      if (typeof item !== 'string') {
        throw new Error('Memory labels must be strings.');
      }
      copied.push(item);
    }
    if (rawLabels.length !== len) {
      throw new Error('Memory labels array length changed during validation.');
    }
    labelSnapshot = copied;
  }
  const labels = validateMemoryLabels(labelSnapshot);
  const namespace = normalizeMemoryNamespace(
    ownField(input, 'namespace') as string | undefined
  );
  const source = normalizeMemorySource(
    ownField(input, 'source') as string | undefined
  );
  const importance = normalizeMemoryRatio(
    ownField(input, 'importance') as number | undefined,
    'importance'
  );
  const confidence = normalizeMemoryRatio(
    ownField(input, 'confidence') as number | undefined,
    'confidence'
  );

  return {
    version: 1,
    id: createMemoryId({ kind, text, ts, actor }),
    kind,
    text,
    labels,
    namespace,
    source,
    importance,
    confidence,
    ts,
    actor,
    links: [],
  };
}

// Also normalizes link relations (linkMemories and replayed link ops), so the
// error names both.
export function normalizeMemoryKind(kind: string): string {
  return normalize(memoryString(kind, 'kind or link relation'))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMemoryText(text: string): string {
  return memoryString(text, 'text').trim();
}

export function normalizeMemoryNamespace(
  namespace?: string
): string | undefined {
  const normalized = normalizeMemoryLabel(memoryString(namespace, 'namespace'));
  return normalized || undefined;
}

export function normalizeMemorySource(source?: string): string | undefined {
  const normalized = normalize(memoryString(source, 'source'))
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || undefined;
}

export function normalizeMemoryActor(actor: string): string {
  return memoryString(actor, 'actor').replace(/\s+/g, ' ').trim();
}

export function normalizeMemoryTimestamp(ts: number): number {
  // No coercion: '12', true, null, [] and Date objects are not timestamps.
  if (typeof ts !== 'number' || !Number.isFinite(ts)) {
    throw new Error('Memory timestamp must be a finite number.');
  }
  return ts === 0 ? 0 : ts;
}

// A missing field stays empty so each caller keeps its own "non-empty" error.
// Any other non-string is rejected instead of becoming "[object Object]".
function memoryString(value: unknown, field: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new Error(`Memory ${field} must be a string.`);
  }
  return value;
}

function normalizeMemoryRatio(
  value: number | undefined,
  name: string
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value)) {
    throw new Error(`Memory ${name} must be a finite number.`);
  }
  if (value <= 0) return 0;
  if (value > 1) return 1;
  return value;
}

function normalizeMemoryTextForId(text: string): string {
  return normalize(memoryString(text, 'text')).replace(/\s+/g, ' ').trim();
}

function hash64Hex(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (const char of input) {
    hash ^= BigInt(char.codePointAt(0) ?? 0);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}
