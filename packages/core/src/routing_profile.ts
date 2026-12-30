import type { AgentDefinitionV1, AgentToolPolicy } from './agent.js';
import type { Pack } from './pack.js';

const MAX_DISCOVERABILITY_ITEMS = 20;

export interface AgentRoutingProfileV1 {
  agentId: string;
  namespace?: string;
  heading?: string;
  description?: string;
  tags: string[];
  examples: string[];
  capabilities: string[];
  toolPolicy?: unknown;
  toolPolicySummary?: {
    mode: 'allow_all' | 'deny_all' | 'mixed' | 'unknown';
    allowed?: string[];
    denied?: string[];
  };
}

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const SENTINEL_TARGET: object = {};

type NodeUtilTypes = {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isAsyncFunction?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function getGlobalCtor(name: string): { prototype?: object } | undefined {
  const val = (globalThis as Record<string, unknown>)[name];
  return typeof val === 'function'
    ? (val as { prototype?: object })
    : undefined;
}

function getProtoGetter(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function getProtoMethod(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown, ...args: unknown[]) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = (ctor.prototype as Record<string, unknown>)[prop];
  return typeof fn === 'function'
    ? (fn as (this: unknown, ...args: unknown[]) => unknown)
    : undefined;
}

function collectProtoSymbolGetters(
  ctor: { prototype?: object } | undefined
): Array<(this: unknown) => unknown> {
  if (!ctor?.prototype) return [];
  const out: Array<(this: unknown) => unknown> = [];
  for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)) {
    const g = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, sym)?.get;
    if (typeof g === 'function') out.push(g as (this: unknown) => unknown);
  }
  return out;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => object> = [
    () =>
      new (
        globalThis as unknown as { EventTarget: new () => object }
      ).EventTarget(),
    () =>
      new (globalThis as unknown as { FormData: new () => object }).FormData(),
    () =>
      new (
        globalThis as unknown as { Request: new (u: string) => object }
      ).Request('https://example.invalid'),
    () =>
      new (
        globalThis as unknown as { Response: new (b: string) => object }
      ).Response(''),
    () => {
      const MC = (
        globalThis as unknown as {
          MessageChannel: new () => {
            port1: object & { close: () => void };
            port2: { close: () => void };
          };
        }
      ).MessageChannel;
      const mc = new MC();
      try {
        return mc.port1;
      } finally {
        mc.port1.close();
        mc.port2.close();
      }
    },
  ];
  for (const make of makers) {
    try {
      for (const s of OBJ_GET_OWN_PROPERTY_SYMBOLS(make())) syms.add(s);
    } catch {
      /* unavailable */
    }
  }
  return [...syms];
})();

function getIntlMethod(
  name: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoMethod(ctor, method);
}

function getIntlGetter(
  name: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoGetter(ctor, prop);
}

const ALWAYS_BRAND_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(getGlobalCtor('WeakRef'), 'deref'), []],
    [
      getProtoMethod(getGlobalCtor('FinalizationRegistry'), 'unregister'),
      [SENTINEL_TARGET],
    ],
    [getProtoGetter(getGlobalCtor('URL'), 'href'), []],
    [getProtoMethod(getGlobalCtor('URLSearchParams'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('AbortSignal'), 'aborted'), []],
    [getProtoGetter(getGlobalCtor('AbortController'), 'signal'), []],
    [getProtoGetter(getGlobalCtor('Blob'), 'size'), []],
    [getProtoMethod(getGlobalCtor('Headers'), 'has'), ['x']],
    [getProtoMethod(getGlobalCtor('FormData'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('Request'), 'url'), []],
    [getProtoGetter(getGlobalCtor('Response'), 'status'), []],
    [getProtoGetter(getGlobalCtor('TextEncoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('TextDecoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('DOMException'), 'name'), []],
    [getProtoGetter(getGlobalCtor('ReadableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('WritableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('TransformStream'), 'readable'), []],
    [getProtoGetter(getGlobalCtor('Event'), 'type'), []],
    [getProtoGetter(getGlobalCtor('MessageChannel'), 'port1'), []],
    [getProtoGetter(getGlobalCtor('BroadcastChannel'), 'name'), []],
    [getIntlMethod('Collator', 'resolvedOptions'), []],
    [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
    [getIntlMethod('DurationFormat', 'resolvedOptions'), []],
    [getIntlMethod('ListFormat', 'resolvedOptions'), []],
    [getIntlGetter('Locale', 'baseName'), []],
    [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
    [getIntlMethod('PluralRules', 'resolvedOptions'), []],
    [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('Segmenter', 'resolvedOptions'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  for (const getter of collectProtoSymbolGetters(getGlobalCtor('Headers'))) {
    entries.push([getter, []]);
  }
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const FALLBACK_CORE_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(Date, 'valueOf'), []],
    [getProtoGetter(RegExp, 'source'), []],
    [getProtoGetter(Map, 'size'), []],
    [getProtoGetter(Set, 'size'), []],
    [getProtoMethod(WeakMap, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(WeakSet, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(Promise, 'then'), [NOOP_BRAND, NOOP_BRAND]],
    [getProtoGetter(ArrayBuffer, 'byteLength'), []],
    [getProtoGetter(getGlobalCtor('SharedArrayBuffer'), 'byteLength'), []],
    [getProtoGetter(DataView, 'byteLength'), []],
    [getProtoMethod(Boolean, 'valueOf'), []],
    [getProtoMethod(Number, 'valueOf'), []],
    [getProtoMethod(String, 'valueOf'), []],
    [getProtoMethod(Symbol, 'valueOf'), []],
    [getProtoMethod(getGlobalCtor('BigInt'), 'valueOf'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF((function* () {})()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const TYPED_ARRAY_TAG_BRAND = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  if (!desc || desc.writable !== true || typeof desc.value !== 'number') {
    return fn();
  }
  const prev = desc.value;
  try {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
    return fn();
  } finally {
    try {
      (Error as { stackTraceLimit: number }).stackTraceLimit = prev;
    } catch {
      /* ignore */
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  const canCache =
    NODE_UTIL_TYPES !== undefined && NODE_UTIL_TYPES.isProxy?.(value) === false;
  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) return false;

  try {
    for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
      if (REFLECT_APPLY(OBJ_HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) {
        return true;
      }
    }
  } catch {
    return true;
  }

  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isAsyncFunction?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0 &&
          (NODE_UTIL_TYPES.isCryptoKey?.(value) ||
            NODE_UTIL_TYPES.isKeyObject?.(value)))
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error || ArrayBuffer.isView(value)) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_BRAND) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not TypedArray */
      }
    }
  }

  const matched = withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_CORE_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_CORE_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          /* not this built-in */
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        /* not this built-in */
      }
    }
    return false;
  });
  if (matched) return true;
  if (canCache) SLOT_CLEARED_OBJECTS.add(value);
  return false;
}

const MAX_ROUTING_ARRAY_LEN = 100_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return false;
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function ownProp<T extends object, K extends string>(obj: T, key: K): unknown {
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(obj, key);
    if (!desc) return undefined;
    return 'get' in desc
      ? typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, obj, [])
        : undefined
      : desc.value;
  } catch {
    return undefined;
  }
}

export function getAgentRoutingProfileV1(
  agent: AgentDefinitionV1
): AgentRoutingProfileV1 {
  if (!isRecord(agent)) {
    throw new TypeError('Agent definition must be an object.');
  }
  const rawId = ownProp(agent, 'id');
  if (typeof rawId !== 'string' || !rawId.trim()) {
    throw new TypeError(
      'Agent definition must have an own non-empty string id.'
    );
  }
  const rawMetadata = ownProp(agent, 'metadata');
  const metadata = isRecord(rawMetadata)
    ? (rawMetadata as Record<string, string | number | boolean | null>)
    : {};
  const rawDescription = ownProp(agent, 'description');
  const description =
    typeof rawDescription === 'string' ? rawDescription : undefined;
  const rawToolPolicy = ownProp(agent, 'toolPolicy');
  const heading = getStringMetadata(metadata, 'heading');
  const namespace = getPrimaryNamespace(agent);
  const { toolPolicy, toolPolicySummary } = snapshotToolPolicy(
    rawToolPolicy as AgentToolPolicy | undefined
  );

  return {
    agentId: rawId,
    namespace,
    heading,
    description,
    tags: parseDiscoverabilityList(ownProp(metadata, 'tags')),
    examples: parseDiscoverabilityList(ownProp(metadata, 'examples')),
    capabilities: parseDiscoverabilityList(ownProp(metadata, 'capabilities')),
    toolPolicy,
    toolPolicySummary,
  };
}

export function getPackRoutingProfilesV1(pack: Pack): AgentRoutingProfileV1[] {
  if (!isRecord(pack)) {
    throw new TypeError('Pack must be an object.');
  }
  const meta = ownProp(pack, 'meta');
  if (!isRecord(meta)) {
    return [];
  }
  const registry = ownProp(meta, 'agents');
  if (!isRecord(registry)) {
    return [];
  }
  const rawAgents = ownProp(registry, 'agents');
  let isArr = false;
  let len: unknown;
  try {
    isArr = ARRAY_IS_ARRAY(rawAgents);
    if (isArr) len = (rawAgents as unknown[]).length;
  } catch {
    throw new TypeError('Pack agents must be a valid array.');
  }
  if (!isArr) {
    return [];
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > MAX_ROUTING_ARRAY_LEN
  ) {
    throw new TypeError('Pack agents array has invalid length.');
  }
  const profiles: AgentRoutingProfileV1[] = [];
  for (let i = 0; i < len; i += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(rawAgents as object, String(i));
    } catch {
      throw new TypeError(`Pack agents[${i}] threw during read.`);
    }
    if (!desc) {
      throw new TypeError(`Pack agents[${i}] must not be a sparse hole.`);
    }
    let entry: unknown;
    try {
      entry =
        'get' in desc
          ? typeof desc.get === 'function'
            ? REFLECT_APPLY(desc.get, rawAgents, [])
            : undefined
          : desc.value;
    } catch {
      throw new TypeError(`Pack agents[${i}] threw during read.`);
    }
    profiles.push(getAgentRoutingProfileV1(entry as AgentDefinitionV1));
  }
  let endLen: unknown;
  try {
    endLen = (rawAgents as unknown[]).length;
  } catch {
    throw new TypeError('Pack agents array mutated during profile extraction.');
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError('Pack agents array mutated during profile extraction.');
  }
  return profiles;
}

function getPrimaryNamespace(
  agent: Record<string, unknown>
): string | undefined {
  const retrievalDefaults = ownProp(agent, 'retrievalDefaults');
  if (!isRecord(retrievalDefaults)) return undefined;
  const namespaces = ownProp(retrievalDefaults, 'namespace');
  try {
    if (!ARRAY_IS_ARRAY(namespaces) || namespaces.length === 0) {
      return undefined;
    }
    if (!REFLECT_APPLY(OBJ_HAS_OWN, namespaces, [0])) return undefined;
    const first = namespaces[0];
    if (typeof first === 'string') {
      const normalized = first.trim();
      if (normalized) return normalized;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function getStringMetadata(
  metadata: Record<string, string | number | boolean | null>,
  key: string
): string | undefined {
  const value = ownProp(metadata, key);
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function parseDiscoverabilityList(value: unknown): string[] {
  if (typeof value !== 'string') return [];

  const raw = value.trim();
  if (!raw) return [];

  let parsed: string[];
  if (raw.startsWith('[')) {
    parsed = parseJsonArrayString(raw);
  } else if (raw.includes('\n')) {
    parsed = raw.split('\n');
  } else {
    parsed = raw.split(',');
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    const normalized = item.trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    deduped.push(normalized);
    if (deduped.length >= MAX_DISCOVERABILITY_ITEMS) break;
  }

  return deduped;
}

function parseJsonArrayString(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function snapshotToolPolicy(policy?: AgentToolPolicy): {
  toolPolicy?: unknown;
  toolPolicySummary: NonNullable<AgentRoutingProfileV1['toolPolicySummary']>;
} {
  if (policy === undefined) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'allow_all',
      },
    };
  }

  if (!isRecord(policy)) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  const mode = ownProp(policy, 'mode');
  const tools = ownProp(policy, 'tools');
  let isArr = false;
  let len: unknown;
  try {
    isArr = ARRAY_IS_ARRAY(tools);
    if (isArr) len = (tools as unknown[]).length;
  } catch {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > MAX_ROUTING_ARRAY_LEN
  ) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }
  const copiedTools: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(tools as object, String(i));
    } catch {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    if (!desc) {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    let entry: unknown;
    try {
      entry =
        'get' in desc
          ? typeof desc.get === 'function'
            ? REFLECT_APPLY(desc.get, tools, [])
            : undefined
          : desc.value;
    } catch {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    if (typeof entry !== 'string') {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    copiedTools.push(entry);
  }
  let endLen: unknown;
  try {
    endLen = (tools as unknown[]).length;
  } catch {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }
  if (!Object.is(endLen, len)) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  if (mode === 'allow') {
    return {
      toolPolicy: { mode: 'allow', tools: [...copiedTools] },
      toolPolicySummary: {
        mode: 'mixed',
        allowed: copiedTools,
      },
    };
  }

  if (mode === 'deny') {
    return {
      toolPolicy: { mode: 'deny', tools: [...copiedTools] },
      toolPolicySummary: {
        mode: 'mixed',
        denied: copiedTools,
      },
    };
  }

  return {
    toolPolicy: undefined,
    toolPolicySummary: {
      mode: 'unknown',
    },
  };
}
