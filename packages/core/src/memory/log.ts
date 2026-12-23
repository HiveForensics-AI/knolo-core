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
  const ops = snapshotLogOps(log);
  if (!isPlainObject(op)) {
    throw new Error('Invalid MemoryOp payload');
  }
  return { version: 1, ops: [...ops, op] };
}

export function mergeMemoryLogs(a: MemoryLogV1, b: MemoryLogV1): MemoryLogV1 {
  const opsA = snapshotLogOps(a);
  const opsB = snapshotLogOps(b);
  return { version: 1, ops: [...opsA, ...opsB].sort(compareMemoryOps) };
}

export function serializeMemoryLog(log: MemoryLogV1): Uint8Array {
  const enc = getTextEncoder();
  return enc.encode(JSON.stringify(normalizeMemoryLog(log)));
}

export function deserializeMemoryLog(data: Uint8Array): MemoryLogV1 {
  const copy = copyNonDetachedBytes(data);
  if (!copy) {
    throw new Error('Invalid MemoryLog payload');
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(copy);
  } catch {
    throw new Error('Invalid MemoryLog payload');
  }
  const parsed: unknown = JSON.parse(text);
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
  const pendingLabels = new Map<string, Set<string>>();
  const pendingLinks = new Map<string, Map<string, MemoryLinkV1>>();

  for (const op of [...log.ops].sort(compareMemoryOps)) {
    if (op.op === 'remember') {
      if (tombstones.has(op.memory.id)) continue;

      const memory = normalizeMemoryInput(op.memory, {
        actor: op.actor,
        ts: op.ts,
      });
      const mergedLabels = mergeLabels(
        memory.labels,
        pendingLabels.get(memory.id)
      );
      const mergedLinks = mergeLinks(
        memory.id,
        memory.links,
        pendingLinks.get(memory.id)
      );

      memories.set(memory.id, {
        ...memory,
        labels: mergedLabels,
        links: mergedLinks,
      });
      pendingLabels.delete(memory.id);
      pendingLinks.delete(memory.id);
      continue;
    }

    if (op.op === 'forget') {
      memories.delete(op.id);
      tombstones.add(op.id);
      pendingLabels.delete(op.id);
      pendingLinks.delete(op.id);
      continue;
    }

    if (op.op === 'label') {
      if (tombstones.has(op.id)) continue;
      const labels = validateMemoryLabelsInCodeUnitOrder(op.labels);
      const memory = memories.get(op.id);
      if (memory) {
        memories.set(op.id, {
          ...memory,
          labels: validateMemoryLabelsInCodeUnitOrder([
            ...memory.labels,
            ...labels,
          ]),
        });
      } else if (labels.length > 0) {
        const pending = pendingLabels.get(op.id) ?? new Set<string>();
        for (const label of labels) pending.add(label);
        pendingLabels.set(op.id, pending);
      }
      continue;
    }

    if (tombstones.has(op.from)) continue;
    const link = createLink(op);
    const memory = memories.get(op.from);
    if (memory) {
      memories.set(op.from, {
        ...memory,
        links: mergeLinks(memory.id, memory.links, new Map([[link.id, link]])),
      });
    } else {
      const pending =
        pendingLinks.get(op.from) ?? new Map<string, MemoryLinkV1>();
      pending.set(link.id, link);
      pendingLinks.set(op.from, pending);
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
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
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

function copyNonDetachedBytes(raw: unknown): Uint8Array | null {
  if (!raw || typeof raw !== 'object') return null;
  if (
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []) !== 'Uint8Array') {
      return null;
    }
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      raw,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        const backingLen = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
        if ((buffer as { detached?: unknown }).detached === true) return null;
        if (backingLen === 0) {
          try {
            new Uint8Array(buffer as ArrayBuffer);
          } catch {
            return null;
          }
        }
        if (byteOffset + byteLength > backingLen) return null;
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
          const sharedLen = REFLECT_APPLY(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH,
            buffer,
            []
          );
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
  } catch {
    return null;
  }
}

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

function snapshotLogOps(log: unknown): MemoryOpV1[] {
  if (!isPlainObject(log) || ownField(log, 'version') !== 1) {
    throw new Error('Invalid MemoryLog payload');
  }
  const rawOps = ownField(log, 'ops');
  if (!ARRAY_IS_ARRAY(rawOps)) {
    throw new Error('Invalid MemoryLog payload');
  }
  const len = rawOps.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(rawOps).length < len
  ) {
    throw new Error('Invalid MemoryOp payload');
  }
  const out: MemoryOpV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, rawOps, [i])) {
      throw new Error('Invalid MemoryOp payload');
    }
    const item = rawOps[i];
    if (rawOps.length !== len) {
      throw new Error('Invalid MemoryOp payload');
    }
    out.push(item as MemoryOpV1);
  }
  return out;
}

function normalizeMemoryLog(log: MemoryLogV1): MemoryLogV1 {
  const rawOps = snapshotLogOps(log);
  const ops: MemoryOpV1[] = [];
  for (let i = 0; i < rawOps.length; i += 1) {
    ops.push(normalizeMemoryOp(rawOps[i]));
  }
  return {
    version: 1,
    ops: ops.sort(compareMemoryOps),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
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
    const rawId = ownField(record, 'id');
    if (typeof rawId !== 'string' || rawId.trim().length === 0) {
      throw new Error('Invalid MemoryOp payload');
    }
    return {
      op: 'forget',
      ts: normalizeMemoryTimestamp(rawTs),
      actor: normalizeMemoryActor(rawActor),
      id: rawId,
    };
  }

  if (opKind === 'label') {
    const rawId = ownField(record, 'id');
    if (typeof rawId !== 'string' || rawId.trim().length === 0) {
      throw new Error('Invalid MemoryOp payload');
    }
    return {
      op: 'label',
      ts: normalizeMemoryTimestamp(rawTs),
      actor: normalizeMemoryActor(rawActor),
      id: rawId,
      labels: validateMemoryLabelsInCodeUnitOrder(
        ownField(record, 'labels') as Parameters<
          typeof validateMemoryLabelsInHostOrder
        >[0]
      ),
    };
  }

  if (opKind === 'link') {
    const rawFrom = ownField(record, 'from');
    const rawTo = ownField(record, 'to');
    if (
      typeof rawFrom !== 'string' ||
      rawFrom.trim().length === 0 ||
      typeof rawTo !== 'string' ||
      rawTo.trim().length === 0
    ) {
      throw new Error('Invalid MemoryOp payload');
    }
    const confidence = ownField(record, 'confidence');
    if (confidence !== undefined && typeof confidence !== 'number') {
      throw new Error('Invalid MemoryOp payload');
    }
    return {
      op: 'link',
      ts: normalizeMemoryTimestamp(rawTs),
      actor: normalizeMemoryActor(rawActor),
      from: rawFrom,
      to: rawTo,
      relation: normalizeMemoryKind(ownField(record, 'relation') as string),
      confidence: confidence === undefined ? undefined : clamp01(confidence),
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
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}
