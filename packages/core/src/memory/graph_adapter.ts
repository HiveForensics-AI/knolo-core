import {
  computeEdgeId,
  computeNodeId,
  normalizeClaimLabel,
} from '../graph/claim_graph.js';
import type { ClaimOp } from '../graph/log.js';
import type { MemoryEngramV1, MemoryLinkV1 } from './engram.js';
import { validateMemoryLabels } from './label.js';

type ClaimNodeOp = Extract<ClaimOp, { op: 'upsert_node' }>;
type ClaimEdgeOp = Extract<ClaimOp, { op: 'add_edge' }>;

export function memoryToClaimOps(memory: MemoryEngramV1): ClaimOp[] {
  if (!isPlainObject(memory)) {
    throw new Error('Memory engram must be a plain object.');
  }
  const rawVersion = ownField(memory, 'version');
  if (rawVersion !== undefined && rawVersion !== 1) {
    throw new Error('Memory version must be 1.');
  }
  const rawId = ownField(memory, 'id');
  const memoryLabel = memoryNodeLabel(rawId as string);
  if (!memoryLabel) {
    throw new Error('Memory id must be a non-empty string.');
  }
  const rawTs = ownField(memory, 'ts');
  if (
    typeof rawTs !== 'number' ||
    !Number.isFinite(rawTs) ||
    Object.is(rawTs, -0)
  ) {
    throw new Error('Memory timestamp must be a finite number.');
  }
  const actor = ownField(memory, 'actor');
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const links = ownField(memory, 'links');
  if (!Array.isArray(links)) {
    throw new Error('Memory links must be an array.');
  }
  const labels = normalizeEngramLabels(ownField(memory, 'labels'));

  const nodeOps = new Map<string, ClaimNodeOp>();
  const edgeOps = new Map<string, ClaimEdgeOp>();

  upsertNode(nodeOps, memoryLabel, rawTs, actor);

  for (const label of labels) {
    const entityLabel = normalizeClaimLabel(label);
    if (!entityLabel) continue;
    upsertNode(nodeOps, entityLabel, rawTs, actor);
    upsertEdge(edgeOps, memoryLabel, 'mentions', entityLabel, rawTs, actor);
  }

  for (const link of sortedLinks(links)) {
    const relation = normalizeClaimLabel(link.relation);
    if (!relation) continue;

    const targetLabel = memoryNodeLabel(link.to);
    if (!targetLabel) continue;
    upsertNode(nodeOps, targetLabel, link.ts, link.actor);
    upsertEdge(
      edgeOps,
      memoryLabel,
      relation,
      targetLabel,
      link.ts,
      link.actor
    );
  }

  return [...nodeOps.values(), ...edgeOps.values()];
}

function memoryNodeLabel(id: string): string {
  if (typeof id !== 'string') return '';
  const normalizedId = normalizeClaimLabel(id);
  if (!normalizedId) return '';
  return normalizeClaimLabel(`memory ${normalizedId}`);
}

function isNewerProvenance(
  ts: number,
  actor: string,
  prev: { ts: number; actor: string }
): boolean {
  if (ts !== prev.ts) return ts > prev.ts;
  return compareCodeUnits(actor, prev.actor) > 0;
}

function upsertNode(
  nodeOps: Map<string, ClaimNodeOp>,
  label: string,
  ts: number,
  actor: string
): void {
  if (!label) return;
  const id = computeNodeId(label);
  const prev = nodeOps.get(id);
  if (prev && !isNewerProvenance(ts, actor, prev)) return;
  nodeOps.set(id, {
    op: 'upsert_node',
    id,
    label,
    ts,
    actor,
  });
}

function upsertEdge(
  edgeOps: Map<string, ClaimEdgeOp>,
  fromLabel: string,
  relation: string,
  toLabel: string,
  ts: number,
  actor: string
): void {
  if (!fromLabel || !relation || !toLabel) return;

  const from = computeNodeId(fromLabel);
  const to = computeNodeId(toLabel);
  const id = computeEdgeId(from, relation, to);
  const prev = edgeOps.get(id);
  if (prev && !isNewerProvenance(ts, actor, prev)) return;

  edgeOps.set(id, {
    op: 'add_edge',
    from,
    p: relation,
    to,
    ts,
    actor,
  });
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwn(obj, key) ? obj[key] : undefined;
}

function normalizeEngramLabels(rawLabels: unknown): string[] {
  if (rawLabels === undefined || rawLabels === null) return [];
  if (typeof rawLabels === 'string') {
    return validateMemoryLabels(rawLabels);
  }
  if (!Array.isArray(rawLabels)) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }
  const len = rawLabels.length;
  const copy: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawLabels.length !== len) {
      throw new Error('Memory labels array mutated during traversal.');
    }
    if (!hasOwn(rawLabels, i)) {
      throw new Error('Memory labels must not contain sparse holes.');
    }
    const label = rawLabels[i];
    if (rawLabels.length !== len) {
      throw new Error('Memory labels array mutated during traversal.');
    }
    if (typeof label !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    copy.push(label);
  }
  if (rawLabels.length !== len) {
    throw new Error('Memory labels array mutated during traversal.');
  }
  return validateMemoryLabels(copy);
}

function sortedLinks(memoryLinks: ReadonlyArray<MemoryLinkV1>): MemoryLinkV1[] {
  const len = memoryLinks.length;
  const copy: MemoryLinkV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (memoryLinks.length !== len) {
      throw new Error('Memory links array mutated during traversal.');
    }
    if (!hasOwn(memoryLinks, i)) {
      throw new Error('Memory links must not contain sparse holes.');
    }
    const link = memoryLinks[i];
    if (memoryLinks.length !== len) {
      throw new Error('Memory links array mutated during traversal.');
    }
    if (!isPlainObject(link)) {
      throw new Error('Memory link must be a plain object.');
    }
    const ts = ownField(link, 'ts');
    if (typeof ts !== 'number' || !Number.isFinite(ts) || Object.is(ts, -0)) {
      throw new Error('Memory link timestamp must be a finite number.');
    }
    const version = ownField(link, 'version');
    const actor = ownField(link, 'actor');
    const relation = ownField(link, 'relation');
    const from = ownField(link, 'from');
    const to = ownField(link, 'to');
    const id = ownField(link, 'id');
    const confidence = ownField(link, 'confidence');
    if (memoryLinks.length !== len) {
      throw new Error('Memory links array mutated during traversal.');
    }
    if (version !== undefined && version !== 1) {
      throw new Error('Memory link version must be 1.');
    }
    if (from !== undefined && typeof from !== 'string') {
      throw new Error('Memory link from must be a string.');
    }
    if (
      confidence !== undefined &&
      (typeof confidence !== 'number' ||
        !Number.isFinite(confidence) ||
        Object.is(confidence, -0) ||
        confidence < 0 ||
        confidence > 1)
    ) {
      throw new Error(
        'Memory link confidence must be a finite number between 0 and 1.'
      );
    }
    if (
      typeof actor !== 'string' ||
      typeof relation !== 'string' ||
      typeof to !== 'string' ||
      typeof id !== 'string'
    ) {
      throw new Error('Memory link fields must be strings.');
    }
    if (!actor.trim()) {
      throw new Error('Memory link actor must be a non-empty string.');
    }
    copy.push({
      version: 1,
      id,
      from: from ?? '',
      to,
      relation,
      ts,
      actor,
      ...(confidence !== undefined ? { confidence } : {}),
    });
  }
  if (memoryLinks.length !== len) {
    throw new Error('Memory links array mutated during traversal.');
  }
  return copy.sort(
    (a, b) =>
      a.ts - b.ts ||
      compareCodeUnits(a.actor, b.actor) ||
      compareCodeUnits(a.relation, b.relation) ||
      compareCodeUnits(a.to, b.to) ||
      compareCodeUnits(a.id, b.id)
  );
}
