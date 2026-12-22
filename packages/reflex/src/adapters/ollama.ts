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

const OBJECT_PROTO = Object.prototype;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try {
    DATE_GET_TIME.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {}
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  try {
    PROMISE_THEN.call(value);
    return true;
  } catch {}
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function normalizeEndpoint(value: unknown): string {
  const raw = value === undefined ? 'http://localhost:11434' : value;
  if (typeof raw !== 'string' || !raw.trim()) {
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
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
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
  const generationOptions = ownProp(options, 'generationOptions') as
    Record<string, unknown> | undefined;
  const thinking = ownProp(options, 'thinking') as
    OllamaReflexAdapterOptions['thinking'] | undefined;
  const typedJudge = judge as OllamaReflexAdapterOptions['judge'];
  return {
    modelId,
    revision: typeof revisionOpt === 'string' ? revisionOpt : modelId,
    async run(input) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = performance.now();
      try {
        const response = await fetchImpl(`${endpoint}/api/generate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: modelId,
            prompt: `${input.context}\n\n${input.instruction ? `${input.instruction}\n\n` : ''}User request:\n${input.query}`,
            stream: false,
            ...(generationOptions ? { options: generationOptions } : {}),
            ...(thinking !== undefined ? { think: thinking } : {}),
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          let detail = '';
          try {
            detail = await response.text();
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
        const responseText = payload.response as string;
        const evalCount = ownProp(payload, 'eval_count');
        const outputTokens =
          typeof evalCount === 'number' &&
          Number.isSafeInteger(evalCount) &&
          evalCount >= 0 &&
          !Object.is(evalCount, -0)
            ? evalCount
            : undefined;
        const judgment = typedJudge(responseText, {
          taskId: input.taskId,
          query: input.query,
          context: input.context,
        });
        return {
          ...judgment,
          output: responseText,
          outputTokens,
          latencyMs: performance.now() - started,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
          `Failed to run Ollama model at ${endpoint}: ${message}`
        );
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
