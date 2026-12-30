import {
  computeEdgeId,
  computeNodeId,
  normalizeClaimLabel,
} from '../graph/claim_graph.js';
import type { ClaimOp } from '../graph/log.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import type { MemoryEngramV1, MemoryLinkV1 } from './engram.js';
import { validateMemoryLabels } from './label.js';

type ClaimNodeOp = Extract<ClaimOp, { op: 'upsert_node' }>;
type ClaimEdgeOp = Extract<ClaimOp, { op: 'add_edge' }>;

const MAX_MEMORY_ARRAY_LEN = 100_000;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJECT_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const IS_GENERATOR_OBJECT: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isGeneratorObject?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn =
      host.process?.getBuiltinModule?.('node:util/types')?.isGeneratorObject;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const IS_PROXY: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isProxy?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn = host.process?.getBuiltinModule?.('node:util/types')?.isProxy;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  try {
    if (typeof DOMException !== 'function' || !DOMException.prototype) {
      return undefined;
    }
    const nullSample = Object.setPrototypeOf(new DOMException(''), null);
    const objSample = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
    for (const prop of ['name', 'message', 'code'] as const) {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      )?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullSample, []);
        REFLECT_APPLY(getter, objSample, []);
        return getter;
      } catch {
        // getter cannot detect prototype-stripped DOMException
      }
    }
  } catch {
    // DOMException unavailable
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    if (typeof DOMException !== 'function') return [];
    const wellKnown = new Set<symbol>();
    for (const key of Object.getOwnPropertyNames(Symbol)) {
      const sym = (Symbol as unknown as Record<string, unknown>)[key];
      if (typeof sym === 'symbol') wellKnown.add(sym);
    }
    const sample = new DOMException('');
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) => !wellKnown.has(sym)
    );
  } catch {
    return [];
  }
})();

const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();

type WebProbe = [Function | undefined, unknown[]];

const WEB_PROBES: WebProbe[] = [
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [DOM_EXCEPTION_GETTER, []],
  [GENERATOR_RETURN, []],
];
const CLEARED_WEB_SLOTS = new WeakSet<object>();

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function probeWebSlots(value: object): boolean {
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  for (let i = 0; i < WEB_PROBES.length; i += 1) {
    const [method, args] = WEB_PROBES[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this web built-in
    }
  }
  return false;
}

function hasWebBuiltInSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  let matched = false;
  if (
    limit &&
    !REFLECT_APPLY(HAS_OWN, limit, ['get']) &&
    !REFLECT_APPLY(HAS_OWN, limit, ['set']) &&
    limit.writable === true
  ) {
    const target = Error as { stackTraceLimit?: unknown };
    target.stackTraceLimit = 0;
    try {
      matched = probeWebSlots(value);
    } finally {
      target.stackTraceLimit = limit.value;
    }
  } else {
    matched = probeWebSlots(value);
  }
  if (!matched && IS_PROXY !== undefined && !IS_PROXY(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return matched;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (IS_GENERATOR_OBJECT && IS_GENERATOR_OBJECT(value)) return true;
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltInSlot(value)) return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnField(
  obj: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    return hasOwn(obj, key) ? obj[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

export function memoryToClaimOps(memory: MemoryEngramV1): ClaimOp[] {
  if (!isPlainObject(memory)) {
    throw new Error('Memory engram must be a plain object.');
  }
  const rawVersion = readOwnField(
    memory,
    'version',
    'Memory version could not be read.'
  );
  if (rawVersion !== undefined && rawVersion !== 1) {
    throw new Error('Memory version must be 1.');
  }
  const rawId = readOwnField(memory, 'id', 'Memory id could not be read.');
  const memoryLabel = memoryNodeLabel(rawId as string);
  if (!memoryLabel) {
    throw new Error('Memory id must be a non-empty string.');
  }
  const rawTs = readOwnField(
    memory,
    'ts',
    'Memory timestamp could not be read.'
  );
  if (
    typeof rawTs !== 'number' ||
    !Number.isFinite(rawTs) ||
    Object.is(rawTs, -0)
  ) {
    throw new Error('Memory timestamp must be a finite number.');
  }
  const actor = readOwnField(
    memory,
    'actor',
    'Memory actor could not be read.'
  );
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const links = readOwnField(
    memory,
    'links',
    'Memory links could not be read.'
  );
  if (!safeIsArray(links)) {
    throw new Error('Memory links must be an array.');
  }
  const rawLabels = readOwnField(
    memory,
    'labels',
    'Memory labels could not be read.'
  );
  const labels = normalizeEngramLabels(rawLabels);

  const nodeOps = new Map<string, ClaimNodeOp>();
  const edgeOps = new Map<string, ClaimEdgeOp>();

  upsertNode(nodeOps, memoryLabel, rawTs, actor);

  for (const label of labels) {
    const entityLabel = normalizeClaimLabel(label);
    if (!entityLabel) continue;
    upsertNode(nodeOps, entityLabel, rawTs, actor);
    upsertEdge(edgeOps, memoryLabel, 'mentions', entityLabel, rawTs, actor);
  }

  for (const link of sortedLinks(links as ReadonlyArray<MemoryLinkV1>)) {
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

function readCheckedLength(arr: readonly unknown[], label: string): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error(`Memory ${label} array length could not be read.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error(`Memory ${label} array length must be a valid integer.`);
  }
  if (len > MAX_MEMORY_ARRAY_LEN) {
    throw new Error(`Memory ${label} array exceeds maximum length.`);
  }
  if (len > 0) {
    let hasFirst = false;
    let hasLast = false;
    try {
      hasFirst = hasOwn(arr, 0);
      hasLast = hasOwn(arr, len - 1);
    } catch {
      throw new Error(`Memory ${label} array could not be inspected.`);
    }
    if (!hasFirst || !hasLast) {
      throw new Error(`Memory ${label} must not contain sparse holes.`);
    }
  }
  return len;
}

function assertLengthUnchanged(
  arr: readonly unknown[],
  expected: number,
  label: string
): void {
  let curLen: unknown;
  try {
    curLen = arr.length;
  } catch {
    throw new Error(`Memory ${label} array length could not be read.`);
  }
  if (!Object.is(curLen, expected)) {
    throw new Error(`Memory ${label} array mutated during traversal.`);
  }
}

function normalizeEngramLabels(rawLabels: unknown): string[] {
  if (rawLabels === undefined || rawLabels === null) return [];
  if (typeof rawLabels === 'string') {
    return validateMemoryLabels(rawLabels);
  }
  if (!safeIsArray(rawLabels)) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }
  const len = readCheckedLength(rawLabels, 'labels');
  const copy: string[] = [];
  for (let i = 0; i < len; i += 1) {
    assertLengthUnchanged(rawLabels, len, 'labels');
    let hasIdx = false;
    try {
      hasIdx = hasOwn(rawLabels, i);
    } catch {
      throw new Error('Memory labels element could not be inspected.');
    }
    if (!hasIdx) {
      throw new Error('Memory labels must not contain sparse holes.');
    }
    let label: unknown;
    try {
      label = rawLabels[i];
    } catch {
      throw new Error('Memory labels element could not be read.');
    }
    assertLengthUnchanged(rawLabels, len, 'labels');
    if (typeof label !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    copy.push(label);
  }
  assertLengthUnchanged(rawLabels, len, 'labels');
  return validateMemoryLabels(copy);
}

function sortedLinks(memoryLinks: ReadonlyArray<MemoryLinkV1>): MemoryLinkV1[] {
  const len = readCheckedLength(memoryLinks, 'links');
  const copy: MemoryLinkV1[] = [];
  for (let i = 0; i < len; i += 1) {
    assertLengthUnchanged(memoryLinks, len, 'links');
    let hasIdx = false;
    try {
      hasIdx = hasOwn(memoryLinks, i);
    } catch {
      throw new Error('Memory links element could not be inspected.');
    }
    if (!hasIdx) {
      throw new Error('Memory links must not contain sparse holes.');
    }
    let link: unknown;
    try {
      link = memoryLinks[i];
    } catch {
      throw new Error('Memory links element could not be read.');
    }
    assertLengthUnchanged(memoryLinks, len, 'links');
    if (!isPlainObject(link)) {
      throw new Error('Memory link must be a plain object.');
    }
    const ts = readOwnField(
      link,
      'ts',
      'Memory link timestamp could not be read.'
    );
    if (typeof ts !== 'number' || !Number.isFinite(ts) || Object.is(ts, -0)) {
      throw new Error('Memory link timestamp must be a finite number.');
    }
    const version = readOwnField(
      link,
      'version',
      'Memory link version could not be read.'
    );
    const actor = readOwnField(
      link,
      'actor',
      'Memory link actor could not be read.'
    );
    const relation = readOwnField(
      link,
      'relation',
      'Memory link relation could not be read.'
    );
    const from = readOwnField(
      link,
      'from',
      'Memory link from could not be read.'
    );
    const to = readOwnField(link, 'to', 'Memory link to could not be read.');
    const id = readOwnField(link, 'id', 'Memory link id could not be read.');
    const confidence = readOwnField(
      link,
      'confidence',
      'Memory link confidence could not be read.'
    );
    assertLengthUnchanged(memoryLinks, len, 'links');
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
  assertLengthUnchanged(memoryLinks, len, 'links');
  return copy.sort(
    (a, b) =>
      (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0) ||
      compareCodeUnits(a.actor, b.actor) ||
      compareCodeUnits(a.relation, b.relation) ||
      compareCodeUnits(a.to, b.to) ||
      compareCodeUnits(a.id, b.id)
  );
}
