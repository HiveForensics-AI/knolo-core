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

const HAS_OWN = Object.prototype.hasOwnProperty;
const GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const OBJECT_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const REGEXP_PROTO = RegExp.prototype;
const NOOP = (): void => {};
const SENTINEL_TARGET = {};

function ownField(value: object, key: PropertyKey): unknown {
  const desc = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
  if (!desc) return undefined;
  if (HAS_OWN.call(desc, 'value')) {
    return desc.value;
  }
  if (typeof desc.get === 'function') {
    return REFLECT_APPLY(desc.get, value, []);
  }
  return undefined;
}

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
};

type BrandProbe = {
  fn: Function;
  args: readonly unknown[];
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule !== 'function') return undefined;
    const utilMod = proc.getBuiltinModule('node:util') as
      { types?: NodeUtilTypes } | undefined;
    if (utilMod && typeof utilMod.types === 'object' && utilMod.types) {
      return utilMod.types;
    }
    const utilTypes = proc.getBuiltinModule('node:util/types') as
      NodeUtilTypes | undefined;
    return utilTypes && typeof utilTypes === 'object' ? utilTypes : undefined;
  } catch {
    return undefined;
  }
}

function getGetter(
  proto: object | null | undefined,
  prop: string
): Function | undefined {
  if (!proto) return undefined;
  return GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
}

function pushProbe(
  out: BrandProbe[],
  fn: Function | undefined,
  args: readonly unknown[] = []
): void {
  if (typeof fn === 'function') {
    out.push({ fn, args });
  }
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_CHECKS: Array<(value: unknown) => boolean> | null =
  NODE_UTIL_TYPES
    ? ([
        NODE_UTIL_TYPES.isNativeError,
        NODE_UTIL_TYPES.isDate,
        NODE_UTIL_TYPES.isMap,
        NODE_UTIL_TYPES.isSet,
        NODE_UTIL_TYPES.isRegExp,
        NODE_UTIL_TYPES.isPromise,
        NODE_UTIL_TYPES.isWeakMap,
        NODE_UTIL_TYPES.isWeakSet,
        NODE_UTIL_TYPES.isBoxedPrimitive,
        NODE_UTIL_TYPES.isAnyArrayBuffer,
        NODE_UTIL_TYPES.isArrayBufferView,
        NODE_UTIL_TYPES.isArgumentsObject,
        NODE_UTIL_TYPES.isGeneratorObject,
        NODE_UTIL_TYPES.isMapIterator,
        NODE_UTIL_TYPES.isSetIterator,
        NODE_UTIL_TYPES.isModuleNamespaceObject,
        NODE_UTIL_TYPES.isCryptoKey,
        NODE_UTIL_TYPES.isKeyObject,
        NODE_UTIL_TYPES.isExternal,
      ].filter((fn) => typeof fn === 'function') as Array<
        (value: unknown) => boolean
      >)
    : null;

const INTL_OBJ =
  typeof Intl === 'object' && Intl !== null
    ? (Intl as unknown as Record<string, { prototype?: object } | undefined>)
    : undefined;

function getIntlMethod(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  const proto = ctor?.prototype as Record<string, unknown> | undefined;
  return typeof proto?.[prop] === 'function'
    ? (proto[prop] as Function)
    : undefined;
}

function getIntlGetter(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  return ctor?.prototype ? getGetter(ctor.prototype, prop) : undefined;
}

const HEADERS_SYM_GETTERS: Function[] = [];
if (typeof Headers === 'function') {
  for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
    const getter = Object.getOwnPropertyDescriptor(Headers.prototype, sym)?.get;
    if (typeof getter === 'function') {
      HEADERS_SYM_GETTERS.push(getter);
    }
  }
}

const ALWAYS_BRAND_PROBES: BrandProbe[] = [];
const FALLBACK_BRAND_PROBES: BrandProbe[] = [];

if (typeof WeakRef === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, WeakRef.prototype.deref);
}
if (typeof FinalizationRegistry === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FinalizationRegistry.prototype.unregister, [
    SENTINEL_TARGET,
  ]);
}
if (typeof URL === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(URL.prototype, 'href'));
}
if (typeof URLSearchParams === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, URLSearchParams.prototype.has, ['']);
}
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF([][Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''[Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''.matchAll(/a/g)) as { next?: Function } | null)?.next
);
if (typeof DOMException === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(DOMException.prototype, 'name'));
}
if (typeof AbortController === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(AbortController.prototype, 'signal')
  );
}
if (typeof AbortSignal === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(AbortSignal.prototype, 'aborted'));
}
if (typeof EventTarget === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, EventTarget.prototype.removeEventListener, [
    '',
    NOOP,
  ]);
}
if (typeof Blob === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Blob.prototype, 'size'));
}
if (typeof TextEncoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextEncoder.prototype, 'encoding'));
}
if (typeof TextDecoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextDecoder.prototype, 'encoding'));
}
if (typeof Event === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Event.prototype, 'type'));
}
if (typeof ReadableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(ReadableStream.prototype, 'locked'));
}
if (typeof WritableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(WritableStream.prototype, 'locked'));
}
if (typeof TransformStream === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(TransformStream.prototype, 'readable')
  );
}
if (typeof Headers === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, Headers.prototype.has, ['x']);
  for (const getter of HEADERS_SYM_GETTERS) {
    pushProbe(ALWAYS_BRAND_PROBES, getter);
  }
}
if (typeof FormData === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FormData.prototype.has, ['x']);
}
if (typeof Response === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Response.prototype, 'status'));
}
if (typeof Request === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Request.prototype, 'url'));
}
for (const intlName of [
  'DateTimeFormat',
  'NumberFormat',
  'Collator',
  'PluralRules',
  'RelativeTimeFormat',
  'ListFormat',
  'Segmenter',
  'DisplayNames',
]) {
  pushProbe(ALWAYS_BRAND_PROBES, getIntlMethod(intlName, 'resolvedOptions'));
}
pushProbe(ALWAYS_BRAND_PROBES, getIntlGetter('Locale', 'baseName'));

if (!NODE_UTIL_CHECKS || NODE_UTIL_CHECKS.length === 0) {
  pushProbe(
    FALLBACK_BRAND_PROBES,
    getGetter(ArrayBuffer.prototype, 'byteLength')
  );
  if (typeof SharedArrayBuffer === 'function') {
    pushProbe(
      FALLBACK_BRAND_PROBES,
      getGetter(SharedArrayBuffer.prototype, 'byteLength')
    );
  }
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(DataView.prototype, 'byteLength'));
  pushProbe(FALLBACK_BRAND_PROBES, Date.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(RegExp.prototype, 'source'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Map.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Set.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, WeakMap.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, WeakSet.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, String.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Number.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Boolean.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, BigInt.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Symbol.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Promise.prototype.then, [NOOP, NOOP]);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Error.prototype, 'stack'));
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Map().entries()) as { next?: Function } | null)?.next
  );
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Set().values()) as { next?: Function } | null)?.next
  );
  const genProto = GET_PROTOTYPE_OF(
    (function* () {
      yield undefined;
    })()
  ) as { return?: Function } | null;
  pushProbe(FALLBACK_BRAND_PROBES, genProto?.return, [undefined]);
}

function runBrandProbes(probes: readonly BrandProbe[], value: object): boolean {
  if (probes.length === 0) return false;
  const errCtor = Error as unknown as { stackTraceLimit?: number };
  const limitDesc = GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  const canAdjustLimit = Boolean(
    limitDesc && HAS_OWN.call(limitDesc, 'value') && limitDesc.writable
  );
  const prevLimit = canAdjustLimit ? errCtor.stackTraceLimit : undefined;
  if (canAdjustLimit) {
    errCtor.stackTraceLimit = 0;
  }
  try {
    for (let i = 0; i < probes.length; i += 1) {
      const probe = probes[i];
      try {
        REFLECT_APPLY(probe.fn, value, probe.args);
        return true;
      } catch {
        // Expected when value lacks the probed internal slot.
      }
    }
    return false;
  } finally {
    if (canAdjustLimit) {
      errCtor.stackTraceLimit = prevLimit;
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (NODE_UTIL_CHECKS && NODE_UTIL_CHECKS.length > 0) {
    for (let i = 0; i < NODE_UTIL_CHECKS.length; i += 1) {
      if (NODE_UTIL_CHECKS[i](value)) return true;
    }
  } else if (runBrandProbes(FALLBACK_BRAND_PROBES, value)) {
    return true;
  }
  return runBrandProbes(ALWAYS_BRAND_PROBES, value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (
      ARRAY_IS_ARRAY(value) ||
      ARRAY_BUFFER_IS_VIEW(value) ||
      value === REGEXP_PROTO
    ) {
      return false;
    }
    if (value instanceof Error) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (GET_OWN_PROPERTY_SYMBOLS(value).length > 0) return false;
    const proto = GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readOpsLength(rawOps: unknown[], label: string): unknown {
  try {
    return rawOps.length;
  } catch {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
}

function hasOwnOpsIndex(
  rawOps: unknown[],
  index: number,
  label: string
): boolean {
  try {
    return HAS_OWN.call(rawOps, index);
  } catch {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
}

function snapshotMemoryLog(rawLog: unknown, label: string): MemoryLogV1 {
  if (!isPlainRecord(rawLog)) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  let version: unknown;
  let rawOps: unknown;
  try {
    version = ownField(rawLog, 'version');
    rawOps = ownField(rawLog, 'ops');
  } catch {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  if (version !== 1) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  let isArr = false;
  let opsProto: unknown = null;
  try {
    isArr = ARRAY_IS_ARRAY(rawOps);
    if (isArr) {
      opsProto = GET_PROTOTYPE_OF(rawOps as object);
    }
  } catch {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  if (!isArr || opsProto !== Array.prototype) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  const arrOps = rawOps as unknown[];
  const len = readOpsLength(arrOps, label);
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error(`${label} must be a valid MemoryLogV1.`);
  }
  if (len > 0) {
    if (
      !hasOwnOpsIndex(arrOps, 0, label) ||
      !hasOwnOpsIndex(arrOps, len - 1, label)
    ) {
      throw new Error('Cortex log ops must not be sparse.');
    }
    if (len > 2) {
      let ownNamesLen = 0;
      try {
        ownNamesLen = GET_OWN_PROPERTY_NAMES(arrOps).length;
      } catch {
        throw new Error(`${label} must be a valid MemoryLogV1.`);
      }
      if (ownNamesLen - 1 < len) {
        throw new Error('Cortex log ops must not be sparse.');
      }
    }
  }
  const ops: MemoryOpV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!Object.is(readOpsLength(arrOps, label), len)) {
      throw new Error(`${label} ops array mutated during traversal.`);
    }
    if (!hasOwnOpsIndex(arrOps, i, label)) {
      throw new Error('Cortex log ops must not be sparse.');
    }
    let op: MemoryOpV1;
    try {
      op = (arrOps as MemoryOpV1[])[i];
    } catch {
      throw new Error(`${label} must be a valid MemoryLogV1.`);
    }
    if (!Object.is(readOpsLength(arrOps, label), len)) {
      throw new Error(`${label} ops array mutated during traversal.`);
    }
    ops.push(op);
  }
  if (!Object.is(readOpsLength(arrOps, label), len)) {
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

export function createCortex(
  opts: {
    actor?: string;
    now?: () => number;
    log?: MemoryLogV1;
  } = {}
): CortexV1 {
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
    throw new Error(
      'Memory link confidence must be a finite number between 0 and 1.'
    );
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
