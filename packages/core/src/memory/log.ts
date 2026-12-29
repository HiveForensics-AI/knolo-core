import { getTextEncoder } from '../utils/utf8.js';
import type { MemoryEngramV1, MemoryLinkV1 } from './engram.js';
import {
  createMemoryId,
  normalizeMemoryActor,
  normalizeMemoryInput,
  normalizeMemoryKind,
  normalizeMemoryNamespace,
  normalizeMemorySource,
  normalizeMemoryTimestamp,
} from './engram.js';
import {
  matchesMemoryLabels,
  validateMemoryLabels as validateMemoryLabelsInHostOrder,
} from './label.js';

export type MemoryOpV1 =
  | {
      op: 'remember';
      ts: number;
      actor: string;
      memory: MemoryEngramV1;
    }
  | {
      op: 'forget';
      ts: number;
      actor: string;
      id: string;
    }
  | {
      op: 'label';
      ts: number;
      actor: string;
      id: string;
      labels: string[];
    }
  | {
      op: 'link';
      ts: number;
      actor: string;
      from: string;
      to: string;
      relation: string;
      confidence?: number;
    };

export type MemoryLogV1 = { version: 1; ops: MemoryOpV1[] };

export function createMemoryLog(): MemoryLogV1 {
  return { version: 1, ops: [] };
}

export function appendMemoryOp(log: MemoryLogV1, op: MemoryOpV1): MemoryLogV1 {
  return { version: 1, ops: [...log.ops, op] };
}

export function mergeMemoryLogs(a: MemoryLogV1, b: MemoryLogV1): MemoryLogV1 {
  return { version: 1, ops: [...a.ops, ...b.ops].sort(compareMemoryOps) };
}

export function serializeMemoryLog(log: MemoryLogV1): Uint8Array {
  const enc = getTextEncoder();
  return enc.encode(JSON.stringify(normalizeMemoryLog(log)));
}

export function deserializeMemoryLog(data: Uint8Array): MemoryLogV1 {
  const isUint8Array = (value: unknown): value is Uint8Array => {
    const tagGetter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(Uint8Array.prototype),
      Symbol.toStringTag
    )?.get;
    if (typeof tagGetter !== 'function') return value instanceof Uint8Array;
    try {
      return tagGetter.call(value) === 'Uint8Array';
    } catch {
      return false;
    }
  };
  if (!isUint8Array(data)) {
    throw new Error('Invalid MemoryLog payload');
  }
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid MemoryLog payload');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as { version?: unknown }).version !== 1 ||
    !Array.isArray((parsed as { ops?: unknown }).ops)
  ) {
    throw new Error('Invalid MemoryLog payload');
  }

  return normalizeMemoryLog({
    version: 1,
    ops: (parsed as { ops: MemoryOpV1[] }).ops,
  });
}

export function applyMemoryLog(log: MemoryLogV1): MemoryEngramV1[] {
  const memories = new Map<string, MemoryEngramV1>();
  const tombstones = new Set<string>();
  // Labels and links from their own ops. Keep them after the memory exists:
  // merged logs can repeat its remember op, which rebuilds the memory.
  const addedLabels = new Map<string, Set<string>>();
  const addedLinks = new Map<string, Map<string, MemoryLinkV1>>();

  for (const op of [...log.ops].sort(compareMemoryOps)) {
    if (op.op === 'remember') {
      if (tombstones.has(op.memory.id)) continue;

      const memory = normalizeMemoryInput(op.memory, {
        actor: op.actor,
        ts: op.ts,
      });
      const mergedLabels = mergeLabels(
        memory.labels,
        addedLabels.get(memory.id)
      );
      const mergedLinks = mergeLinks(
        memory.id,
        memory.links,
        addedLinks.get(memory.id)
      );

      memories.set(memory.id, {
        ...memory,
        labels: mergedLabels,
        links: mergedLinks,
      });
      continue;
    }

    if (op.op === 'forget') {
      memories.delete(op.id);
      tombstones.add(op.id);
      addedLabels.delete(op.id);
      addedLinks.delete(op.id);
      continue;
    }

    if (op.op === 'label') {
      if (tombstones.has(op.id)) continue;
      const labels = validateMemoryLabelsInCodeUnitOrder(op.labels);
      const added = addedLabels.get(op.id) ?? new Set<string>();
      for (const label of labels) added.add(label);
      addedLabels.set(op.id, added);
      const memory = memories.get(op.id);
      if (memory) {
        memories.set(op.id, {
          ...memory,
          labels: validateMemoryLabelsInCodeUnitOrder([
            ...memory.labels,
            ...labels,
          ]),
        });
      }
      continue;
    }

    if (tombstones.has(op.from)) continue;
    const link = createLink(op);
    const added = addedLinks.get(op.from) ?? new Map<string, MemoryLinkV1>();
    added.set(link.id, link);
    addedLinks.set(op.from, added);
    const memory = memories.get(op.from);
    if (memory) {
      memories.set(op.from, {
        ...memory,
        links: mergeLinks(memory.id, memory.links, new Map([[link.id, link]])),
      });
    }
  }

  return [...memories.values()]
    .map((memory) => ({
      ...memory,
      labels: [...memory.labels].sort(compareCodeUnits),
      links: [...memory.links].sort((a, b) => compareCodeUnits(a.id, b.id)),
    }))
    .sort((a, b) => a.ts - b.ts || compareCodeUnits(a.id, b.id));
}

function normalizeMemoryLog(log: MemoryLogV1): MemoryLogV1 {
  const ops: MemoryOpV1[] = [];
  for (let i = 0; i < log.ops.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(log.ops, i)) {
      throw new Error('Invalid MemoryOp payload');
    }
    ops.push(normalizeMemoryOp(log.ops[i]));
  }
  return {
    version: 1,
    ops: ops.sort(compareMemoryOps),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function normalizeMemoryOp(op: MemoryOpV1): MemoryOpV1 {
  if (!isPlainObject(op)) {
    throw new Error('Invalid MemoryOp payload');
  }

  const record = op as Record<string, unknown>;
  const opKind = ownField(record, 'op');
  const rawTs = ownField(record, 'ts') as number;
  const rawActor = ownField(record, 'actor') as string;

  if (opKind === 'remember') {
    const memory = normalizeMemoryInput(
      ownField(record, 'memory') as MemoryEngramV1,
      {
        actor: rawActor,
        ts: rawTs,
      }
    );
    return {
      op: 'remember',
      ts: normalizeMemoryTimestamp(rawTs),
      actor: normalizeMemoryActor(rawActor),
      // normalizeMemoryInput() validates labels in host-locale order.
      memory: { ...memory, labels: [...memory.labels].sort(compareCodeUnits) },
    };
  }

  if (opKind === 'forget') {
    const ts = normalizeMemoryTimestamp(rawTs);
    const actor = normalizeMemoryActor(rawActor);
    if (!actor) {
      throw new Error('Memory actor must be a non-empty string.');
    }
    const id = ownField(record, 'id');
    if (typeof id !== 'string') {
      throw new Error('Memory id must be a string.');
    }
    return {
      op: 'forget',
      ts,
      actor,
      id,
    };
  }

  if (opKind === 'label') {
    const ts = normalizeMemoryTimestamp(rawTs);
    const actor = normalizeMemoryActor(rawActor);
    if (!actor) {
      throw new Error('Memory actor must be a non-empty string.');
    }
    const id = ownField(record, 'id');
    if (typeof id !== 'string') {
      throw new Error('Memory id must be a string.');
    }
    return {
      op: 'label',
      ts,
      actor,
      id,
      labels: validateMemoryLabelsInCodeUnitOrder(
        ownField(record, 'labels') as Parameters<
          typeof validateMemoryLabelsInHostOrder
        >[0]
      ),
    };
  }

  if (opKind === 'link') {
    const ts = normalizeMemoryTimestamp(rawTs);
    const actor = normalizeMemoryActor(rawActor);
    if (!actor) {
      throw new Error('Memory actor must be a non-empty string.');
    }
    const from = ownField(record, 'from');
    const to = ownField(record, 'to');
    if (typeof from !== 'string' || typeof to !== 'string') {
      throw new Error('Memory link endpoints must be strings.');
    }
    const relation = normalizeMemoryKind(ownField(record, 'relation') as string);
    if (!relation) {
      throw new Error('Memory link relation must be a non-empty string.');
    }
    const rawConfidence = ownField(record, 'confidence');
    let confidence: number | undefined;
    if (rawConfidence !== undefined) {
      if (typeof rawConfidence !== 'number' || !Number.isFinite(rawConfidence)) {
        throw new Error('Memory link confidence must be a finite number.');
      }
      const clamped = clamp01(rawConfidence);
      confidence = clamped === 0 ? 0 : clamped;
    }
    return {
      op: 'link',
      ts,
      actor,
      from,
      to,
      relation,
      confidence,
    };
  }

  throw new Error('Invalid MemoryOp payload');
}

// Order by UTF-16 code units, the same order as Array.prototype.sort() with no
// comparator. localeCompare() depends on the host's ICU locale, which would let
// the same input produce different results on different machines.
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

// validateMemoryLabels() in label.ts sorts labels with localeCompare(), so sort
// its result again: normalized labels are serialized and must not depend on
// the host locale.
function validateMemoryLabelsInCodeUnitOrder(
  labels: Parameters<typeof validateMemoryLabelsInHostOrder>[0]
): string[] {
  return [...validateMemoryLabelsInHostOrder(labels)].sort(compareCodeUnits);
}

function compareMemoryOps(a: MemoryOpV1, b: MemoryOpV1): number {
  const tsA = a.ts;
  const tsB = b.ts;
  if (tsA !== tsB) return tsA - tsB;

  const actorCmp = compareCodeUnits(a.actor, b.actor);
  if (actorCmp !== 0) return actorCmp;

  const rankA = memoryOpRank(a.op);
  const rankB = memoryOpRank(b.op);
  if (rankA !== rankB) return rankA - rankB;

  return compareCodeUnits(
    stableSerializeMemoryOp(a),
    stableSerializeMemoryOp(b)
  );
}

function memoryOpRank(op: MemoryOpV1['op']): number {
  switch (op) {
    case 'remember':
      return 0;
    case 'label':
      return 1;
    case 'link':
      return 2;
    case 'forget':
      return 3;
  }
}

function stableSerializeMemoryOp(op: MemoryOpV1): string {
  if (op.op === 'remember') {
    const memory = op.memory;
    return [
      'remember',
      memory.id,
      memory.kind,
      memory.text,
      // Ops are compared before they are normalized, so their labels can be
      // in any order; sort them so the tie-break key is the same on every host.
      memory.labels.slice().sort(compareCodeUnits).join(','),
      memory.namespace ?? '',
      memory.source ?? '',
      memory.importance ?? '',
      memory.confidence ?? '',
    ].join('|');
  }

  if (op.op === 'forget') {
    return ['forget', op.id].join('|');
  }

  if (op.op === 'label') {
    return [
      'label',
      op.id,
      op.labels.slice().sort(compareCodeUnits).join(','),
    ].join('|');
  }

  return ['link', op.from, op.to, op.relation, op.confidence ?? ''].join('|');
}

function mergeLabels(labels: string[], pending?: Set<string>): string[] {
  if (!pending || pending.size === 0) return [...labels].sort(compareCodeUnits);
  return validateMemoryLabelsInCodeUnitOrder([...labels, ...pending]);
}

function mergeLinks(
  fromId: string,
  links: MemoryLinkV1[],
  pending?: Map<string, MemoryLinkV1>
): MemoryLinkV1[] {
  const map = new Map<string, MemoryLinkV1>(
    links.map((link) => [link.id, link])
  );
  if (pending) {
    for (const [id, link] of pending) {
      if (link.from === fromId) {
        map.set(id, link);
      }
    }
  }
  return [...map.values()].sort((a, b) => compareCodeUnits(a.id, b.id));
}

function createLink(op: Extract<MemoryOpV1, { op: 'link' }>): MemoryLinkV1 {
  return {
    version: 1,
    id: createMemoryId({
      kind: 'link',
      text: [op.from, op.relation, op.to, op.confidence ?? ''].join('\u0001'),
      ts: op.ts,
      actor: op.actor,
    }),
    from: op.from,
    to: op.to,
    relation: op.relation,
    ts: op.ts,
    actor: op.actor,
    confidence: op.confidence,
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  // <= so that -0 also becomes a real 0.
  if (value <= 0) return 0;
  if (value > 1) return 1;
  return value;
}
