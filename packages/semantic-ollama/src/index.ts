import type { EmbeddingProvider } from '@knolo/core';

export type OllamaProviderOptions = {
  endpoint?: string;
  modelId?: string;
  timeoutMs?: number;
  batchSize?: number;
  /** Expected vector size. When omitted, the first successful non-empty call fixes it for this provider. */
  dimensions?: number;
  /** Select the current API, the deprecated API, or automatic compatibility fallback. */
  api?: 'embed' | 'embeddings' | 'auto';
};

const OBJECT_PROTO = Object.prototype;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
  try { DATE_GET_TIME.call(value); return false; } catch {}
  try { REGEXP_EXEC.call(value, ''); return false; } catch {}
  if (MAP_SIZE) { try { MAP_SIZE.call(value); return false; } catch {} }
  if (SET_SIZE) { try { SET_SIZE.call(value); return false; } catch {} }
  if (ARRAY_BUFFER_BYTE_LENGTH) { try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return false; } catch {} }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) { try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return false; } catch {} }
  try { WEAK_MAP_HAS.call(value, value); return false; } catch {}
  try { WEAK_SET_HAS.call(value, value); return false; } catch {}
  try { PROMISE_THEN.call(value); return false; } catch {}
  return true;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const MAX_TIMEOUT_MS = 2_147_483_647;

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function normalizeProviderEndpoint(raw: unknown): string {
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

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly modelId: string;
  readonly endpoint: string;
  readonly timeoutMs: number;
  readonly batchSize: number;
  readonly dimensions?: number;
  readonly api: 'embed' | 'embeddings' | 'auto';
  private legacyApiUnavailable = false;
  private inferredDimension?: number;

  constructor(opts: OllamaProviderOptions = {}) {
    if (!isPlainRecord(opts)) {
      throw new Error('Ollama provider options must be a plain object.');
    }
    const rawModelId = ownField(opts, 'modelId');
    const modelId = rawModelId === undefined ? 'qwen3-embedding:4b' : rawModelId;
    if (typeof modelId !== 'string' || !modelId.trim()) {
      throw new Error('Ollama modelId must be a non-empty string.');
    }
    this.modelId = modelId;
    const rawEndpoint = ownField(opts, 'endpoint');
    this.endpoint = normalizeProviderEndpoint(
      rawEndpoint === undefined ? 'http://localhost:11434' : rawEndpoint
    );
    const rawTimeout = ownField(opts, 'timeoutMs');
    const timeoutMs = rawTimeout === undefined ? 30_000 : rawTimeout;
    if (
      typeof timeoutMs !== 'number' ||
      !Number.isSafeInteger(timeoutMs) ||
      Object.is(timeoutMs, -0) ||
      timeoutMs < 1 ||
      timeoutMs > MAX_TIMEOUT_MS
    ) {
      throw new Error(
        `Ollama timeoutMs must be a positive safe integer up to ${MAX_TIMEOUT_MS}.`
      );
    }
    this.timeoutMs = timeoutMs;
    const rawBatchSize = ownField(opts, 'batchSize');
    this.batchSize = validatePositiveInteger(
      (rawBatchSize === undefined ? 32 : rawBatchSize) as number,
      'batchSize'
    );
    const rawDimensions = ownField(opts, 'dimensions');
    this.dimensions =
      rawDimensions === undefined
        ? undefined
        : validatePositiveInteger(rawDimensions as number, 'dimensions');
    const rawApi = ownField(opts, 'api');
    const api = rawApi === undefined ? 'auto' : rawApi;
    if (api !== 'embed' && api !== 'embeddings' && api !== 'auto') {
      throw new Error(`Ollama api must be embed, embeddings, or auto.`);
    }
    this.api = api;
  }

  async embedQuery(text: string): Promise<Float32Array> {
    const [vec] = await this.embedTexts([text]);
    if (!vec) throw new Error('Ollama returned no embedding for the query.');
    return vec;
  }

  async embedTexts(texts: string[]): Promise<Float32Array[]> {
    if (!Array.isArray(texts))
      throw new Error('Ollama texts must be an array.');
    for (const [index, text] of texts.entries()) {
      if (typeof text !== 'string')
        throw new Error(`Ollama text[${index}] must be a string.`);
    }
    if (texts.length === 0) return [];

    const out: Float32Array[] = [];
    let dimension = this.dimensions ?? this.inferredDimension;
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      const vectors = await this.requestBatch(batch);
      if (vectors.length !== batch.length) {
        throw new Error(
          `Ollama embedding count mismatch: expected ${batch.length}, got ${vectors.length}.`
        );
      }
      for (const [index, vector] of vectors.entries()) {
        dimension = validateVector(vector, dimension, i + index);
        out.push(vector);
      }
    }
    // Commit only after every batch succeeds. Another invocation may have
    // finished while this one awaited the server, so recheck the current
    // dimension before releasing any vectors to the caller.
    if (this.dimensions === undefined) {
      this.inferredDimension = validateVector(
        out[0],
        this.inferredDimension,
        0
      );
    }
    return out;
  }

  private async requestBatch(texts: string[]): Promise<Float32Array[]> {
    if (this.api === 'embeddings' || this.legacyApiUnavailable) {
      return this.requestLegacyBatch(texts);
    }

    try {
      return await this.requestEmbedBatch(texts);
    } catch (error) {
      if (this.api !== 'auto' || !isLegacyFallbackError(error)) throw error;
      this.legacyApiUnavailable = true;
      return this.requestLegacyBatch(texts);
    }
  }

  private async requestEmbedBatch(texts: string[]): Promise<Float32Array[]> {
    const json = await this.requestJson('/api/embed', {
      model: this.modelId,
      input: texts,
    });
    if (!Array.isArray(json.embeddings)) {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    return json.embeddings.map((vector, index) =>
      parseVector(vector, `/api/embed embeddings[${index}]`)
    );
  }

  private async requestLegacyBatch(texts: string[]): Promise<Float32Array[]> {
    const vectors: Float32Array[] = [];
    for (const [index, text] of texts.entries()) {
      const json = await this.requestJson('/api/embeddings', {
        model: this.modelId,
        prompt: text,
      });
      vectors.push(
        parseVector(json.embedding, `/api/embeddings embedding[${index}]`)
      );
    }
    return vectors;
  }

  private async requestJson(
    pathname: string,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.endpoint}${pathname}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const error = new OllamaHttpError(
          `Ollama ${pathname} failed (${res.status}): ${await res.text()}`,
          res.status
        );
        throw error;
      }
      const json = await res.json();
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        throw new Error(`Ollama ${pathname} response must be a JSON object.`);
      }
      return json as Record<string, unknown>;
    } catch (error) {
      if (error instanceof OllamaHttpError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to embed with Ollama at ${this.endpoint}: ${message}`
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

class OllamaHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'OllamaHttpError';
    this.status = status;
  }
}

function isLegacyFallbackError(error: unknown): boolean {
  return (
    error instanceof OllamaHttpError && [404, 405, 501].includes(error.status)
  );
}

function parseVector(value: unknown, label: string): Float32Array {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Ollama ${label} must be a non-empty numeric array.`);
  }
  const vector = new Float32Array(value.length);
  for (const [index, component] of value.entries()) {
    if (typeof component !== 'number' || !Number.isFinite(component)) {
      throw new Error(`Ollama ${label}[${index}] must be a finite number.`);
    }
    vector[index] = component;
    if (!Number.isFinite(vector[index])) {
      throw new Error(
        `Ollama ${label}[${index}] is outside Float32 representable range.`
      );
    }
  }
  return vector;
}

function validateVector(
  vector: Float32Array,
  expected: number | undefined,
  index: number
): number {
  if (expected !== undefined && vector.length !== expected) {
    throw new Error(
      `Ollama embedding dimension mismatch at index ${index}: expected ${expected}, got ${vector.length}.`
    );
  }
  return expected ?? vector.length;
}

export { proposeCegWithOllama } from './ceg-producer.js';
export type { OllamaCegProposalRequest } from './ceg-producer.js';

function validatePositiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0 || Object.is(value, -0)) {
    throw new Error(`Ollama ${name} must be a positive safe integer.`);
  }
  return value;
}
