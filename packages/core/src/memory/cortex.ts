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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

export function createCortex(opts: {
  actor?: string;
  now?: () => number;
  log?: MemoryLogV1;
} = {}): CortexV1 {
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
      !Array.isArray(ownProp(logOpt, 'ops'))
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
  const confidence = normalizeLinkConfidence(ownProp(resolved.record, 'confidence'));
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
