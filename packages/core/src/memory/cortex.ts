import type { MemoryEngramV1, MemoryInputV1, MemoryLinkV1 } from './engram.js';
import {
  createMemoryId,
  normalizeMemoryActor,
  normalizeMemoryInput,
  normalizeMemoryKind,
  normalizeMemoryTimestamp,
} from './engram.js';
import {
  appendMemoryOp,
  applyMemoryLog,
  createMemoryLog,
  type MemoryLogV1,
  type MemoryOpV1,
} from './log.js';
import { validateMemoryLabels } from './label.js';

export type CortexV1 = {
  version: 1;
  actor: string;
  now: () => number;
  log: MemoryLogV1;
  memories: MemoryEngramV1[];
};

export type CortexWriteResult<T extends object> = T & {
  cortex: CortexV1;
};

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Memory ${field} must be a non-empty string.`);
  }
  return value;
}

function requireActor(value: unknown): string {
  const actor = normalizeMemoryActor(value as string);
  if (!actor) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  return actor;
}

function resolveProvenance(
  provenance: unknown,
  cortex: CortexV1
): { ts: number; actor: string; record: Record<string, unknown> } {
  if (!isPlainRecord(provenance)) {
    throw new Error('Memory provenance must be an object.');
  }
  const tsInput = ownProp(provenance, 'ts');
  const actorInput = ownProp(provenance, 'actor');
  return {
    ts: normalizeMemoryTimestamp((tsInput ?? cortex.now()) as number),
    actor: requireActor(actorInput ?? cortex.actor),
    record: provenance,
  };
}

function normalizeLinkConfidence(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Memory confidence must be a finite number.');
  }
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function createCortex(
  opts: {
    actor?: string;
    now?: () => number;
    log?: MemoryLogV1;
  } = {}
): CortexV1 {
  if (!isPlainRecord(opts)) {
    throw new Error('Memory cortex options must be an object.');
  }
  const actorOpt = ownProp(opts, 'actor');
  const nowOpt = ownProp(opts, 'now');
  const logOpt = ownProp(opts, 'log');
  if (nowOpt !== undefined && typeof nowOpt !== 'function') {
    throw new Error('Memory cortex clock must be a function.');
  }
  let log: MemoryLogV1;
  if (logOpt === undefined) {
    log = createMemoryLog();
  } else {
    if (
      !isPlainRecord(logOpt) ||
      ownProp(logOpt, 'version') !== 1 ||
      !isArraySafe(ownProp(logOpt, 'ops'))
    ) {
      throw new Error('Invalid MemoryLog payload.');
    }
    log = { version: 1, ops: [...(ownProp(logOpt, 'ops') as MemoryOpV1[])] };
  }
  return {
    version: 1,
    actor: requireActor(actorOpt ?? 'cortex'),
    now: (nowOpt as (() => number) | undefined) ?? (() => Date.now()),
    log,
    memories: applyMemoryLog(log),
  };
}

export function remember(
  cortex: CortexV1,
  input: MemoryInputV1
): CortexWriteResult<{ memory: MemoryEngramV1; op: MemoryOpV1 }> {
  const memory = normalizeMemoryInput(input, {
    actor: cortex.actor,
    ts: cortex.now(),
  });
  const op: MemoryOpV1 = {
    op: 'remember',
    ts: memory.ts,
    actor: memory.actor,
    memory,
  };
  return applyWrite(cortex, op, { memory });
}

export function forget(
  cortex: CortexV1,
  id: string,
  provenance: { ts?: number; actor?: string } = {}
): CortexWriteResult<{ memoryId: string; op: MemoryOpV1 }> {
  const validId = requireNonEmptyString(id, 'id');
  const resolved = resolveProvenance(provenance, cortex);
  const op: MemoryOpV1 = {
    op: 'forget',
    id: validId,
    ts: resolved.ts,
    actor: resolved.actor,
  };
  return applyWrite(cortex, op, { memoryId: validId });
}

export function labelMemory(
  cortex: CortexV1,
  id: string,
  labels: string | readonly string[],
  provenance: { ts?: number; actor?: string } = {}
): CortexWriteResult<{ memory?: MemoryEngramV1; op: MemoryOpV1 }> {
  const validId = requireNonEmptyString(id, 'id');
  const resolved = resolveProvenance(provenance, cortex);
  const normalizedLabels = validateMemoryLabels(labels);
  const op: MemoryOpV1 = {
    op: 'label',
    id: validId,
    labels: normalizedLabels,
    ts: resolved.ts,
    actor: resolved.actor,
  };
  const written = applyWrite(cortex, op, {});
  return {
    ...written,
    memory: written.cortex.memories.find((memory) => memory.id === validId),
  };
}

export function linkMemories(
  cortex: CortexV1,
  from: string,
  to: string,
  relation: string,
  provenance: { ts?: number; actor?: string; confidence?: number } = {}
): CortexWriteResult<{ link: MemoryLinkV1; op: MemoryOpV1 }> {
  const validFrom = requireNonEmptyString(from, 'from id');
  const validTo = requireNonEmptyString(to, 'to id');
  const normalizedRelation = normalizeMemoryKind(relation);
  if (!normalizedRelation) {
    throw new Error('Memory link relation must be a non-empty string.');
  }
  const resolved = resolveProvenance(provenance, cortex);
  const confidence = normalizeLinkConfidence(
    ownProp(resolved.record, 'confidence')
  );
  const link: MemoryLinkV1 = {
    version: 1,
    id: createMemoryId({
      kind: 'link',
      text: [validFrom, normalizedRelation, validTo, confidence ?? ''].join(''),
      ts: resolved.ts,
      actor: resolved.actor,
    }),
    from: validFrom,
    to: validTo,
    relation: normalizedRelation,
    ts: resolved.ts,
    actor: resolved.actor,
    confidence,
  };
  const op: MemoryOpV1 = {
    op: 'link',
    from: validFrom,
    to: validTo,
    relation: normalizedRelation,
    confidence,
    ts: resolved.ts,
    actor: resolved.actor,
  };
  return applyWrite(cortex, op, { link });
}

function applyWrite<T extends object>(
  cortex: CortexV1,
  op: MemoryOpV1,
  extra: T
): CortexWriteResult<T & { op: MemoryOpV1 }> {
  const log = appendMemoryOp(cortex.log, op);
  const memories = applyMemoryLog(log);
  return {
    ...extra,
    op,
    cortex: {
      version: 1,
      actor: cortex.actor,
      now: cortex.now,
      log,
      memories,
    },
  };
}
