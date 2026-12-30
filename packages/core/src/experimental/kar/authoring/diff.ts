import { prepareGraph, semanticRootOf } from '../graph.js';
import type { EvidenceBinding, Graph, Relation } from '../types.js';
import { compareText } from './model.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type CegDiff =
  | {
      ok: true;
      semanticRoot: { before: string; after: string; changed: boolean };
      knowledgeRoot: { before: string; after: string; changed: boolean };
      nodes: { added: string[]; removed: string[] };
      relations: { added: Relation[]; removed: Relation[] };
      bindings: { added: EvidenceBinding[]; removed: EvidenceBinding[] };
      authority: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: number | null;
        after: number | null;
      }>;
      validity: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: { validFrom: string | null; validUntil: string | null };
        after: { validFrom: string | null; validUntil: string | null };
      }>;
      requirements: Array<{
        beforeId: string;
        afterId: string;
        nodeId: string;
        evidenceId: string;
        before: string[];
        after: string[];
      }>;
    }
  | {
      ok: false;
      diagnostics: CegDiagnostic[];
    };

const MAX_GRAPH_DEPTH = 32;
const MAX_GRAPH_NODES = 500_000;

type NodeUtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isAsyncFunction?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (name: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      return proc.getBuiltinModule('node:util')?.types;
    }
  } catch {
    // non-Node or restricted runtime
  }
  return undefined;
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  SYMBOL_TO_STRING_TAG
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const MAP_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Set().values())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITERATOR_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g))?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    const gen = (function* () {})();
    return OBJ_GET_PROTOTYPE_OF(gen)?.return as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function getProtoGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return undefined;
    return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
  } catch {
    return undefined;
  }
}

function getProtoMethod(
  ctorName: string,
  prop: string
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    const fn = proto?.[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProbe(
  ctorName: string,
  prop: string,
  isGetter = false
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const proto = intlObj?.[ctorName]?.prototype;
    if (!proto) return undefined;
    if (isGetter) {
      return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
    }
    const fn = proto[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function collectHostBrandSymbols(): ReadonlyArray<symbol> {
  const syms = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('http://localhost') : null,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      // global unavailable in this runtime
    }
  }
  return [...syms];
}

function collectProtoSymbolGetters(ctorName: string): ReadonlyArray<Function> {
  const getters: Function[] = [];
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return getters;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return getters;
    for (const sym of Object.getOwnPropertySymbols(proto)) {
      const getter = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, sym)?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (throwsOnPlain) getters.push(getter);
    }
  } catch {
    // ignore unavailable constructor
  }
  return getters;
}

const HOST_BRAND_SYMBOLS = collectHostBrandSymbols();

const CORE_SLOT_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  ...(BIGINT_VALUE_OF
    ? ([[BIGINT_VALUE_OF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_SOURCE
    ? ([[REGEXP_SOURCE, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH
    ? ([[ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH
    ? ([[SHARED_ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(DATA_VIEW_BUFFER
    ? ([[DATA_VIEW_BUFFER, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(MAP_ITERATOR_NEXT
    ? ([[MAP_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SET_ITERATOR_NEXT
    ? ([[SET_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(GENERATOR_RETURN
    ? ([[GENERATOR_RETURN, []]] as Array<[Function, unknown[]]>)
    : []),
];

const EXTRA_HOST_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
  ...(ARRAY_ITERATOR_NEXT
    ? ([[ARRAY_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(STRING_ITERATOR_NEXT
    ? ([[STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_STRING_ITERATOR_NEXT
    ? ([[REGEXP_STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...([
    [getProtoGetter('DOMException', 'name'), []],
    [getProtoGetter('AbortController', 'signal'), []],
    [getProtoGetter('AbortSignal', 'aborted'), []],
    [getProtoGetter('URL', 'href'), []],
    [getProtoGetter('URLSearchParams', 'size'), []],
    [getProtoMethod('URLSearchParams', 'entries'), []],
    [
      getProtoMethod('EventTarget', 'removeEventListener'),
      ['__knolo_probe__', NOOP],
    ],
    [getProtoGetter('Event', 'type'), []],
    [getProtoMethod('Headers', 'has'), ['x']],
    ...collectProtoSymbolGetters('Headers').map(
      (getter) => [getter, []] as [Function, unknown[]]
    ),
    [getProtoMethod('FormData', 'has'), ['x']],
    [getProtoGetter('Response', 'status'), []],
    [getProtoGetter('Request', 'url'), []],
    [getProtoGetter('Blob', 'size'), []],
    [getProtoGetter('TextEncoder', 'encoding'), []],
    [getProtoGetter('TextDecoder', 'encoding'), []],
    [getProtoGetter('ReadableStream', 'locked'), []],
    [getProtoGetter('WritableStream', 'locked'), []],
    [getProtoGetter('TransformStream', 'readable'), []],
    [getIntlProbe('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('NumberFormat', 'resolvedOptions'), []],
    [getIntlProbe('Collator', 'resolvedOptions'), []],
    [getIntlProbe('PluralRules', 'resolvedOptions'), []],
    [getIntlProbe('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('ListFormat', 'resolvedOptions'), []],
    [getIntlProbe('Segmenter', 'resolvedOptions'), []],
    [getIntlProbe('DisplayNames', 'resolvedOptions'), []],
    [getIntlProbe('Locale', 'baseName', true), []],
  ].filter(([fn]) => typeof fn === 'function') as Array<[Function, unknown[]]>),
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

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

function safeIsArrayBufferView(value: unknown): boolean {
  try {
    return ARRAY_BUFFER_IS_VIEW(value);
  } catch {
    return false;
  }
}

function hasNodeUtilBrand(value: object): boolean {
  const types = NODE_UTIL_TYPES;
  if (!types) return false;
  try {
    if (types.isPromise?.(value)) {
      try {
        REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      } catch {
        // ignore hostile species constructor
      }
      return true;
    }
    return Boolean(
      types.isNativeError?.(value) ||
      types.isDate?.(value) ||
      types.isMap?.(value) ||
      types.isSet?.(value) ||
      types.isWeakMap?.(value) ||
      types.isWeakSet?.(value) ||
      types.isRegExp?.(value) ||
      types.isAnyArrayBuffer?.(value) ||
      types.isArrayBufferView?.(value) ||
      types.isBoxedPrimitive?.(value) ||
      types.isArgumentsObject?.(value) ||
      types.isMapIterator?.(value) ||
      types.isSetIterator?.(value) ||
      types.isGeneratorObject?.(value) ||
      types.isAsyncFunction?.(value) ||
      types.isExternal?.(value) ||
      types.isModuleNamespaceObject?.(value) ||
      types.isKeyObject?.(value) ||
      types.isCryptoKey?.(value)
    );
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  for (const sym of HOST_BRAND_SYMBOLS) {
    if (hasOwn(value, sym)) return true;
  }
  if (hasNodeUtilBrand(value)) return true;
  const errCtor = Error as unknown as { stackTraceLimit?: number };
  let savedLimit: number | undefined;
  let canSuppressStack = false;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
    if (
      desc &&
      !hasOwn(desc, 'get') &&
      !hasOwn(desc, 'set') &&
      desc.writable === true
    ) {
      savedLimit = errCtor.stackTraceLimit;
      errCtor.stackTraceLimit = 0;
      canSuppressStack = true;
    }
  } catch {
    canSuppressStack = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      if (TYPED_ARRAY_TO_STRING_TAG) {
        try {
          if (
            REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
          ) {
            return true;
          }
        } catch {
          // not a TypedArray
        }
      }
      for (const [fn, args] of CORE_SLOT_PROBES) {
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (const [fn, args] of EXTRA_HOST_PROBES) {
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this host built-in slot
      }
    }
    return false;
  } finally {
    if (canSuppressStack) {
      try {
        errCtor.stackTraceLimit = savedLimit;
      } catch {
        // ignore restore errors
      }
    }
  }
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (safeIsArray(value) || safeIsArrayBufferView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, SYMBOL_TO_STRING_TAG)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (SLOT_CLEARED_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false
    ) {
      SLOT_CLEARED_OBJECTS.add(value);
    }
    return true;
  } catch {
    return false;
  }
}

function isSafeArrayLength(length: unknown, max: number): length is number {
  return (
    typeof length === 'number' &&
    Number.isSafeInteger(length) &&
    length >= 0 &&
    !Object.is(length, -0) &&
    length <= max
  );
}

function defineOwn<T>(target: Record<string, T>, key: string, value: T): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isPlainObjectCore(value);
}

function safeOwnPresentField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return { ok: true, present: false, value: undefined };
    if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
      const getter = desc.get;
      if (typeof getter !== 'function') {
        return { ok: true, present: true, value: undefined };
      }
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(getter, record, []),
      };
    }
    return { ok: true, present: true, value: desc.value };
  } catch {
    return { ok: false };
  }
}

function snapshotPlainGraph(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: { count: number }
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_GRAPH_DEPTH) return { ok: false };
  budget.count += 1;
  if (budget.count > MAX_GRAPH_NODES) return { ok: false };
  if (safeIsArray(value)) {
    active.add(value);
    let len: unknown;
    try {
      len = value.length;
    } catch {
      active.delete(value);
      return { ok: false };
    }
    if (!isSafeArrayLength(len, MAX_GRAPH_NODES - budget.count)) {
      active.delete(value);
      return { ok: false };
    }
    const copy: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        let raw: unknown;
        try {
          if (!Object.is(value.length, len)) return { ok: false };
          if (!hasOwn(value, i)) return { ok: false };
          raw = value[i];
          if (!Object.is(value.length, len)) return { ok: false };
        } catch {
          return { ok: false };
        }
        const child = snapshotPlainGraph(raw, active, depth + 1, budget);
        if (!child.ok) return child;
        copy.push(child.value);
      }
      try {
        if (!Object.is(value.length, len)) return { ok: false };
      } catch {
        return { ok: false };
      }
    } finally {
      active.delete(value);
    }
    return { ok: true, value: copy };
  }
  if (!isPlainObject(value)) return { ok: false };
  active.add(value);
  const copy = Object.create(null) as Record<string, unknown>;
  try {
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return { ok: false };
    }
    if (keys.length > MAX_GRAPH_NODES - budget.count) {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlainGraph(raw, active, depth + 1, budget);
      if (!child.ok) return child;
      defineOwn(copy, key, child.value);
    }
  } finally {
    active.delete(value);
  }
  return { ok: true, value: copy };
}

function sameStringArray(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function sameRelation(left: Relation, right: Relation): boolean {
  return (
    left.id === right.id &&
    left.from === right.from &&
    left.relation === right.relation &&
    left.to === right.to
  );
}

function sameBinding(left: EvidenceBinding, right: EvidenceBinding): boolean {
  return (
    left.id === right.id &&
    left.nodeId === right.nodeId &&
    left.evidenceId === right.evidenceId &&
    sameStringArray(left.requirements, right.requirements) &&
    (left.authority ?? null) === (right.authority ?? null) &&
    Boolean(left.unauthorized) === Boolean(right.unauthorized) &&
    (left.validFrom ?? null) === (right.validFrom ?? null) &&
    (left.validUntil ?? null) === (right.validUntil ?? null) &&
    (left.provenance ?? null) === (right.provenance ?? null)
  );
}

export function diffCegGraphs(
  beforeInput: unknown,
  afterInput: unknown
): CegDiff {
  const before = graphOf(beforeInput);
  const after = graphOf(afterInput);
  if (!before || !after) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Both sides must be committed evidence graphs or sidecars.'
        ),
      ],
    };
  }
  const beforeNodes = new Set(before.nodes.map((node) => node.id));
  const afterNodes = new Set(after.nodes.map((node) => node.id));
  const beforeRelations = new Map(
    before.relations.map((relation) => [relation.id, relation])
  );
  const afterRelations = new Map(
    after.relations.map((relation) => [relation.id, relation])
  );
  const beforeBindings = new Map(
    before.bindings.map((binding) => [binding.id, binding])
  );
  const afterBindings = new Map(
    after.bindings.map((binding) => [binding.id, binding])
  );
  const removedBindings = [...beforeBindings.values()].filter((binding) => {
    const other = afterBindings.get(binding.id);
    return !other || !sameBinding(binding, other);
  });
  const addedBindings = [...afterBindings.values()].filter((binding) => {
    const other = beforeBindings.get(binding.id);
    return !other || !sameBinding(other, binding);
  });
  const paired = pairBindings(removedBindings, addedBindings);
  const beforeSemanticRoot = semanticRootOf(before);
  const afterSemanticRoot = semanticRootOf(after);
  return {
    ok: true,
    semanticRoot: {
      before: beforeSemanticRoot,
      after: afterSemanticRoot,
      changed: beforeSemanticRoot !== afterSemanticRoot,
    },
    knowledgeRoot: {
      before: before.knowledgeRoot,
      after: after.knowledgeRoot,
      changed: before.knowledgeRoot !== after.knowledgeRoot,
    },
    nodes: {
      added: [...afterNodes]
        .filter((id) => !beforeNodes.has(id))
        .sort(compareText),
      removed: [...beforeNodes]
        .filter((id) => !afterNodes.has(id))
        .sort(compareText),
    },
    relations: {
      added: [...afterRelations.values()]
        .filter((relation) => {
          const other = beforeRelations.get(relation.id);
          return !other || !sameRelation(other, relation);
        })
        .sort((left, right) => compareText(left.id, right.id)),
      removed: [...beforeRelations.values()]
        .filter((relation) => {
          const other = afterRelations.get(relation.id);
          return !other || !sameRelation(relation, other);
        })
        .sort((left, right) => compareText(left.id, right.id)),
    },
    bindings: {
      added: addedBindings.sort((left, right) =>
        compareText(left.id, right.id)
      ),
      removed: removedBindings.sort((left, right) =>
        compareText(left.id, right.id)
      ),
    },
    authority: paired.authority,
    validity: paired.validity,
    requirements: paired.requirements,
  };
}

function pairBindings(
  removed: EvidenceBinding[],
  added: EvidenceBinding[]
): Pick<
  Extract<CegDiff, { ok: true }>,
  'authority' | 'validity' | 'requirements'
> {
  const addedBySlot = bindingsBySlot(added);
  // A slot pairs only one-to-one. Two removed bindings and one added binding on
  // the same node and evidence are a merge, not a change of either binding.
  const removedBySlot = bindingsBySlot(removed);
  const authority: Extract<CegDiff, { ok: true }>['authority'] = [];
  const validity: Extract<CegDiff, { ok: true }>['validity'] = [];
  const requirements: Extract<CegDiff, { ok: true }>['requirements'] = [];
  for (const before of removed) {
    const key = slotKey(before);
    const candidates = addedBySlot.get(key) ?? [];
    if (candidates.length !== 1 || removedBySlot.get(key)?.length !== 1)
      continue;
    const after = candidates[0];
    if (!after) continue;
    if ((before.authority ?? null) !== (after.authority ?? null)) {
      authority.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: before.authority ?? null,
        after: after.authority ?? null,
      });
    }
    if (
      (before.validFrom ?? null) !== (after.validFrom ?? null) ||
      (before.validUntil ?? null) !== (after.validUntil ?? null)
    ) {
      validity.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: {
          validFrom: before.validFrom ?? null,
          validUntil: before.validUntil ?? null,
        },
        after: {
          validFrom: after.validFrom ?? null,
          validUntil: after.validUntil ?? null,
        },
      });
    }
    if (!sameStringArray(before.requirements, after.requirements)) {
      requirements.push({
        beforeId: before.id,
        afterId: after.id,
        nodeId: before.nodeId,
        evidenceId: before.evidenceId,
        before: [...before.requirements],
        after: [...after.requirements],
      });
    }
  }
  return { authority, validity, requirements };
}

function slotKey(binding: EvidenceBinding): string {
  return JSON.stringify([binding.nodeId, binding.evidenceId]);
}

function bindingsBySlot(
  bindings: EvidenceBinding[]
): Map<string, EvidenceBinding[]> {
  const bySlot = new Map<string, EvidenceBinding[]>();
  for (const binding of bindings) {
    const key = slotKey(binding);
    const list = bySlot.get(key) ?? [];
    list.push(binding);
    bySlot.set(key, list);
  }
  return bySlot;
}

function graphOf(value: unknown): Graph | null {
  if (!isPlainObject(value)) return null;
  const graphField = safeOwnPresentField(value, 'graph');
  if (!graphField.ok) return null;
  let candidate: unknown = value;
  let hasSidecarRoot = false;
  let sidecarRoot: unknown = undefined;
  if (graphField.present) {
    if (!isPlainObject(graphField.value)) return null;
    candidate = graphField.value;
    const rootField = safeOwnPresentField(value, 'knowledgeRoot');
    if (!rootField.ok) return null;
    hasSidecarRoot = rootField.present;
    sidecarRoot = rootField.value;
  }
  const snapped = snapshotPlainGraph(candidate, new Set(), 0, { count: 0 });
  if (!snapped.ok) return null;
  const prepared = prepareGraph(snapped.value);
  if (!prepared) return null;
  if (hasSidecarRoot) {
    if (
      typeof sidecarRoot !== 'string' ||
      sidecarRoot !== prepared.knowledgeRoot
    ) {
      return null;
    }
  }
  return prepared;
}
