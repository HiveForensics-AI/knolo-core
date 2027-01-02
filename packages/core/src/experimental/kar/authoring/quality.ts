import { prepareGraph, semanticRootOf } from '../graph.js';
import { validatePlan } from '../plan.js';
import { FRONTIERS, type Frontier, type Graph } from '../types.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { compareText } from './model.js';

export type CegQuality = {
  nodeCount: number;
  relationCount: number;
  bindingCount: number;
  relationTypeDistribution: Record<string, number>;
  bindingsPerNode: { min: number; max: number; mean: number };
  requirementsPerBinding: { min: number; max: number; mean: number };
  unboundNodes: number;
  componentCount: number;
  largestComponent: number;
  evidenceCount: number;
  evidenceReuse: number;
  temporalBindingCount: number;
  authorityBindingCount: number;
  semanticRoot: string;
};

export function inspectCegQuality(
  graphInput: unknown
):
  | { ok: true; quality: CegQuality }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const graph = graphFrom(graphInput);
  if (!graph)
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Quality inspection requires a committed evidence graph.'
        ),
      ],
    };
  const distribution = new Map<string, number>();
  for (const relation of graph.relations) {
    distribution.set(
      relation.relation,
      (distribution.get(relation.relation) ?? 0) + 1
    );
  }
  const bindingsByNode = new Map<string, number>();
  for (const node of graph.nodes) bindingsByNode.set(node.id, 0);
  const evidenceUse = new Map<string, number>();
  let temporal = 0;
  let authority = 0;
  const requirementCounts: number[] = [];
  for (const binding of graph.bindings) {
    bindingsByNode.set(
      binding.nodeId,
      (bindingsByNode.get(binding.nodeId) ?? 0) + 1
    );
    evidenceUse.set(
      binding.evidenceId,
      (evidenceUse.get(binding.evidenceId) ?? 0) + 1
    );
    if (binding.validFrom || binding.validUntil) temporal += 1;
    if (binding.authority !== undefined) authority += 1;
    requirementCounts.push(binding.requirements.length);
  }
  const bindingCounts = [...bindingsByNode.values()];
  const components = componentSizes(graph);
  return {
    ok: true,
    quality: {
      nodeCount: graph.nodes.length,
      relationCount: graph.relations.length,
      bindingCount: graph.bindings.length,
      relationTypeDistribution: sortRecord(distribution),
      bindingsPerNode: summarize(bindingCounts),
      requirementsPerBinding: summarize(requirementCounts),
      unboundNodes: bindingCounts.filter((count) => count === 0).length,
      componentCount: components.length,
      largestComponent: components.reduce(
        (max, size) => Math.max(max, size),
        0
      ),
      evidenceCount: evidenceUse.size,
      evidenceReuse: [...evidenceUse.values()].filter((count) => count > 1)
        .length,
      temporalBindingCount: temporal,
      authorityBindingCount: authority,
      semanticRoot: semanticRootOf(graph),
    },
  };
}

export type KarReadiness = {
  diagnostics: CegDiagnostic[];
  mappedRelations: string[];
  unmappedRelations: string[];
};

export function inspectKarReadiness(
  graphInput: unknown,
  plans: readonly unknown[]
):
  | { ok: true; readiness: KarReadiness }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  const graph = graphFrom(graphInput);
  if (!graph)
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'graph',
          'Readiness inspection requires a committed evidence graph.'
        ),
      ],
    };
  if (!safeIsArray(plans)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Readiness inspection requires an array of plans.'
        ),
      ],
    };
  }
  let planCount: unknown;
  try {
    planCount = plans.length;
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Readiness inspection requires an array of plans.'
        ),
      ],
    };
  }
  if (!isSafeArrayLength(planCount, MAX_SNAPSHOT_NODES)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Readiness inspection requires an array of plans.'
        ),
      ],
    };
  }
  const planSnapshots: unknown[] = [];
  for (let index = 0; index < planCount; index += 1) {
    let currentLen: unknown;
    try {
      currentLen = plans.length;
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    if (!Object.is(currentLen, planCount)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    let present: boolean;
    try {
      present = hasOwn(plans, String(index));
    } catch {
      present = false;
    }
    if (!present) {
      planSnapshots.push(undefined);
      continue;
    }
    let item: unknown;
    try {
      item = plans[index];
    } catch {
      item = undefined;
    }
    try {
      if (!Object.is(plans.length, planCount)) {
        return {
          ok: false,
          diagnostics: [
            diagnostic(
              'error',
              'CEG_PLAN_INVALID',
              'plans',
              'Plans array length changed during readiness inspection.'
            ),
          ],
        };
      }
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
    planSnapshots.push(item);
  }
  try {
    if (!Object.is(plans.length, planCount)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_PLAN_INVALID',
            'plans',
            'Plans array length changed during readiness inspection.'
          ),
        ],
      };
    }
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_PLAN_INVALID',
          'plans',
          'Plans array length changed during readiness inspection.'
        ),
      ],
    };
  }
  const diagnostics: CegDiagnostic[] = [];
  const symbols = [
    ...new Set(graph.relations.map((relation) => relation.relation)),
  ].sort(compareText);
  const mapped = new Set<string>();
  const unmapped = new Set(symbols);
  for (let index = 0; index < planSnapshots.length; index += 1) {
    const rawPlan = planSnapshots[index];
    const planSnap = isPlainObject(rawPlan)
      ? snapshotPlainValue(rawPlan, new Set(), 0, { count: 0 })
      : { ok: false as const };
    if (!planSnap.ok || !isPlainObject(planSnap.value)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_INVALID',
          `plans[${index}]`,
          'Plan is not valid, so readiness skipped it.'
        )
      );
      continue;
    }
    const plan = validatePlan(planSnap.value);
    if (!plan) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_INVALID',
          `plans[${index}]`,
          'Plan is not valid, so readiness skipped it.'
        )
      );
      continue;
    }
    const rawFrontierMap = planSnap.value.frontierMap as Record<
      string,
      Frontier
    >;
    const safeFrontierMap = Object.create(null) as Record<string, Frontier>;
    for (const key of Object.keys(rawFrontierMap)) {
      defineOwn(safeFrontierMap, key, rawFrontierMap[key]);
    }
    const counts = new Map<Frontier, number>();
    for (const frontier of FRONTIERS) counts.set(frontier, 0);
    for (const [symbol, frontier] of Object.entries(safeFrontierMap)) {
      if (symbols.includes(symbol)) {
        mapped.add(symbol);
        unmapped.delete(symbol);
      }
      const count = graph.relations.filter(
        (relation) => relation.relation === symbol
      ).length;
      counts.set(frontier, (counts.get(frontier) ?? 0) + count);
    }
    for (const frontier of FRONTIERS) {
      if (!Object.values(safeFrontierMap).includes(frontier)) continue;
      if ((counts.get(frontier) ?? 0) > 0) continue;
      const code =
        frontier === 'F_O'
          ? 'CEG_PLAN_EMPTY_OPPOSITION'
          : frontier === 'F_Q'
            ? 'CEG_PLAN_EMPTY_QUALIFICATION'
            : 'CEG_PLAN_EMPTY_FRONTIER';
      diagnostics.push(
        diagnostic(
          'warning',
          code,
          `plans[${index}].${frontier}`,
          `Frontier ${frontier} has no relation of the mapped type.`
        )
      );
    }
    for (const frontier of FRONTIERS) {
      for (const requirement of plan.requirements[frontier]) {
        if (
          !graph.bindings.some((binding) =>
            binding.requirements.includes(requirement)
          )
        ) {
          diagnostics.push(
            diagnostic(
              'warning',
              'CEG_PLAN_REQUIREMENT_UNBOUND',
              `plans[${index}].${frontier}.${requirement}`,
              `Requirement "${requirement}" is never bound.`
            )
          );
        }
      }
    }
  }
  for (const symbol of symbols) {
    if (!mapped.has(symbol)) {
      diagnostics.push(
        diagnostic(
          'warning',
          'CEG_PLAN_UNMAPPED_RELATION',
          symbol,
          `Relation "${symbol}" is not used by the supplied plans.`
        )
      );
    }
  }
  return {
    ok: true,
    readiness: {
      diagnostics,
      mappedRelations: [...mapped].sort(compareText),
      unmappedRelations: [...unmapped].sort(compareText),
    },
  };
}

const MAX_SNAPSHOT_DEPTH = 32;
const MAX_SNAPSHOT_NODES = 500_000;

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

function snapshotPlainValue(
  value: unknown,
  active: Set<object>,
  depth: number,
  budget: { count: number }
): { ok: true; value: unknown } | { ok: false } {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Object.is(value, -0)) return { ok: false };
    return { ok: true, value };
  }
  if (active.has(value) || depth > MAX_SNAPSHOT_DEPTH) return { ok: false };
  budget.count += 1;
  if (budget.count > MAX_SNAPSHOT_NODES) return { ok: false };
  if (safeIsArray(value)) {
    active.add(value);
    let len: unknown;
    try {
      len = value.length;
    } catch {
      active.delete(value);
      return { ok: false };
    }
    if (!isSafeArrayLength(len, MAX_SNAPSHOT_NODES - budget.count)) {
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
        const child = snapshotPlainValue(raw, active, depth + 1, budget);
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
    if (keys.length > MAX_SNAPSHOT_NODES - budget.count) {
      return { ok: false };
    }
    for (const key of keys) {
      let raw: unknown;
      try {
        raw = value[key];
      } catch {
        return { ok: false };
      }
      const child = snapshotPlainValue(raw, active, depth + 1, budget);
      if (!child.ok) return child;
      defineOwn(copy, key, child.value);
    }
  } finally {
    active.delete(value);
  }
  return { ok: true, value: copy };
}

function graphFrom(value: unknown): Graph | null {
  if (!isPlainObject(value)) return null;
  const graphField = safeOwnPresentField(value, 'graph');
  if (!graphField.ok) return null;
  let candidate: unknown = value;
  let hasSidecarRoot = false;
  let sidecarRoot: unknown = undefined;
  if (graphField.present && graphField.value !== undefined) {
    if (!isPlainObject(graphField.value)) return null;
    candidate = graphField.value;
    const rootField = safeOwnPresentField(value, 'knowledgeRoot');
    if (!rootField.ok) return null;
    hasSidecarRoot = rootField.present;
    sidecarRoot = rootField.value;
  }
  const snapped = snapshotPlainValue(candidate, new Set(), 0, { count: 0 });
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

function summarize(values: number[]): {
  min: number;
  max: number;
  mean: number;
} {
  if (values.length === 0) return { min: 0, max: 0, mean: 0 };
  let min = values[0] ?? 0;
  let max = values[0] ?? 0;
  let sum = 0;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
    sum += value;
  }
  return { min, max, mean: Number((sum / values.length).toFixed(6)) };
}

function sortRecord(
  value: ReadonlyMap<string, number>
): Record<string, number> {
  const sorted: Record<string, number> = {};
  for (const key of [...value.keys()].sort(compareText)) {
    defineOwn(sorted, key, value.get(key) ?? 0);
  }
  return sorted;
}

function componentSizes(graph: Graph): number[] {
  const ids = graph.nodes.map((node) => node.id);
  const index = new Map(ids.map((id, position) => [id, position]));
  const parent = ids.map((_, position) => position);
  const find = (value: number): number => {
    let cursor = value;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor] ?? cursor] ?? cursor;
      cursor = parent[cursor] ?? cursor;
    }
    return cursor;
  };
  for (const relation of graph.relations) {
    const left = index.get(relation.from);
    const right = index.get(relation.to);
    if (left === undefined || right === undefined) continue;
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[b] = a;
  }
  const sizes = new Map<number, number>();
  ids.forEach((_, position) => {
    const root = find(position);
    sizes.set(root, (sizes.get(root) ?? 0) + 1);
  });
  return [...sizes.values()].sort((left, right) => right - left);
}
