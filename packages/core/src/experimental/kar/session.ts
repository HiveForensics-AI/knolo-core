import { evaluateBound } from './evaluate.js';
import {
  buildKarIndexes,
  prepareGraph,
  prepareImage,
  semanticRootOf,
  unresolvedEvidence,
  type PreparedImage,
} from './graph.js';
import { validatePlan } from './plan.js';
import {
  KAR_API,
  KAR_VERSION,
  KarError,
  karStatusCode,
  type Graph,
  type Image,
  type KarEvaluation,
  type KarImageIdentity,
  type KarIndexes,
  type KarResult,
  type KarSelectedEvidence,
  type Plan,
} from './types.js';
import { validateKarSidecar } from './validate.js';
import {
  projectKnowledgeImage,
  openKarImage,
  type KarImageInput,
} from './v5.js';

export type KarSession = {
  readonly experimental: true;
  readonly kind: 'v5' | 'projection';
  readonly image: KarImageIdentity;
  readonly graph: Graph;
  readonly projection: Image;
  readonly texts: ReadonlyMap<string, string>;
  readonly evidenceById: KarIndexes['evidenceById'];
  readonly nodeById: KarIndexes['nodeById'];
  readonly relationsByFrom: KarIndexes['relationsByFrom'];
  readonly bindingsByNode: KarIndexes['bindingsByNode'];
  readonly indexes: KarIndexes;
  readonly objects: ReadonlyMap<
    string,
    {
      id: string;
      text: string;
      source?: string;
      metadata?: Record<string, unknown>;
    }
  >;
  readonly roots: {
    stateRoot: string | null;
    knowledgeRoot: string;
    semanticRoot: string;
    objectRoot: string | null;
    commitDigest: string | null;
  };
};

type SessionObjectEntry = {
  id: string;
  text: string;
  source?: string;
  metadata?: Record<string, unknown>;
};

type SnappedEvalSession = {
  image: KarImageIdentity;
  texts: ReadonlyMap<string, string>;
  objects: ReadonlyMap<string, SessionObjectEntry>;
};

type SnappedKarSession = SnappedEvalSession & {
  projection: Image;
  graph: Graph;
  indexes: KarIndexes;
  semanticRoot: string;
};

/**
 * Compile a session from a mounted V5 image and a CEG sidecar.
 * Indexes are built once. verifyKar does not accept this object.
 */
export function createKarSession(input: {
  image: KarImageInput;
  graph: unknown;
}): KarSession {
  if (!isPlainPlanObject(input)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The KAR session input must be a plain object.'
    );
  }
  const imageField = readOwnField(input, 'image');
  const graphField = readOwnField(input, 'graph');
  if (
    !imageField.ok ||
    !imageField.present ||
    !graphField.ok ||
    !graphField.present
  ) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The KAR image or committed evidence graph is not valid.'
    );
  }
  const mounted = openKarImage(imageField.value as KarImageInput);
  const sidecar = validateKarSidecar(graphField.value);
  if (!sidecar.ok)
    throw new KarError(
      sidecar.errors[0].code,
      sidecar.errors[0].message,
      sidecar.errors
    );
  const projected = projectKnowledgeImage(mounted);
  const binding = bindingError(sidecar.value, projected);
  if (binding) throw new KarError(binding.code, binding.message, [binding]);
  if (unresolvedEvidence(sidecar.value.graph, projected.texts)) {
    const issue = {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'graph.bindings',
      message:
        'The committed evidence graph names evidence that is not in this image.',
    };
    throw new KarError(issue.code, issue.message, [issue]);
  }
  return finishSession('v5', projected, sidecar.value.graph, {
    stateRoot: projected.stateRoot,
    objectRoot: projected.objectRoot,
    commitDigest: projected.commitDigest,
    objects: projected.objects,
  });
}

/**
 * Session over a research projection image and a CEG.
 * Used by conformance and by the scaling benchmark. V5 developers use createKarSession.
 */
export function createKarProjectionSession(input: {
  image: unknown;
  graph: unknown;
}): KarSession {
  if (!isPlainPlanObject(input)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection session input must be a plain object.'
    );
  }
  const imageField = readOwnField(input, 'image');
  const graphField = readOwnField(input, 'graph');
  if (
    !imageField.ok ||
    !imageField.present ||
    !graphField.ok ||
    !graphField.present
  ) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection image or committed evidence graph is not valid.'
    );
  }
  const prepared = prepareImage(imageField.value);
  const graph = prepareGraph(graphField.value);
  if (!prepared || !graph) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'The projection image or committed evidence graph is not valid.'
    );
  }
  if (
    graph.knowledgeRoot !== prepared.knowledgeRoot ||
    unresolvedEvidence(graph, prepared.texts)
  ) {
    throw new KarError(
      'KAR_GRAPH_NOT_BOUND',
      'The committed evidence graph is not bound to this projection.'
    );
  }
  return finishSession('projection', prepared, graph, {
    stateRoot: null,
    objectRoot: null,
    commitDigest: null,
    objects: new Map(
      [...prepared.texts].map(([id, text]) => [id, { id, text }])
    ),
  });
}

function bindingError(
  sidecar: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  },
  projected: {
    stateRoot: string;
    objectRoot: string;
    commitDigest: string;
    knowledgeRoot: string;
  }
): { code: string; path: string; message: string } | null {
  if (sidecar.stateRoot !== projected.stateRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'stateRoot',
      message: 'Sidecar stateRoot does not match the mounted V5 image.',
    };
  }
  if (sidecar.objectRoot !== projected.objectRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'objectRoot',
      message: 'Sidecar objectRoot does not match the mounted V5 image.',
    };
  }
  if (sidecar.commitDigest !== projected.commitDigest) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'commitDigest',
      message: 'Sidecar commitDigest does not match the mounted V5 image.',
    };
  }
  if (sidecar.knowledgeRoot !== projected.knowledgeRoot) {
    return {
      code: 'KAR_GRAPH_NOT_BOUND',
      path: 'knowledgeRoot',
      message:
        'Sidecar knowledgeRoot does not match the frozen KAR projection of this image.',
    };
  }
  return null;
}

function finishSession(
  kind: 'v5' | 'projection',
  prepared: PreparedImage,
  graph: Graph,
  identity: {
    stateRoot: string | null;
    objectRoot: string | null;
    commitDigest: string | null;
    objects: Map<string, SessionObjectEntry>;
  }
): KarSession {
  const indexes = buildKarIndexes(graph, prepared.texts);
  const image: KarImageIdentity = {
    stateRoot: identity.stateRoot,
    knowledgeRoot: prepared.knowledgeRoot,
    objectRoot: identity.objectRoot,
    commitDigest: identity.commitDigest,
  };
  return {
    experimental: true,
    kind,
    image,
    graph,
    projection: prepared.image,
    texts: prepared.texts,
    evidenceById: indexes.evidenceById,
    nodeById: indexes.nodeById,
    relationsByFrom: indexes.relationsByFrom,
    bindingsByNode: indexes.bindingsByNode,
    indexes,
    objects: identity.objects,
    roots: {
      stateRoot: image.stateRoot,
      knowledgeRoot: image.knowledgeRoot,
      semanticRoot: semanticRootOf(graph),
      objectRoot: image.objectRoot,
      commitDigest: image.commitDigest,
    },
  };
}

const MAX_PLAN_DEPTH = 32;
const MAX_PLAN_NODES = 25_000;
const MAX_EVAL_ITEMS = 65_536;
const UNSERIALIZABLE_PLAN = new Error('Invalid KAR plan input.');

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

type NodeUtilTypes = {
  isNativeError?(value: unknown): boolean;
  isDate?(value: unknown): boolean;
  isRegExp?(value: unknown): boolean;
  isMap?(value: unknown): boolean;
  isSet?(value: unknown): boolean;
  isPromise?(value: unknown): boolean;
  isWeakMap?(value: unknown): boolean;
  isWeakSet?(value: unknown): boolean;
  isBoxedPrimitive?(value: unknown): boolean;
  isAnyArrayBuffer?(value: unknown): boolean;
  isArrayBufferView?(value: unknown): boolean;
  isArgumentsObject?(value: unknown): boolean;
  isGeneratorObject?(value: unknown): boolean;
  isMapIterator?(value: unknown): boolean;
  isSetIterator?(value: unknown): boolean;
  isModuleNamespaceObject?(value: unknown): boolean;
  isExternal?(value: unknown): boolean;
  isKeyObject?(value: unknown): boolean;
  isCryptoKey?(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* non-Node runtime */
  }
  return undefined;
})();

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const MAP_GET = Map.prototype.get;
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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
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
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const EVENT_TARGET_REMOVE =
  typeof EventTarget === 'function'
    ? EventTarget.prototype.removeEventListener
    : undefined;
const EVENT_TARGET_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    return typeof EventTarget === 'function'
      ? Object.getOwnPropertySymbols(new EventTarget())
      : [];
  } catch {
    return [];
  }
})();
const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next;
const REGEXP_STR_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next;
const MAP_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next;
const GEN_RETURN = OBJ_GET_PROTOTYPE_OF((function* () {})()).return;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

function intlMethod(
  ctorName: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function intlGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [REGEXP_SOURCE, []],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [DATA_VIEW_BUFFER, []],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STR_ITER_NEXT, []],
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('ReadableStream', 'locked'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [intlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [intlMethod('NumberFormat', 'resolvedOptions'), []],
  [intlMethod('Collator', 'resolvedOptions'), []],
  [intlMethod('PluralRules', 'resolvedOptions'), []],
  [intlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlMethod('ListFormat', 'resolvedOptions'), []],
  [intlMethod('Segmenter', 'resolvedOptions'), []],
  [intlMethod('DisplayNames', 'resolvedOptions'), []],
  [intlGetter('Locale', 'baseName'), []],
  [EVENT_TARGET_REMOVE, ['__knolo_probe__', NOOP]],
];

const GLOBAL_SLOT_CLEARED = new WeakSet<object>();

function runWithZeroStackTrace<T>(fn: () => T): T {
  let saved: unknown;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      REFLECT_APPLY(HAS_OWN, desc, ['value']) &&
      REFLECT_APPLY(HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* non-writable/frozen Error.stackTraceLimit */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = saved;
      } catch {
        /* ignore */
      }
    }
  }
}

function defineOwn(target: object, key: PropertyKey, value: unknown): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function isNativeMap(value: unknown): value is Map<unknown, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (NODE_UTIL_TYPES?.isMap) {
    try {
      return NODE_UTIL_TYPES.isMap(value);
    } catch {
      return false;
    }
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    return false;
  }
}

function hasFallbackSlotBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not TypedArray */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  for (const [probe, args] of FALLBACK_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this slot */
    }
  }
  return false;
}

function hasIntrinsicSlotBrand(
  value: object,
  slotSafe?: WeakSet<object>
): boolean {
  let canCache = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
      canCache = NODE_UTIL_TYPES.isProxy?.(value) === false;
    } catch {
      return true;
    }
  }

  if (
    canCache &&
    (GLOBAL_SLOT_CLEARED.has(value) || (slotSafe && slotSafe.has(value)))
  ) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackSlotBrand(value)) {
      return true;
    }
    for (const [probe, args] of EXTRA_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this slot */
      }
    }
    return false;
  });

  if (exotic) return true;
  if (canCache) {
    GLOBAL_SLOT_CLEARED.add(value);
    if (slotSafe) slotSafe.add(value);
  }
  return false;
}

function isPlainPlanObject(
  value: unknown,
  slotSafe?: WeakSet<object>
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    for (const sym of EVENT_TARGET_BRAND_SYMBOLS) {
      if (REFLECT_APPLY(HAS_OWN, value, [sym])) return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasIntrinsicSlotBrand(value, slotSafe);
  } catch {
    return false;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function requireOwnField(
  record: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  const field = readOwnField(record, key);
  if (!field.ok || !field.present) {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  return field.value;
}

function snapshotDenseArray(
  value: unknown,
  maxLen: number,
  errorMessage: string
): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  const arr = value as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > maxLen
  ) {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  const copy: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let item: unknown;
    try {
      present = REFLECT_APPLY(HAS_OWN, arr, [i]);
      item = present ? arr[i] : undefined;
    } catch {
      throw new KarError('KAR_GRAPH_INVALID', errorMessage);
    }
    if (!present) {
      throw new KarError('KAR_GRAPH_INVALID', errorMessage);
    }
    defineOwn(copy, copy.length, item);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  if (!Object.is(endLen, len)) {
    throw new KarError('KAR_GRAPH_INVALID', errorMessage);
  }
  return copy;
}

function snapshotImageIdentity(rawImage: unknown): KarImageIdentity {
  if (!isPlainPlanObject(rawImage)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session image identity is malformed.'
    );
  }
  const knowledgeRoot = requireOwnField(
    rawImage,
    'knowledgeRoot',
    'KAR session image identity is missing knowledgeRoot.'
  );
  if (typeof knowledgeRoot !== 'string' || knowledgeRoot.length === 0) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session image knowledgeRoot must be a non-empty string.'
    );
  }
  const stateRootField = readOwnField(rawImage, 'stateRoot');
  const objectRootField = readOwnField(rawImage, 'objectRoot');
  const commitDigestField = readOwnField(rawImage, 'commitDigest');
  if (!stateRootField.ok || !objectRootField.ok || !commitDigestField.ok) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session image identity is malformed.'
    );
  }
  const stateRoot = stateRootField.present ? stateRootField.value : null;
  const objectRoot = objectRootField.present ? objectRootField.value : null;
  const commitDigest = commitDigestField.present
    ? commitDigestField.value
    : null;
  if (
    (stateRoot !== null && typeof stateRoot !== 'string') ||
    (objectRoot !== null && typeof objectRoot !== 'string') ||
    (commitDigest !== null && typeof commitDigest !== 'string')
  ) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session image identity fields are invalid.'
    );
  }
  return {
    stateRoot,
    knowledgeRoot,
    objectRoot,
    commitDigest,
  };
}

function snapshotEvaluationSession(session: unknown): SnappedEvalSession {
  if (!isPlainPlanObject(session)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session must be a valid session object.'
    );
  }
  const image = snapshotImageIdentity(
    requireOwnField(
      session,
      'image',
      'KAR session must be a valid session object.'
    )
  );
  const rawObjects = requireOwnField(
    session,
    'objects',
    'KAR session must be a valid session object.'
  );
  const rawTexts = requireOwnField(
    session,
    'texts',
    'KAR session must be a valid session object.'
  );
  if (!isNativeMap(rawObjects) || !isNativeMap(rawTexts)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session objects and texts must be Map instances.'
    );
  }
  return {
    image,
    objects: rawObjects as ReadonlyMap<string, SessionObjectEntry>,
    texts: rawTexts as ReadonlyMap<string, string>,
  };
}

function snapshotKarSession(session: unknown): SnappedKarSession {
  if (!isPlainPlanObject(session)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session must be a valid session object.'
    );
  }
  const image = snapshotImageIdentity(
    requireOwnField(
      session,
      'image',
      'KAR session must be a valid session object.'
    )
  );
  const projection = requireOwnField(
    session,
    'projection',
    'KAR session must be a valid session object.'
  );
  const graph = requireOwnField(
    session,
    'graph',
    'KAR session must be a valid session object.'
  );
  const indexes = requireOwnField(
    session,
    'indexes',
    'KAR session must be a valid session object.'
  );
  const rawTexts = requireOwnField(
    session,
    'texts',
    'KAR session must be a valid session object.'
  );
  const rawObjects = requireOwnField(
    session,
    'objects',
    'KAR session must be a valid session object.'
  );
  const rawRoots = requireOwnField(
    session,
    'roots',
    'KAR session must be a valid session object.'
  );
  if (
    !isPlainPlanObject(projection) ||
    !isPlainPlanObject(graph) ||
    !isPlainPlanObject(indexes) ||
    !isNativeMap(rawTexts) ||
    !isNativeMap(rawObjects) ||
    !isPlainPlanObject(rawRoots)
  ) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session must be a valid session object.'
    );
  }
  const semanticRoot = requireOwnField(
    rawRoots,
    'semanticRoot',
    'KAR session roots must include semanticRoot.'
  );
  if (typeof semanticRoot !== 'string' || semanticRoot.length === 0) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR session semanticRoot must be a non-empty string.'
    );
  }
  return {
    image,
    projection: projection as unknown as Image,
    graph: graph as unknown as Graph,
    indexes: indexes as unknown as KarIndexes,
    texts: rawTexts as ReadonlyMap<string, string>,
    objects: rawObjects as ReadonlyMap<string, SessionObjectEntry>,
    semanticRoot,
  };
}

interface PlanSnapshotBudget {
  visited: number;
  slotSafe: WeakSet<object>;
}

function snapshotPlanInput(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: PlanSnapshotBudget
): { ok: true; value: unknown } | { ok: false } {
  budget.visited += 1;
  if (budget.visited > MAX_PLAN_NODES) {
    return { ok: false };
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0)
      ? { ok: true, value }
      : { ok: false };
  }
  if (typeof value !== 'object') {
    return { ok: false };
  }
  if (active.has(value) || depth > MAX_PLAN_DEPTH) {
    return { ok: false };
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return { ok: false };
  }
  if (isArr) {
    const array = value as unknown[];
    active.add(array);
    try {
      const len = array.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > MAX_PLAN_NODES - budget.visited ||
        Object.keys(array).length < len
      ) {
        return { ok: false };
      }
      const copy: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (!Object.is(array.length, len)) return { ok: false };
        if (!REFLECT_APPLY(HAS_OWN, array, [i])) return { ok: false };
        let item: unknown;
        try {
          item = array[i];
        } catch {
          return { ok: false };
        }
        if (!Object.is(array.length, len)) return { ok: false };
        const child = snapshotPlanInput(item, active, depth + 1, budget);
        if (!child.ok) return child;
        defineOwn(copy, copy.length, child.value);
      }
      if (!Object.is(array.length, len)) return { ok: false };
      return { ok: true, value: copy };
    } catch {
      return { ok: false };
    } finally {
      active.delete(array);
    }
  }
  if (!isPlainPlanObject(value, budget.slotSafe)) {
    return { ok: false };
  }
  active.add(value);
  const copy: Record<string, unknown> = {};
  try {
    const keys = Object.keys(value);
    if (keys.length > MAX_PLAN_NODES - budget.visited) {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlanInput(raw, active, depth + 1, budget);
      if (!child.ok) return child;
      defineOwn(copy, key, child.value);
    }
    return { ok: true, value: copy };
  } catch {
    return { ok: false };
  } finally {
    active.delete(value);
  }
}

function snapshotPlanForEvaluate(rawPlan: unknown): unknown {
  const snap = snapshotPlanInput(rawPlan, new Set(), 0, {
    visited: 0,
    slotSafe: new WeakSet<object>(),
  });
  if (snap.ok) return snap.value;
  if (
    typeof rawPlan === 'function' ||
    typeof rawPlan === 'symbol' ||
    typeof rawPlan === 'bigint' ||
    typeof rawPlan === 'number'
  ) {
    return rawPlan;
  }
  return UNSERIALIZABLE_PLAN;
}

export function evaluateKar(
  session: KarSession,
  input: { proposition: string; plan: unknown }
): KarEvaluation {
  const snapped = snapshotKarSession(session);
  const validInput = isPlainPlanObject(input);
  const propositionField = validInput
    ? readOwnField(input, 'proposition')
    : { ok: false as const };
  const planField = validInput
    ? readOwnField(input, 'plan')
    : { ok: false as const };
  const rawProposition =
    propositionField.ok && propositionField.present
      ? propositionField.value
      : undefined;
  const rawPlan =
    planField.ok && planField.present ? planField.value : undefined;
  const planInput = snapshotPlanForEvaluate(rawPlan);
  const plan = validatePlan(planInput);
  const certificate = evaluateBound({
    prepared: {
      image: snapped.projection,
      knowledgeRoot: snapped.image.knowledgeRoot,
      texts: snapped.texts as Map<string, string>,
    },
    graph: snapped.graph,
    indexes: snapped.indexes,
    imageInput: snapped.projection,
    graphInput: snapped.graph,
    query: rawProposition,
    planInput,
    knowledgeRoot: snapped.image.knowledgeRoot,
    semanticRoot: snapped.semanticRoot,
  });
  return buildEvaluation(snapped, rawProposition as string, plan, certificate);
}

function buildEvaluation(
  snapped: SnappedEvalSession,
  proposition: string,
  plan: Plan | null,
  certificate: KarResult
): KarEvaluation {
  if (!isPlainPlanObject(certificate)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR certificate must be a valid object.'
    );
  }
  const status = requireOwnField(
    certificate,
    'status',
    'KAR certificate is missing status.'
  );
  if (typeof status !== 'string' || status.length === 0) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR certificate status must be a non-empty string.'
    );
  }
  const rawChoices = snapshotDenseArray(
    requireOwnField(
      certificate,
      'choices',
      'KAR certificate is missing choices.'
    ),
    MAX_EVAL_ITEMS,
    'KAR certificate choices must be a dense array.'
  );
  const rawEvidenceIds = snapshotDenseArray(
    requireOwnField(
      certificate,
      'evidenceIds',
      'KAR certificate is missing evidenceIds.'
    ),
    MAX_EVAL_ITEMS,
    'KAR certificate evidenceIds must be a dense array.'
  );
  const rawFrontiers = requireOwnField(
    certificate,
    'frontiers',
    'KAR certificate is missing frontiers.'
  );
  if (!isPlainPlanObject(rawFrontiers)) {
    throw new KarError(
      'KAR_GRAPH_INVALID',
      'KAR certificate frontiers must be an object.'
    );
  }
  const rawWitnesses = snapshotDenseArray(
    requireOwnField(
      certificate,
      'witnesses',
      'KAR certificate is missing witnesses.'
    ),
    MAX_EVAL_ITEMS,
    'KAR certificate witnesses must be a dense array.'
  );

  const choiceById = new Map<string, KarSelectedEvidence['frontiers']>();
  for (const rawChoice of rawChoices) {
    if (!isPlainPlanObject(rawChoice)) {
      throw new KarError(
        'KAR_GRAPH_INVALID',
        'KAR certificate choice entry must be an object.'
      );
    }
    const evidenceId = requireOwnField(
      rawChoice,
      'evidenceId',
      'KAR certificate choice entry is missing evidenceId.'
    );
    if (typeof evidenceId !== 'string') {
      throw new KarError(
        'KAR_GRAPH_INVALID',
        'KAR certificate choice evidenceId must be a string.'
      );
    }
    const choiceFrontiersField = readOwnField(rawChoice, 'frontiers');
    if (!choiceFrontiersField.ok) {
      throw new KarError(
        'KAR_GRAPH_INVALID',
        'KAR certificate choice frontiers could not be read.'
      );
    }
    const choiceFrontiers = choiceFrontiersField.present
      ? (snapshotDenseArray(
          choiceFrontiersField.value,
          MAX_EVAL_ITEMS,
          'KAR certificate choice frontiers must be a dense array.'
        ) as KarSelectedEvidence['frontiers'])
      : ([] as KarSelectedEvidence['frontiers']);
    choiceById.set(evidenceId, choiceFrontiers);
  }

  const selectedEvidence: KarSelectedEvidence[] = [];
  for (const id of rawEvidenceIds) {
    if (typeof id !== 'string') {
      throw new KarError(
        'KAR_GRAPH_INVALID',
        'KAR certificate evidenceIds must contain only strings.'
      );
    }
    const object = REFLECT_APPLY(MAP_GET, snapped.objects, [id]);
    const row: KarSelectedEvidence = {
      id,
      frontiers: choiceById.get(id) ?? [],
    };
    const fallbackText = REFLECT_APPLY(MAP_GET, snapped.texts, [id]) as
      string | undefined;
    let objText: unknown;
    let objSource: unknown;
    let objMetadata: unknown;
    if (object !== undefined) {
      if (!isPlainPlanObject(object)) {
        throw new KarError(
          'KAR_GRAPH_INVALID',
          'KAR session object entry must be a plain object.'
        );
      }
      const textField = readOwnField(object, 'text');
      const sourceField = readOwnField(object, 'source');
      const metadataField = readOwnField(object, 'metadata');
      if (!textField.ok || !sourceField.ok || !metadataField.ok) {
        throw new KarError(
          'KAR_GRAPH_INVALID',
          'KAR session object entry could not be read.'
        );
      }
      objText = textField.present ? textField.value : undefined;
      objSource = sourceField.present ? sourceField.value : undefined;
      objMetadata = metadataField.present ? metadataField.value : undefined;
    }
    const text = objText !== undefined ? objText : fallbackText;
    if (text !== undefined) defineOwn(row, 'text', text);
    if (objSource !== undefined) defineOwn(row, 'source', objSource);
    if (objMetadata !== undefined) defineOwn(row, 'metadata', objMetadata);
    defineOwn(selectedEvidence, selectedEvidence.length, row);
  }

  return {
    experimental: true,
    api: KAR_API,
    version: KAR_VERSION,
    status: status as KarResult['status'],
    code: karStatusCode(status as KarResult['status']),
    proposition,
    plan,
    image: snapped.image,
    frontiers: rawFrontiers as unknown as KarResult['frontiers'],
    selectedEvidence,
    witnesses: rawWitnesses as unknown as KarResult['witnesses'],
    certificate,
  };
}

export function toEvaluation(
  session: KarSession,
  proposition: string,
  plan: Plan | null,
  certificate: KarResult
): KarEvaluation {
  const snapped = snapshotEvaluationSession(session);
  return buildEvaluation(snapped, proposition, plan, certificate);
}
