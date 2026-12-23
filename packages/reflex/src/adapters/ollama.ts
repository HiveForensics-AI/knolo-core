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

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)!.get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)!.get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const ERROR_STACK_GET = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;
const ALLOWED_THINKING = new Set(['low', 'medium', 'high', 'max']);
const MAX_ERROR_DETAIL_CHARS = 512;

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  if (ERROR_STACK_GET) {
    try {
      if (typeof ERROR_STACK_GET.call(value) === 'string') return true;
    } catch {}
  }
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    let proto: unknown = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (HAS_OWN(proto, Symbol.toStringTag)) return false;
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN(record, key) ? record[key] : undefined;
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    try {
      return typeof error.message === 'string'
        ? error.message
        : String(error.message);
    } catch {
      return 'unknown error';
    }
  }
  try {
    return String(error);
  } catch {
    return 'unknown error';
  }
}

function normalizeEndpoint(value: unknown): string {
  const raw = value === undefined ? 'http://localhost:11434' : value;
  if (typeof raw !== 'string' || !raw.trim() || raw.trim() !== raw) {
    throw new Error('Ollama endpoint must be a valid http(s) URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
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
  return raw.replace(/\/+$/u, '');
}

export function createOllamaReflexAdapterV1(
  options: OllamaReflexAdapterOptions
): ReflexModelAdapterV1 {
  if (!isPlainRecord(options)) {
    throw new Error('Ollama adapter options must be an object.');
  }
  const modelId = ownProp(options, 'modelId');
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error('Ollama model ID is required.');
  }
  const judge = ownProp(options, 'judge');
  if (typeof judge !== 'function') {
    throw new Error('An output judge is required for evaluation.');
  }
  const endpoint = normalizeEndpoint(ownProp(options, 'endpoint'));
  const timeoutOpt = ownProp(options, 'timeoutMs');
  const timeoutMs = validateTimeoutMs(
    timeoutOpt === undefined ? 120_000 : timeoutOpt
  );
  const fetchOpt = ownProp(options, 'fetchImpl');
  const fetchImpl = (fetchOpt === undefined ? fetch : fetchOpt) as typeof fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Ollama fetchImpl must be a function.');
  }
  const revisionOpt = ownProp(options, 'revision');
  if (
    revisionOpt !== undefined &&
    (typeof revisionOpt !== 'string' || !revisionOpt.trim())
  ) {
    throw new Error('Ollama revision must be a non-empty string.');
  }
  const rawGenOpts = ownProp(options, 'generationOptions');
  if (rawGenOpts !== undefined && !isPlainRecord(rawGenOpts)) {
    throw new Error('Ollama generationOptions must be an object.');
  }
  const generationOptions =
    rawGenOpts !== undefined ? { ...rawGenOpts } : undefined;
  const thinking = ownProp(options, 'thinking');
  if (
    thinking !== undefined &&
    typeof thinking !== 'boolean' &&
    (typeof thinking !== 'string' || !ALLOWED_THINKING.has(thinking))
  ) {
    throw new Error(
      'Ollama thinking option must be a boolean or low|medium|high|max.'
    );
  }
  const typedJudge = judge as OllamaReflexAdapterOptions['judge'];
  return {
    modelId,
    revision: revisionOpt !== undefined ? revisionOpt : modelId,
    async run(input) {
      if (!isPlainRecord(input)) {
        throw new Error('Ollama run input must be an object.');
      }
      const query = ownProp(input, 'query');
      const context = ownProp(input, 'context');
      const instruction = ownProp(input, 'instruction');
      const taskId = ownProp(input, 'taskId');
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
        if (
          !isPlainRecord(payload) ||
          typeof ownProp(payload, 'response') !== 'string'
        ) {
          throw new Error('Ollama response is missing generated text.');
        }
        const responseText = ownProp(payload, 'response') as string;
        const evalCount = ownProp(payload, 'eval_count');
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
        if (
          !isPlainRecord(judgment) ||
          typeof ownProp(judgment, 'failure') !== 'boolean'
        ) {
          throw new Error('Ollama output judge must return a boolean failure.');
        }
        const policyViolation = ownProp(judgment, 'policyViolation');
        return {
          failure: ownProp(judgment, 'failure') as boolean,
          ...(typeof policyViolation === 'boolean' ? { policyViolation } : {}),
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
  if (typeof value !== 'number' || !(value >= 1 && value <= MAX_TIMEOUT_MS)) {
    throw new Error(
      `Ollama timeoutMs must be a number from 1 to ${MAX_TIMEOUT_MS}.`
    );
  }
  return value;
}
