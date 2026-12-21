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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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
    !parsed.hostname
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
        const wrapped = new Error(
          `Failed to run Ollama model at ${endpoint}: ${formatErrorMessage(error)}`
        );
        (wrapped as Error & { cause?: unknown }).cause = error;
        throw wrapped;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    try {
      return error.message;
    } catch {
      return 'Error';
    }
  }
  try {
    return String(error);
  } catch {
    return 'Unknown error';
  }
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
