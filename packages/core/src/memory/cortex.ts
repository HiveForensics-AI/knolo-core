import type { MemoryEngramV1, MemoryInputV1, MemoryLinkV1 } from './engram.js';
import {
  createMemoryId,
  normalizeMemoryActor,
  normalizeMemoryInput,
  normalizeMemoryKind,
  normalizeMemoryNamespace,
  normalizeMemorySource,
  normalizeMemoryText,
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: PropertyKey): unknown {
  return hasOwn(value, key)
    ? (value as Record<PropertyKey, unknown>)[key]
    : undefined;
}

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
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const SENTINEL_TARGET = {};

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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (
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
    hasIntrinsicSlot(ERROR_STACK, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_REGISTRY_UNREGISTER, value, SENTINEL_TARGET) ||
    ERROR_IS_ERROR?.(value) === true ||
    hasOwn(value, Symbol.toStringTag)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function snapshotMemoryLog(rawLog: unknown, label: string): MemoryLogV1 {
  if (!isPlainRecord(rawLog) || ownField(rawLog, 'version') !== 1) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  const rawOps = ownField(rawLog, 'ops');
  if (!Array.isArray(rawOps)) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  const len = rawOps.length;
  const ops: MemoryOpV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawOps.length !== len) {
      throw new Error(`${label} ops array mutated during traversal.`);
    }
    if (!hasOwn(rawOps, i)) {
      throw new Error('Cortex log ops must not be sparse.');
    }
    const op = rawOps[i] as MemoryOpV1;
    if (rawOps.length !== len) {
      throw new Error(`${label} ops array mutated during traversal.`);
    }
    ops.push(op);
  }
  if (rawOps.length !== len) {
    throw new Error(`${label} ops array mutated during traversal.`);
  }
  return { version: 1, ops };
}

type CortexSnapshot = {
  actor: string;
  now: () => number;
  log: MemoryLogV1;
};

function snapshotCortex(cortex: CortexV1): CortexSnapshot {
  if (!isPlainRecord(cortex)) {
    throw new Error('Cortex must be a plain object.');
  }
  const version = ownField(cortex, 'version');
  const rawActor = ownField(cortex, 'actor');
  const rawNow = ownField(cortex, 'now');
  const rawLog = ownField(cortex, 'log');
  if (version !== 1) {
    throw new Error('Cortex version must be 1.');
  }
  if (typeof rawNow !== 'function') {
    throw new Error('Cortex now must be a function.');
  }
  return {
    actor: normalizeMemoryActor(rawActor as string),
    now: rawNow as () => number,
    log: snapshotMemoryLog(rawLog, 'Cortex log'),
  };
}

export function createCortex(opts: {
  actor?: string;
  now?: () => number;
  log?: MemoryLogV1;
} = {}): CortexV1 {
  if (!isPlainRecord(opts)) {
    throw new Error('Cortex options must be a plain object.');
  }
  const rawActor = ownField(opts, 'actor');
  const rawNow = ownField(opts, 'now');
  const rawLog = ownField(opts, 'log');
  if (rawNow !== undefined && typeof rawNow !== 'function') {
    throw new Error('Cortex now option must be a function.');
  }
  const log =
    rawLog !== undefined
      ? snapshotMemoryLog(rawLog, 'Cortex log option')
      : createMemoryLog();
  return {
    version: 1,
    actor: normalizeMemoryActor((rawActor as string | undefined) ?? 'cortex'),
    now: (rawNow as (() => number) | undefined) ?? (() => Date.now()),
    log,
    memories: applyMemoryLog(log),
  };
}

export function remember(
  cortex: CortexV1,
  input: MemoryInputV1
): CortexWriteResult<{ memory: MemoryEngramV1; op: MemoryOpV1 }> {
  const state = snapshotCortex(cortex);
  let memory = normalizeMemoryInput(input, {
    actor: state.actor,
    ts: state.now(),
  });
  while (isIdTaken(state.log, memory)) {
    const ts = memory.ts + 1;
    if (ts === memory.ts) break;
    memory = { ...memory, id: createMemoryId({ ...memory, ts }), ts };
  }
  const op: MemoryOpV1 = {
    op: 'remember',
    ts: memory.ts,
    actor: memory.actor,
    memory,
  };
  return applyWrite(state, op, { memory });
}

// A memory id covers only the kind, normalized text, time and actor, and a
// replay keeps one memory per id. "Done" for two projects, or "C++" and "C#",
// share an id when they are written in the same millisecond, so the later one
// needs its own time. Labels and scores do not make a different memory.
function isIdTaken(log: MemoryLogV1, memory: MemoryEngramV1): boolean {
  return log.ops.some((op) => {
    if (op.op !== 'remember' || op.memory.id !== memory.id) return false;
    // A log from elsewhere can hold fields as they were typed ("Team.A").
    const { text, namespace, source } = op.memory;
    return (
      normalizeMemoryText(text) !== memory.text ||
      normalizeMemoryNamespace(namespace) !== memory.namespace ||
      normalizeMemorySource(source) !== memory.source
    );
  });
}

export function forget(
  cortex: CortexV1,
  id: string,
  provenance: { ts?: number; actor?: string } = {}
): CortexWriteResult<{ memoryId: string; op: MemoryOpV1 }> {
  const state = snapshotCortex(cortex);
  if (typeof id !== 'string') {
    throw new Error('Memory id must be a string.');
  }
  if (!isPlainRecord(provenance)) {
    throw new Error('Cortex provenance must be a plain object.');
  }
  const rawTs = ownField(provenance, 'ts') as number | undefined;
  const rawActor = ownField(provenance, 'actor') as string | undefined;
  const op: MemoryOpV1 = {
    op: 'forget',
    id,
    ts: normalizeMemoryTimestamp(rawTs ?? state.now()),
    actor: normalizeMemoryActor(rawActor ?? state.actor),
  };
  return applyWrite(state, op, { memoryId: id });
}

export function labelMemory(
  cortex: CortexV1,
  id: string,
  labels: string | readonly string[],
  provenance: { ts?: number; actor?: string } = {}
): CortexWriteResult<{ memory?: MemoryEngramV1; op: MemoryOpV1 }> {
  const state = snapshotCortex(cortex);
  if (typeof id !== 'string') {
    throw new Error('Memory id must be a string.');
  }
  if (!isPlainRecord(provenance)) {
    throw new Error('Cortex provenance must be a plain object.');
  }
  const rawTs = ownField(provenance, 'ts') as number | undefined;
  const rawActor = ownField(provenance, 'actor') as string | undefined;
  const normalizedLabels = validateMemoryLabels(labels);
  const op: MemoryOpV1 = {
    op: 'label',
    id,
    labels: normalizedLabels,
    ts: normalizeMemoryTimestamp(rawTs ?? state.now()),
    actor: normalizeMemoryActor(rawActor ?? state.actor),
  };
  const written = applyWrite(state, op, {});
  return {
    ...written,
    memory: written.cortex.memories.find((memory) => memory.id === id),
  };
}

export function linkMemories(
  cortex: CortexV1,
  from: string,
  to: string,
  relation: string,
  provenance: { ts?: number; actor?: string; confidence?: number } = {}
): CortexWriteResult<{ link: MemoryLinkV1; op: MemoryOpV1 }> {
  const state = snapshotCortex(cortex);
  if (typeof from !== 'string' || typeof to !== 'string') {
    throw new Error('Memory link endpoints must be strings.');
  }
  if (!isPlainRecord(provenance)) {
    throw new Error('Cortex provenance must be a plain object.');
  }
  const rawTs = ownField(provenance, 'ts') as number | undefined;
  const rawActor = ownField(provenance, 'actor') as string | undefined;
  const confidence = ownField(provenance, 'confidence') as number | undefined;
  if (
    confidence !== undefined &&
    (typeof confidence !== 'number' ||
      !Number.isFinite(confidence) ||
      Object.is(confidence, -0) ||
      confidence < 0 ||
      confidence > 1)
  ) {
    throw new Error('Memory link confidence must be a finite number between 0 and 1.');
  }
  const normalizedRelation = normalizeMemoryKind(relation);
  const ts = normalizeMemoryTimestamp(rawTs ?? state.now());
  const actor = normalizeMemoryActor(rawActor ?? state.actor);
  const link: MemoryLinkV1 = {
    version: 1,
    id: createMemoryId({
      kind: 'link',
      text: [from, normalizedRelation, to, confidence ?? ''].join('\u0001'),
      ts,
      actor,
    }),
    from,
    to,
    relation: normalizedRelation,
    ts,
    actor,
    confidence,
  };
  const op: MemoryOpV1 = {
    op: 'link',
    from,
    to,
    relation: normalizedRelation,
    confidence,
    ts,
    actor,
  };
  return applyWrite(state, op, { link });
}

function applyWrite<T extends object>(
  cortex: CortexSnapshot,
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
