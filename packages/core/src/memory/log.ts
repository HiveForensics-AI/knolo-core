import { getTextDecoder, getTextEncoder } from '../utils/utf8.js';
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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK_GETTER = Object.getOwnPropertyDescriptor(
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
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK_GETTER, value)
  );
}

function snapshotUint8Array(data: unknown): Uint8Array {
  if (
    !data ||
    typeof data !== 'object' ||
    !ArrayBuffer.isView(data) ||
    !TYPED_ARRAY_TAG_GETTER
  ) {
    throw new Error('Invalid MemoryLog payload');
  }
  try {
    if (TYPED_ARRAY_TAG_GETTER.call(data) !== 'Uint8Array') {
      throw new Error('Invalid MemoryLog payload');
    }
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(data) as ArrayBufferLike)
      : (data as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(data))
      : (data as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(data))
      : (data as Uint8Array).byteLength;
    const isShared = hasIntrinsicSlot(
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
      backing
    );
    if (!isShared) {
      if (ARRAY_BUFFER_DETACHED_GETTER?.call(backing) === true) {
        throw new Error('Invalid MemoryLog payload');
      }
      const backingLength = Number(
        ARRAY_BUFFER_BYTE_LENGTH_GETTER!.call(backing)
      );
      if (byteOffset + byteLength > backingLength) {
        throw new Error('Invalid MemoryLog payload');
      }
    }
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error('Invalid MemoryLog payload');
  }
}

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
  const bytes = snapshotUint8Array(data);
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid MemoryLog payload');
  }
  if (
    !isPlainObject(parsed) ||
    ownField(parsed, 'version') !== 1 ||
    !Array.isArray(ownField(parsed, 'ops'))
  ) {
    throw new Error('Invalid MemoryLog payload');
  }

  return normalizeMemoryLog({
    version: 1,
    ops: ownField(parsed, 'ops') as MemoryOpV1[],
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
  if (isExoticBuiltinObject(value)) return false;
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
