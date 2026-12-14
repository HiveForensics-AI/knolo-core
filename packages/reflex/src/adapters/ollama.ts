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

export function createOllamaReflexAdapterV1(
  options: OllamaReflexAdapterOptions
): ReflexModelAdapterV1 {
  if (!options.modelId.trim()) throw new Error('Ollama model ID is required.');
  if (typeof options.judge !== 'function')
    throw new Error('An output judge is required for evaluation.');
  const endpoint = (options.endpoint ?? 'http://localhost:11434').replace(
    /\/$/u,
    ''
  );
  const timeoutMs = validateTimeoutMs(options.timeoutMs ?? 120_000);
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    modelId: options.modelId,
    revision: options.revision ?? options.modelId,
    async run(input) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = performance.now();
      try {
        const response = await fetchImpl(`${endpoint}/api/generate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: options.modelId,
            prompt: `${input.context}\n\n${input.instruction ? `${input.instruction}\n\n` : ''}User request:\n${input.query}`,
            stream: false,
            ...(options.generationOptions
              ? { options: options.generationOptions }
              : {}),
            ...(options.thinking !== undefined
              ? { think: options.thinking }
              : {}),
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            `Ollama generation failed (${response.status}): ${await response.text()}`
          );
        }
        const payload = (await response.json()) as {
          response?: unknown;
          eval_count?: unknown;
        };
        if (typeof payload.response !== 'string')
          throw new Error('Ollama response is missing generated text.');
        const judgment = options.judge(payload.response, {
          taskId: input.taskId,
          query: input.query,
          context: input.context,
        });
        return {
          ...judgment,
          output: payload.response,
          outputTokens:
            typeof payload.eval_count === 'number'
              ? payload.eval_count
              : undefined,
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
