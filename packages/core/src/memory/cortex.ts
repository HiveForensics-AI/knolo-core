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

function hasOwn(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return hasOwn(value, key)
    ? (value as Record<string | number, unknown>)[key]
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
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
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
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_REGISTRY_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  let log: MemoryLogV1;
  if (rawLog !== undefined) {
    if (
      !isPlainRecord(rawLog) ||
      ownField(rawLog, 'version') !== 1 ||
      !Array.isArray(ownField(rawLog, 'ops'))
    ) {
      throw new Error('Cortex log option must be a valid MemoryLogV1.');
    }
    const rawOps = ownField(rawLog, 'ops') as MemoryOpV1[];
    const ops: MemoryOpV1[] = [];
    for (let i = 0; i < rawOps.length; i += 1) {
      if (!hasOwn(rawOps, i)) {
        throw new Error('Cortex log ops must not be sparse.');
      }
      ops.push(rawOps[i]);
    }
    log = { version: 1, ops };
  } else {
    log = createMemoryLog();
  }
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
  if (!isPlainRecord(provenance)) {
    throw new Error('Cortex provenance must be a plain object.');
  }
  const rawTs = ownField(provenance, 'ts') as number | undefined;
  const rawActor = ownField(provenance, 'actor') as string | undefined;
  const op: MemoryOpV1 = {
    op: 'forget',
    id,
    ts: normalizeMemoryTimestamp(rawTs ?? cortex.now()),
    actor: normalizeMemoryActor(rawActor ?? cortex.actor),
  };
  return applyWrite(cortex, op, { memoryId: id });
}

export function labelMemory(
  cortex: CortexV1,
  id: string,
  labels: string | readonly string[],
  provenance: { ts?: number; actor?: string } = {}
): CortexWriteResult<{ memory?: MemoryEngramV1; op: MemoryOpV1 }> {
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
    ts: normalizeMemoryTimestamp(rawTs ?? cortex.now()),
    actor: normalizeMemoryActor(rawActor ?? cortex.actor),
  };
  const written = applyWrite(cortex, op, {});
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
  const ts = normalizeMemoryTimestamp(rawTs ?? cortex.now());
  const actor = normalizeMemoryActor(rawActor ?? cortex.actor);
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
