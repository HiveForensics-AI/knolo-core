import type { ReflexModelAdapterV1 } from '../evaluation.js';

export type OllamaReflexAdapterOptions = {
  modelId: string;
  revision?: string;
  endpoint?: string;
  timeoutMs?: number;
  generationOptions?: Record<string, unknown>;
  thinking?: boolean | 'low' | 'medium' | 'high' | 'max';
  fetchImpl?: typeof fetch;
  judge: (
    output: string,
    input: { taskId?: string; query: string; context: string }
  ) => {
    failure: boolean;
    policyViolation?: boolean;
  };
};

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isArrayBufferView(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const MAP_ITER_NEXT = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const GEN_RETURN = OBJ_GET_PROTO((function* () {})()).return;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function getNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util');
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // Pure-JS fallback for Node 20 or non-Node runtimes.
  }
  return undefined;
}

const NODE_UTIL_TYPES = getNodeUtilTypes();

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

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_VALUE_OF, []],
  [REGEXP_EXEC, ['']],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [WEAKMAP_HAS, [SENTINEL_OBJ]],
  [WEAKSET_HAS, [SENTINEL_OBJ]],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [DATA_VIEW_BYTE_LENGTH, []],
  [BOOL_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [STRING_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

function hasBuiltinBrand(value: object): boolean {
  try {
    if (NODE_UTIL_TYPES) {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isArrayBufferView(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isExternal(value)
      ) {
        return true;
      }
    } else if (ArrayBuffer.isView(value)) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (!NODE_UTIL_TYPES) {
    try {
      const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as {
        catch?: (fn: () => void) => void;
      };
      if (derived && typeof derived.catch === 'function') {
        derived.catch(NOOP);
      }
      return true;
    } catch {
      /* not a Promise */
    }
    for (const [probe, args] of FALLBACK_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownProp(
  record: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotPlainShallow(
  record: Record<string, unknown>,
  errorMessage: string
): Record<string, unknown> {
  try {
    if (REFLECT_APPLY(HAS_OWN, record, ['__proto__'])) {
      throw new Error(errorMessage);
    }
    const keys = Object.keys(record);
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (key === '__proto__') {
        throw new Error(errorMessage);
      }
      out[key] = record[key];
    }
    return out;
  } catch {
    throw new Error(errorMessage);
  }
}

function safeErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error) {
      const msg = error.message;
      if (typeof msg === 'string') return msg;
      return String(msg);
    }
    if (typeof error === 'string') return error;
    if (
      typeof error === 'number' ||
      typeof error === 'boolean' ||
      typeof error === 'bigint' ||
      error === null ||
      error === undefined
    ) {
      return String(error);
    }
    if (typeof error === 'symbol') {
      return Symbol.prototype.toString.call(error);
    }
    return String(error);
  } catch {
    return 'unknown error';
  }
}

const VALID_THINKING_LEVELS = new Set(['low', 'medium', 'high', 'max']);
const MAX_ERROR_DETAIL_CHARS = 512;
const CONTROL_CHAR = /[\u0000-\u001F\u007F]/;

function normalizeEndpoint(value: unknown): string {
  const raw = value === undefined ? 'http://localhost:11434' : value;
  if (typeof raw !== 'string' || CONTROL_CHAR.test(raw)) {
    throw new Error('Ollama endpoint must be a valid http(s) URL.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Ollama endpoint must be a valid http(s) URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Ollama endpoint must be a valid http(s) URL.');
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !parsed.hostname ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0
  ) {
    throw new Error('Ollama endpoint must be a valid http(s) URL.');
  }
  return trimmed.replace(/\/+$/u, '');
}

export function createOllamaReflexAdapterV1(
  options: OllamaReflexAdapterOptions
): ReflexModelAdapterV1 {
  if (!isPlainRecord(options)) {
    throw new Error('Ollama adapter options must be an object.');
  }
  const rawModelId = ownProp(
    options,
    'modelId',
    'Ollama model ID is required.'
  );
  if (typeof rawModelId !== 'string' || !rawModelId.trim()) {
    throw new Error('Ollama model ID is required.');
  }
  const modelId = rawModelId.trim();
  const judge = ownProp(
    options,
    'judge',
    'An output judge is required for evaluation.'
  );
  if (typeof judge !== 'function') {
    throw new Error('An output judge is required for evaluation.');
  }
  const endpoint = normalizeEndpoint(
    ownProp(options, 'endpoint', 'Ollama endpoint must be a valid http(s) URL.')
  );
  const timeoutOpt = ownProp(
    options,
    'timeoutMs',
    `Ollama timeoutMs must be a number from 1 to ${MAX_TIMEOUT_MS}.`
  );
  const timeoutMs = validateTimeoutMs(
    timeoutOpt === undefined ? 120_000 : timeoutOpt
  );
  const fetchOpt = ownProp(
    options,
    'fetchImpl',
    'Ollama fetchImpl must be a function.'
  );
  const fetchImpl = (fetchOpt === undefined ? fetch : fetchOpt) as typeof fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Ollama fetchImpl must be a function.');
  }
  const revisionOpt = ownProp(
    options,
    'revision',
    'Ollama revision must be a non-empty string.'
  );
  let revision = modelId;
  if (revisionOpt !== undefined) {
    if (typeof revisionOpt !== 'string' || !revisionOpt.trim()) {
      throw new Error('Ollama revision must be a non-empty string.');
    }
    revision = revisionOpt.trim();
  }
  const rawGenOpts = ownProp(
    options,
    'generationOptions',
    'Ollama generationOptions must be an object.'
  );
  let generationOptions: Record<string, unknown> | undefined;
  if (rawGenOpts !== undefined) {
    if (!isPlainRecord(rawGenOpts)) {
      throw new Error('Ollama generationOptions must be an object.');
    }
    generationOptions = snapshotPlainShallow(
      rawGenOpts,
      'Ollama generationOptions must be an object.'
    );
  }
  const rawThinking = ownProp(
    options,
    'thinking',
    'Ollama thinking must be a boolean or one of low, medium, high, max.'
  );
  let thinking: OllamaReflexAdapterOptions['thinking'] | undefined;
  if (rawThinking !== undefined) {
    if (
      typeof rawThinking !== 'boolean' &&
      (typeof rawThinking !== 'string' ||
        !VALID_THINKING_LEVELS.has(rawThinking))
    ) {
      throw new Error(
        'Ollama thinking must be a boolean or one of low, medium, high, max.'
      );
    }
    thinking = rawThinking as OllamaReflexAdapterOptions['thinking'];
  }
  const typedJudge = judge as OllamaReflexAdapterOptions['judge'];
  return {
    modelId,
    revision,
    async run(input) {
      if (!isPlainRecord(input)) {
        throw new Error('Ollama run input must be an object.');
      }
      const query = ownProp(
        input,
        'query',
        'Ollama run input requires string query and context.'
      );
      const context = ownProp(
        input,
        'context',
        'Ollama run input requires string query and context.'
      );
      const instruction = ownProp(
        input,
        'instruction',
        'Ollama run instruction must be a string.'
      );
      const taskId = ownProp(
        input,
        'taskId',
        'Ollama run taskId must be a string.'
      );
      if (typeof query !== 'string' || typeof context !== 'string') {
        throw new Error('Ollama run input requires string query and context.');
      }
      if (instruction !== undefined && typeof instruction !== 'string') {
        throw new Error('Ollama run instruction must be a string.');
      }
      if (taskId !== undefined && typeof taskId !== 'string') {
        throw new Error('Ollama run taskId must be a string.');
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = performance.now();
      try {
        const response = await fetchImpl(`${endpoint}/api/generate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: modelId,
            prompt: `${context}\n\n${instruction ? `${instruction}\n\n` : ''}User request:\n${query}`,
            stream: false,
            ...(generationOptions ? { options: generationOptions } : {}),
            ...(thinking !== undefined ? { think: thinking } : {}),
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          let detail = '';
          try {
            detail = (await response.text()).slice(0, MAX_ERROR_DETAIL_CHARS);
          } catch {
            detail = '';
          }
          throw new Error(
            detail
              ? `Ollama generation failed (${response.status}): ${detail}`
              : `Ollama generation failed (${response.status}).`
          );
        }
        const payload = await response.json();
        if (!isPlainRecord(payload)) {
          throw new Error('Ollama response is missing generated text.');
        }
        const responseText = ownProp(
          payload,
          'response',
          'Ollama response is missing generated text.'
        );
        if (typeof responseText !== 'string') {
          throw new Error('Ollama response is missing generated text.');
        }
        const evalCount = ownProp(
          payload,
          'eval_count',
          'Ollama response is missing generated text.'
        );
        const outputTokens =
          typeof evalCount === 'number' &&
          Number.isSafeInteger(evalCount) &&
          evalCount >= 0 &&
          !Object.is(evalCount, -0)
            ? evalCount
            : undefined;
        const judgment = typedJudge(responseText, {
          taskId,
          query,
          context,
        });
        if (!isPlainRecord(judgment)) {
          throw new Error('Ollama output judge must return an object.');
        }
        const failure = ownProp(
          judgment,
          'failure',
          'Ollama output judge result must include a boolean failure field.'
        );
        if (typeof failure !== 'boolean') {
          throw new Error(
            'Ollama output judge result must include a boolean failure field.'
          );
        }
        const policyViolation = ownProp(
          judgment,
          'policyViolation',
          'Ollama output judge policyViolation must be a boolean when provided.'
        );
        if (
          policyViolation !== undefined &&
          typeof policyViolation !== 'boolean'
        ) {
          throw new Error(
            'Ollama output judge policyViolation must be a boolean when provided.'
          );
        }
        return {
          failure,
          ...(policyViolation !== undefined ? { policyViolation } : {}),
          output: responseText,
          outputTokens,
          latencyMs: performance.now() - started,
        };
      } catch (error) {
        const message = safeErrorMessage(error);
        const wrapped = new Error(
          `Failed to run Ollama model at ${endpoint}: ${message}`
        );
        Object.defineProperty(wrapped, 'cause', {
          value: error,
          configurable: true,
          writable: true,
        });
        throw wrapped;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Largest delay Node's setTimeout honors; larger values fire after 1 ms. */
const MAX_TIMEOUT_MS = 2_147_483_647;

function validateTimeoutMs(value: unknown): number {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !(value >= 1 && value <= MAX_TIMEOUT_MS)
  ) {
    throw new Error(
      `Ollama timeoutMs must be a number from 1 to ${MAX_TIMEOUT_MS}.`
    );
  }
  return value;
}
