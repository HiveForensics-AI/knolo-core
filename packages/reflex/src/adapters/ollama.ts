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

const ALLOWED_THINKING_LEVELS = new Set(['low', 'medium', 'high', 'max']);

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) {
        return true;
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function normalizeEndpoint(value: unknown): string {
  const raw = value === undefined ? 'http://localhost:11434' : value;
  if (
    typeof raw !== 'string' ||
    !/^https?:\/\/(?!\/)/iu.test(raw) ||
    /[\u0000-\u0020\u007F-\u009F]|\s/u.test(raw) ||
    raw.includes('\\') ||
    raw.includes('?') ||
    raw.includes('#') ||
    /^https?:\/\/[^/?#]*@/iu.test(raw) ||
    hasLoneSurrogate(raw)
  ) {
    throw new Error(
      'Ollama endpoint must be a valid http(s) URL without credentials, query, or fragment.'
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      'Ollama endpoint must be a valid http(s) URL without credentials, query, or fragment.'
    );
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      'Ollama endpoint must be a valid http(s) URL without credentials, query, or fragment.'
    );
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
  const generationOptionsOpt = ownProp(options, 'generationOptions');
  if (
    generationOptionsOpt !== undefined &&
    !isPlainRecord(generationOptionsOpt)
  ) {
    throw new Error('Ollama generationOptions must be an object.');
  }
  const generationOptions = generationOptionsOpt
    ? { ...generationOptionsOpt }
    : undefined;
  const thinkingOpt = ownProp(options, 'thinking');
  if (
    thinkingOpt !== undefined &&
    typeof thinkingOpt !== 'boolean' &&
    (typeof thinkingOpt !== 'string' ||
      !ALLOWED_THINKING_LEVELS.has(thinkingOpt))
  ) {
    throw new Error(
      "Ollama thinking must be a boolean or one of 'low', 'medium', 'high', 'max'."
    );
  }
  const thinking = thinkingOpt as
    OllamaReflexAdapterOptions['thinking'] | undefined;
  const typedJudge = judge as OllamaReflexAdapterOptions['judge'];
  return {
    modelId,
    revision: revisionOpt ?? modelId,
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
        if (!response || typeof response !== 'object') {
          throw new Error('Ollama fetchImpl returned an invalid response.');
        }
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
        const judgment: unknown = typedJudge(responseText, {
          taskId: input.taskId,
          query: input.query,
          context: input.context,
        });
        if (!isPlainRecord(judgment)) {
          throw new Error(
            'Ollama output judge must return an object with a boolean failure field.'
          );
        }
        const failure = ownProp(judgment, 'failure');
        if (typeof failure !== 'boolean') {
          throw new Error(
            'Ollama output judge must return an own boolean failure field.'
          );
        }
        const policyViolation = ownProp(judgment, 'policyViolation');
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
