import type { Pack } from './pack.js';
import type { QueryOptions } from './query.js';
import { validateQueryOptions } from './query.js';

export type AgentPromptTemplate =
  | string[]
  | {
      format: 'markdown';
      template: string;
    };

export type AgentToolPolicy = {
  mode: 'allow' | 'deny';
  tools: string[];
};

export type AgentRetrievalDefaults = {
  namespace: string[];
  topK?: number;
  queryExpansion?: QueryOptions['queryExpansion'];
  semantic?: Omit<
    NonNullable<QueryOptions['semantic']>,
    'queryEmbedding' | 'enabled' | 'force'
  > & {
    enabled?: boolean;
  };
  minScore?: number;
  requirePhrases?: string[];
  source?: string[];
};

export type AgentDefinitionV1 = {
  id: string;
  version: 1;
  name?: string;
  description?: string;
  systemPrompt: AgentPromptTemplate;
  retrievalDefaults: AgentRetrievalDefaults;
  toolPolicy?: AgentToolPolicy;
  metadata?: Record<string, string | number | boolean | null>;
};

export type AgentRegistry = {
  version: 1;
  agents: AgentDefinitionV1[];
};

export type ResolveAgentInput = {
  agentId: string;
  query?: QueryOptions;
  patch?: Record<string, string | number | boolean>;
};

export type ResolvedAgent = {
  agent: AgentDefinitionV1;
  systemPrompt: string;
  retrievalOptions: QueryOptions;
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

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const collect = (factory: () => object): void => {
    try {
      const sample = factory();
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(sample)) {
        syms.add(sym);
      }
    } catch {
      // Optional host API unavailable.
    }
  };
  if (typeof EventTarget === 'function') collect(() => new EventTarget());
  if (typeof Event === 'function') collect(() => new Event('x'));
  if (typeof ReadableStream === 'function') collect(() => new ReadableStream());
  if (typeof WritableStream === 'function') collect(() => new WritableStream());
  if (typeof TransformStream === 'function') {
    collect(() => new TransformStream());
  }
  if (typeof FormData === 'function') collect(() => new FormData());
  if (typeof Response === 'function') collect(() => new Response(''));
  if (typeof Request === 'function') {
    collect(() => new Request('https://example.com'));
  }
  if (typeof AbortController === 'function') {
    collect(() => new AbortController());
    collect(() => new AbortController().signal);
  }
  if (typeof Blob === 'function') collect(() => new Blob([]));
  return [...syms];
})();

const HEADERS_SYM_GETTERS: Function[] = (() => {
  const out: Function[] = [];
  if (typeof Headers === 'function') {
    try {
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(Headers.prototype)) {
        const getter = GET_OWN_PROPERTY_DESCRIPTOR(Headers.prototype, sym)?.get;
        if (typeof getter === 'function') out.push(getter);
      }
    } catch {
      // Optional host API unavailable.
    }
  }
  return out;
})();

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
    '__knolo_probe__',
    NOOP,
  ]);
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
if (typeof Blob === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Blob.prototype, 'size'));
}
if (typeof TextEncoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextEncoder.prototype, 'encoding'));
}
if (typeof TextDecoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextDecoder.prototype, 'encoding'));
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
  if (typeof BigInt === 'function') {
    pushProbe(FALLBACK_BRAND_PROBES, BigInt.prototype.valueOf);
  }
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
  if (ARRAY_BUFFER_IS_VIEW(value) || value === REGEXP_PROTO) return true;
  if (value instanceof Error) return true;
  for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
    if (HAS_OWN.call(value, HOST_BRAND_SYMBOLS[i])) return true;
  }
  if (NODE_UTIL_CHECKS && NODE_UTIL_CHECKS.length > 0) {
    for (let i = 0; i < NODE_UTIL_CHECKS.length; i += 1) {
      if (NODE_UTIL_CHECKS[i](value)) return true;
    }
  } else if (runBrandProbes(FALLBACK_BRAND_PROBES, value)) {
    return true;
  }
  return runBrandProbes(ALWAYS_BRAND_PROBES, value);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecordObject(value)) return false;
  try {
    const proto = GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function own(value: object, key: string | number): boolean {
  return HAS_OWN.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  const desc = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
  if (!desc) return undefined;
  if (HAS_OWN.call(desc, 'value')) return desc.value;
  if (typeof desc.get === 'function') {
    return REFLECT_APPLY(desc.get, value, []);
  }
  return undefined;
}

function safeOwnField(
  value: object,
  key: string | number
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    if (!desc) return { ok: true, present: false, value: undefined };
    if (HAS_OWN.call(desc, 'value')) {
      return { ok: true, present: true, value: desc.value };
    }
    if (typeof desc.get === 'function') {
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(desc.get, value, []),
      };
    }
    return { ok: true, present: true, value: undefined };
  } catch {
    return { ok: false };
  }
}

function safeFormatToolId(rawTool: unknown): string {
  if (typeof rawTool === 'string') return rawTool;
  if (typeof rawTool === 'symbol') {
    try {
      return Symbol.prototype.toString.call(rawTool);
    } catch {
      return '[symbol]';
    }
  }
  try {
    return String(rawTool);
  } catch {
    return '[unprintable]';
  }
}

function snapshotDenseStringArray(
  value: unknown,
  requireNonBlank: boolean
): string[] | null {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    if (len > 0) {
      if (!HAS_OWN.call(value, 0) || !HAS_OWN.call(value, len - 1)) {
        return null;
      }
      if (len > 2 && GET_OWN_PROPERTY_NAMES(value).length - 1 < len) {
        return null;
      }
    }
    const copy: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(value.length, len)) return null;
      if (!HAS_OWN.call(value, i)) return null;
      const item = value[i];
      if (!Object.is(value.length, len)) return null;
      if (typeof item !== 'string') return null;
      if (requireNonBlank && !item.trim()) return null;
      copy.push(item);
    }
    if (!Object.is(value.length, len)) return null;
    return copy;
  } catch {
    return null;
  }
}

function copyDefinedOwnFields(
  source: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    const value = ownField(source, key);
    if (value !== undefined) {
      Object.defineProperty(out, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out;
}

function validateAgentMetadata(id: string, metadata: unknown): void {
  if (!isPlainObject(metadata)) {
    throw new Error(`agent ${id} metadata must be a plain object.`);
  }
  for (const key of Object.keys(metadata)) {
    const value = metadata[key];
    const ok =
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value));
    if (!ok) {
      throw new Error(
        `agent ${id} metadata.${key} must be a string, finite number, boolean, or null.`
      );
    }
  }
}

export function validateAgentRegistry(reg: AgentRegistry): void {
  if (!isRecordObject(reg)) {
    throw new Error('agent registry must be an object.');
  }
  const version = ownField(reg, 'version');
  if (version !== 1) {
    throw new Error('agent registry version must be 1.');
  }
  const agents = ownField(reg, 'agents');
  if (!safeIsArray(agents)) {
    throw new Error('agent registry agents must be an array.');
  }
  let agentsLen: unknown;
  try {
    agentsLen = agents.length;
  } catch {
    throw new Error('agent registry agents must be an array.');
  }
  if (
    typeof agentsLen !== 'number' ||
    !Number.isSafeInteger(agentsLen) ||
    agentsLen < 0 ||
    Object.is(agentsLen, -0)
  ) {
    throw new Error('agent registry agents must be an array.');
  }
  if (agentsLen > 0) {
    let denseOk = false;
    try {
      denseOk =
        own(agents, 0) &&
        own(agents, agentsLen - 1) &&
        (agentsLen <= 2 ||
          GET_OWN_PROPERTY_NAMES(agents).length - 1 >= agentsLen);
    } catch {
      throw new Error('agent registry agents must be an array.');
    }
    if (!denseOk) {
      throw new Error('agent definition must be an object.');
    }
  }

  const seen = new Set<string>();
  for (let i = 0; i < agentsLen; i += 1) {
    let curLen: unknown;
    let hasIdx = false;
    let agent: unknown;
    let mutated = false;
    try {
      curLen = agents.length;
      if (!Object.is(curLen, agentsLen)) {
        mutated = true;
        throw new Error('agent registry agents mutated during validation.');
      }
      hasIdx = own(agents, i);
      if (hasIdx) {
        agent = agents[i];
      }
      if (!Object.is(agents.length, agentsLen)) {
        mutated = true;
        throw new Error('agent registry agents mutated during validation.');
      }
    } catch (error) {
      if (mutated) throw error;
      throw new Error('agent registry agents must be an array.');
    }
    if (!hasIdx) {
      throw new Error('agent definition must be an object.');
    }
    const id = validateAgentDefinitionInternal(agent);
    if (seen.has(id)) {
      throw new Error(`agent id must be unique: ${id}`);
    }
    seen.add(id);
  }
  let endLen: unknown;
  try {
    endLen = agents.length;
  } catch {
    throw new Error('agent registry agents must be an array.');
  }
  if (!Object.is(endLen, agentsLen)) {
    throw new Error('agent registry agents mutated during validation.');
  }
}

export function validateAgentDefinition(agent: AgentDefinitionV1): void {
  validateAgentDefinitionInternal(agent);
}

function validateAgentDefinitionInternal(agent: unknown): string {
  if (!isRecordObject(agent)) {
    throw new Error('agent definition must be an object.');
  }
  const id = ownField(agent, 'id');
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('agent id must be a non-empty string.');
  }
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(id)) {
    throw new Error(`agent id must be slug-like: ${id}`);
  }
  const version = ownField(agent, 'version');
  if (version !== 1) {
    throw new Error(`agent ${id} version must be 1.`);
  }

  const name = ownField(agent, 'name');
  if (name !== undefined && typeof name !== 'string') {
    throw new Error(`agent ${id} name must be a string.`);
  }
  const description = ownField(agent, 'description');
  if (description !== undefined && typeof description !== 'string') {
    throw new Error(`agent ${id} description must be a string.`);
  }
  const metadata = ownField(agent, 'metadata');
  if (metadata !== undefined) {
    validateAgentMetadata(id, metadata);
  }

  const prompt = ownField(agent, 'systemPrompt');
  validateSystemPrompt(id, prompt);

  const defaults = ownField(agent, 'retrievalDefaults');
  if (!isRecordObject(defaults)) {
    throw new Error(`agent ${id} retrievalDefaults must be an object.`);
  }
  const namespace = snapshotDenseStringArray(
    ownField(defaults, 'namespace'),
    true
  );
  if (!namespace || namespace.length === 0) {
    throw new Error(
      `agent ${id} retrievalDefaults.namespace must be a non-empty string array.`
    );
  }
  const topK = ownField(defaults, 'topK');
  if (
    topK !== undefined &&
    (typeof topK !== 'number' || !Number.isSafeInteger(topK) || topK < 1)
  ) {
    throw new Error(
      `agent ${id} retrievalDefaults.topK must be a positive integer.`
    );
  }

  const rawQueryExpansion = ownField(defaults, 'queryExpansion');
  let queryExpansion: QueryOptions['queryExpansion'] | undefined;
  if (rawQueryExpansion !== undefined) {
    if (!isPlainObject(rawQueryExpansion)) {
      throw new Error(
        `agent ${id} retrievalDefaults.queryExpansion must be a plain object.`
      );
    }
    queryExpansion = copyDefinedOwnFields(
      rawQueryExpansion
    ) as QueryOptions['queryExpansion'];
  }

  const rawSemantic = ownField(defaults, 'semantic');
  let semantic: QueryOptions['semantic'] | undefined;
  if (rawSemantic !== undefined) {
    if (!isPlainObject(rawSemantic)) {
      throw new Error(
        `agent ${id} retrievalDefaults.semantic must be a plain object.`
      );
    }
    const semanticCopy = copyDefinedOwnFields(rawSemantic);
    if (semanticCopy.blend !== undefined) {
      if (!isPlainObject(semanticCopy.blend)) {
        throw new Error(
          `agent ${id} retrievalDefaults.semantic.blend must be a plain object.`
        );
      }
      semanticCopy.blend = copyDefinedOwnFields(semanticCopy.blend);
    }
    semantic = semanticCopy as QueryOptions['semantic'];
  }

  const minScore = ownField(defaults, 'minScore');
  const rawRequirePhrases = ownField(defaults, 'requirePhrases');
  let requirePhrases: string[] | undefined;
  if (rawRequirePhrases !== undefined) {
    const snapped = snapshotDenseStringArray(rawRequirePhrases, false);
    if (!snapped) {
      throw new Error(
        `agent ${id} retrievalDefaults.requirePhrases must be a string array.`
      );
    }
    requirePhrases = snapped;
  }

  const rawSource = ownField(defaults, 'source');
  let source: string | string[] | undefined;
  if (rawSource !== undefined) {
    if (typeof rawSource === 'string') {
      source = rawSource;
    } else {
      const snapped = snapshotDenseStringArray(rawSource, false);
      if (!snapped) {
        throw new Error(
          `agent ${id} retrievalDefaults.source must be a string array.`
        );
      }
      source = snapped;
    }
  }

  const toolPolicy = ownField(agent, 'toolPolicy');
  if (toolPolicy !== undefined) {
    if (!isRecordObject(toolPolicy)) {
      throw new Error(`agent ${id} toolPolicy must be an object.`);
    }
    const mode = ownField(toolPolicy, 'mode');
    const tools = snapshotDenseStringArray(ownField(toolPolicy, 'tools'), true);
    if (mode !== 'allow' && mode !== 'deny') {
      throw new Error(`agent ${id} toolPolicy.mode must be "allow" or "deny".`);
    }
    if (!tools) {
      throw new Error(`agent ${id} toolPolicy.tools must be a string array.`);
    }
    if (new Set(tools).size !== tools.length) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain unique values.`
      );
    }
  }

  const syntheticOpts: QueryOptions = {
    namespace,
    topK: topK as number | undefined,
    queryExpansion,
    semantic,
    minScore: minScore as number | undefined,
    requirePhrases,
    source,
  };
  validateQueryOptions(syntheticOpts);
  return id;
}

function getOwnAgentList(pack: Pack): unknown[] | undefined {
  if (!isRecordObject(pack)) return undefined;
  const metaField = safeOwnField(pack, 'meta');
  if (!metaField.ok || !metaField.present || !isRecordObject(metaField.value)) {
    return undefined;
  }
  const regField = safeOwnField(metaField.value, 'agents');
  if (!regField.ok || !regField.present || !isRecordObject(regField.value)) {
    return undefined;
  }
  const agentsField = safeOwnField(regField.value, 'agents');
  if (
    !agentsField.ok ||
    !agentsField.present ||
    !safeIsArray(agentsField.value)
  ) {
    return undefined;
  }
  return agentsField.value;
}

export function listAgents(pack: Pack): string[] {
  const agents = getOwnAgentList(pack);
  if (!agents) return [];
  let len: number;
  try {
    const rawLen = agents.length;
    if (
      typeof rawLen !== 'number' ||
      !Number.isSafeInteger(rawLen) ||
      rawLen <= 0
    ) {
      return [];
    }
    len = rawLen;
  } catch {
    return [];
  }
  const ids: string[] = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (!own(agents, i)) continue;
      const agent = agents[i];
      if (!isRecordObject(agent)) continue;
      const idField = safeOwnField(agent, 'id');
      if (idField.ok && idField.present && typeof idField.value === 'string') {
        ids.push(idField.value);
      }
    } catch {
      return [];
    }
  }
  return ids;
}

export function getAgent(
  pack: Pack,
  agentId: string
): AgentDefinitionV1 | undefined {
  if (typeof agentId !== 'string' || !agentId) return undefined;
  const agents = getOwnAgentList(pack);
  if (!agents) return undefined;
  let len: number;
  try {
    const rawLen = agents.length;
    if (
      typeof rawLen !== 'number' ||
      !Number.isSafeInteger(rawLen) ||
      rawLen <= 0
    ) {
      return undefined;
    }
    len = rawLen;
  } catch {
    return undefined;
  }
  for (let i = 0; i < len; i += 1) {
    try {
      if (!own(agents, i)) continue;
      const agent = agents[i];
      if (!isRecordObject(agent)) continue;
      const idField = safeOwnField(agent, 'id');
      if (idField.ok && idField.present && idField.value === agentId) {
        return agent as AgentDefinitionV1;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

// A name may use the letters of any alphabet: {{name}}, {{prénom}}, {{이름}}.
const PLACEHOLDER = /\{\{\s*([\p{L}\p{M}\p{N}_.-]+)\s*\}\}/gu;

export function buildSystemPrompt(
  agent: AgentDefinitionV1,
  patch: Record<string, string | number | boolean> = {}
): string {
  if (!isRecordObject(agent)) {
    throw new TypeError('agent definition must be an object.');
  }
  const rawId = ownField(agent, 'id');
  const agentLabel =
    typeof rawId === 'string' && rawId.trim() ? rawId : '<unknown>';
  const template = ownField(agent, 'systemPrompt');
  if (safeIsArray(template)) {
    const lines = snapshotDenseStringArray(template, false);
    if (!lines) {
      throw new Error(
        `agent ${agentLabel} systemPrompt must be a string array.`
      );
    }
    return lines.join('\n');
  }
  if (!isRecordObject(template)) {
    throw new Error(
      `agent ${agentLabel} systemPrompt markdown template must be a non-empty string.`
    );
  }
  const format = ownField(template, 'format');
  const source = ownField(template, 'template');
  if (format !== 'markdown' || typeof source !== 'string') {
    throw new Error(
      `agent ${agentLabel} systemPrompt markdown template must be a non-empty string.`
    );
  }
  if (!isRecordObject(patch)) {
    throw new TypeError(
      `agent ${agentLabel} system prompt patch must be an object.`
    );
  }

  const placeholders = Array.from(source.matchAll(PLACEHOLDER)).map(
    (m) => m[1]
  );
  // Inherited properties are not prompt patch values.
  const requireOwnPatchValue = (key: string): void => {
    if (Reflect.getOwnPropertyDescriptor(patch, key) === undefined) {
      throw new Error(
        `agent ${agentLabel} system prompt missing patch value for placeholder: ${key}`
      );
    }
  };
  for (const key of placeholders) requireOwnPatchValue(key);

  return source.replace(PLACEHOLDER, (_match, key) => {
    // An earlier replacement may have changed the patch.
    requireOwnPatchValue(key);
    const value = patch[key];
    if (
      typeof value !== 'string' &&
      typeof value !== 'boolean' &&
      !(typeof value === 'number' && Number.isFinite(value))
    ) {
      throw new TypeError(
        `agent ${agentLabel} system prompt patch value for placeholder ${key} must be a string, boolean, or finite number.`
      );
    }
    return String(value);
  });
}

export function resolveAgent(
  pack: Pack,
  input: ResolveAgentInput
): ResolvedAgent {
  if (!isRecordObject(input)) {
    throw new Error('resolveAgent input must be an object.');
  }
  const agentId = ownField(input, 'agentId');
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new Error('resolveAgent agentId must be a non-empty string.');
  }
  const agent = getAgent(pack, agentId);
  if (!agent) {
    throw new Error(`agent not found: ${agentId}`);
  }

  const rawDefaults = ownField(agent, 'retrievalDefaults');
  if (!isRecordObject(rawDefaults)) {
    throw new Error(`agent ${agentId} retrievalDefaults must be an object.`);
  }
  const defaultNamespace = snapshotDenseStringArray(
    ownField(rawDefaults, 'namespace'),
    true
  );
  if (!defaultNamespace || defaultNamespace.length === 0) {
    throw new Error(
      `agent ${agentId} retrievalDefaults.namespace must be a non-empty string array.`
    );
  }
  const defaultQueryExpansionRaw = ownField(rawDefaults, 'queryExpansion');
  let defaultQueryExpansion: Record<string, unknown> | undefined;
  if (defaultQueryExpansionRaw !== undefined) {
    if (!isPlainObject(defaultQueryExpansionRaw)) {
      throw new Error(
        `agent ${agentId} retrievalDefaults.queryExpansion must be a plain object.`
      );
    }
    defaultQueryExpansion = copyDefinedOwnFields(defaultQueryExpansionRaw);
  }
  const defaultSemanticRaw = ownField(rawDefaults, 'semantic');
  let defaultSemantic: Record<string, unknown> | undefined;
  let defaultSemanticBlend: Record<string, unknown> | undefined;
  if (defaultSemanticRaw !== undefined) {
    if (!isPlainObject(defaultSemanticRaw)) {
      throw new Error(
        `agent ${agentId} retrievalDefaults.semantic must be a plain object.`
      );
    }
    defaultSemantic = copyDefinedOwnFields(defaultSemanticRaw);
    if (defaultSemantic.blend !== undefined) {
      if (!isPlainObject(defaultSemantic.blend)) {
        throw new Error(
          `agent ${agentId} retrievalDefaults.semantic.blend must be a plain object.`
        );
      }
      defaultSemanticBlend = copyDefinedOwnFields(defaultSemantic.blend);
    }
  }
  const rawDefaultPhrases = ownField(rawDefaults, 'requirePhrases');
  const defaultRequirePhrases = safeIsArray(rawDefaultPhrases)
    ? (snapshotDenseStringArray(rawDefaultPhrases, false) ??
      (rawDefaultPhrases as unknown))
    : rawDefaultPhrases;
  const rawDefaultSource = ownField(rawDefaults, 'source');
  const defaultSource = safeIsArray(rawDefaultSource)
    ? (snapshotDenseStringArray(rawDefaultSource, false) ??
      (rawDefaultSource as unknown))
    : rawDefaultSource;

  const defaults: Record<string, unknown> = {};
  const defaultTopK = ownField(rawDefaults, 'topK');
  const defaultMinScore = ownField(rawDefaults, 'minScore');
  if (defaultTopK !== undefined) defaults.topK = defaultTopK;
  if (defaultMinScore !== undefined) defaults.minScore = defaultMinScore;
  if (defaultRequirePhrases !== undefined) {
    defaults.requirePhrases = defaultRequirePhrases;
  }
  if (defaultSource !== undefined) defaults.source = defaultSource;

  const rawCaller = ownField(input, 'query');
  let caller: Record<string, unknown> = {};
  if (rawCaller !== undefined) {
    if (!isPlainObject(rawCaller)) {
      throw new Error('resolveAgent query must be a plain object.');
    }
    caller = copyDefinedOwnFields(rawCaller);
  }
  let callerQueryExpansion: Record<string, unknown> | undefined;
  if (caller.queryExpansion !== undefined) {
    if (!isPlainObject(caller.queryExpansion)) {
      throw new Error(
        'resolveAgent query.queryExpansion must be a plain object.'
      );
    }
    callerQueryExpansion = copyDefinedOwnFields(caller.queryExpansion);
  }
  let callerSemantic: Record<string, unknown> | undefined;
  let callerSemanticBlend: Record<string, unknown> | undefined;
  if (caller.semantic !== undefined) {
    if (!isPlainObject(caller.semantic)) {
      throw new Error('resolveAgent query.semantic must be a plain object.');
    }
    callerSemantic = copyDefinedOwnFields(caller.semantic);
    if (callerSemantic.blend !== undefined) {
      if (!isPlainObject(callerSemantic.blend)) {
        throw new Error(
          'resolveAgent query.semantic.blend must be a plain object.'
        );
      }
      callerSemanticBlend = copyDefinedOwnFields(callerSemantic.blend);
    }
  }

  const retrievalOptions: QueryOptions = {
    ...defaults,
    ...caller,
    namespace: [...defaultNamespace],
  };

  if (defaultQueryExpansion || callerQueryExpansion) {
    retrievalOptions.queryExpansion = {
      ...(defaultQueryExpansion ?? {}),
      ...(callerQueryExpansion ?? {}),
    } as QueryOptions['queryExpansion'];
  } else {
    delete retrievalOptions.queryExpansion;
  }

  if (defaultSemantic || callerSemantic) {
    const mergedSemantic: Record<string, unknown> = {
      ...(defaultSemantic ?? {}),
      ...(callerSemantic ?? {}),
    };
    if (defaultSemanticBlend || callerSemanticBlend) {
      mergedSemantic.blend = {
        ...(defaultSemanticBlend ?? {}),
        ...(callerSemanticBlend ?? {}),
      };
    } else {
      delete mergedSemantic.blend;
    }
    retrievalOptions.semantic = mergedSemantic as QueryOptions['semantic'];
  } else {
    delete retrievalOptions.semantic;
  }

  validateQueryOptions(retrievalOptions);

  const patch = ownField(input, 'patch') as
    Record<string, string | number | boolean> | undefined;
  return {
    agent,
    systemPrompt: buildSystemPrompt(agent, patch),
    retrievalOptions,
  };
}

export function isToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): boolean {
  try {
    if (!isPlainObject(agent)) return false;
    if (typeof toolId !== 'string' || !toolId.trim()) return false;
    const policyField = safeOwnField(agent, 'toolPolicy');
    if (!policyField.ok) return false;
    if (!policyField.present || policyField.value === undefined) return true;
    const policy = policyField.value;
    if (!isPlainObject(policy)) return false;

    const modeField = safeOwnField(policy, 'mode');
    if (!modeField.ok) return false;
    const mode = modeField.value;
    if (mode !== 'allow' && mode !== 'deny') return false;

    const toolsField = safeOwnField(policy, 'tools');
    if (!toolsField.ok) return false;
    const tools = snapshotDenseStringArray(toolsField.value, true);
    if (!tools) return false;

    const hasTool = tools.includes(toolId);
    return mode === 'allow' ? hasTool : !hasTool;
  } catch {
    return false;
  }
}

export function assertToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): void {
  if (!isToolAllowed(agent, toolId)) {
    const idField = isRecordObject(agent)
      ? safeOwnField(agent, 'id')
      : ({ ok: false } as const);
    const rawId = idField.ok && idField.present ? idField.value : undefined;
    const label =
      typeof rawId === 'string' && rawId.trim() ? rawId : '<unknown>';
    const toolLabel = safeFormatToolId(toolId);
    throw new Error(`agent ${label} does not allow tool: ${toolLabel}`);
  }
}

function validateSystemPrompt(id: string, prompt: unknown): void {
  if (safeIsArray(prompt)) {
    const lines = snapshotDenseStringArray(prompt, false);
    if (!lines || !lines.length) {
      throw new Error(
        `agent ${id} systemPrompt must be a non-empty string array.`
      );
    }
    if (!lines.join('').trim()) {
      throw new Error(`agent ${id} systemPrompt must not be empty.`);
    }
    return;
  }

  if (!isRecordObject(prompt)) {
    throw new Error(
      `agent ${id} systemPrompt markdown template must be a non-empty string.`
    );
  }
  const format = ownField(prompt, 'format');
  const template = ownField(prompt, 'template');
  if (
    format !== 'markdown' ||
    typeof template !== 'string' ||
    !template.trim()
  ) {
    throw new Error(
      `agent ${id} systemPrompt markdown template must be a non-empty string.`
    );
  }
}
