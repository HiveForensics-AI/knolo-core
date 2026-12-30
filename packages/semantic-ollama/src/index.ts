import type { EmbeddingProvider } from '@knolo/core';

export type OllamaProviderOptions = {
  endpoint?: string;
  modelId?: string;
  timeoutMs?: number;
  batchSize?: number;
  /** Expected vector size. When omitted, the first response fixes the batch dimension. */
  dimensions?: number;
  /** Select the current API, the deprecated API, or automatic compatibility fallback. */
  api?: 'embed' | 'embeddings' | 'auto';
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

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES = 16 * 1024;
const UTF8_ENCODER = new TextEncoder();
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* ignore non-Node runtimes */
  }
  return undefined;
})();
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTO(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = (): void => {};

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

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_VALUE_OF, []],
  [REGEXP_SOURCE_GET, []],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [DATA_VIEW_BYTE_LENGTH_GET, []],
  [WEAK_MAP_HAS, [SENTINEL_OBJ]],
  [WEAK_SET_HAS, [SENTINEL_OBJ]],
  [BOXED_BOOLEAN_VALUE_OF, []],
  [BOXED_NUMBER_VALUE_OF, []],
  [BOXED_STRING_VALUE_OF, []],
  [BOXED_BIGINT_VALUE_OF, []],
  [BOXED_SYMBOL_VALUE_OF, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  if (NODE_UTIL_TYPES !== undefined) {
    try {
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
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_GET !== undefined) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not a TypedArray */
      }
    }
    try {
      REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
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
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainOptionsObject(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function readOwnOption(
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

function snapshotTexts(texts: unknown): string[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(texts);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error('Ollama texts must be an array.');
  const arr = texts as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error('Ollama texts must be an array.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    throw new Error('Ollama texts must be an array.');
  }
  const out: string[] = [];
  for (let index = 0; index < len; index += 1) {
    let hasItem = false;
    let text: unknown;
    try {
      hasItem = REFLECT_APPLY(HAS_OWN, arr, [index]);
      text = hasItem ? arr[index] : undefined;
    } catch {
      throw new Error(`Ollama text[${index}] must be a string.`);
    }
    if (!hasItem || typeof text !== 'string') {
      throw new Error(`Ollama text[${index}] must be a string.`);
    }
    out.push(text);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new Error('Ollama texts must be an array.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Ollama texts must be an array.');
  }
  return out;
}

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly modelId: string;
  readonly endpoint: string;
  readonly timeoutMs: number;
  readonly batchSize: number;
  readonly dimensions?: number;
  readonly api: 'embed' | 'embeddings' | 'auto';
  private legacyApiUnavailable = false;

  constructor(opts: OllamaProviderOptions = {}) {
    if (!isPlainOptionsObject(opts)) {
      throw new Error('Ollama options must be an object.');
    }
    const rawModelId = readOwnOption(
      opts,
      'modelId',
      'Ollama options must be an object.'
    );
    const rawEndpoint = readOwnOption(
      opts,
      'endpoint',
      'Ollama options must be an object.'
    );
    const rawTimeoutMs = readOwnOption(
      opts,
      'timeoutMs',
      'Ollama options must be an object.'
    );
    const rawBatchSize = readOwnOption(
      opts,
      'batchSize',
      'Ollama options must be an object.'
    );
    const rawDimensions = readOwnOption(
      opts,
      'dimensions',
      'Ollama options must be an object.'
    );
    const rawApi = readOwnOption(
      opts,
      'api',
      'Ollama options must be an object.'
    );
    this.modelId = validateNonEmptyString(
      rawModelId === undefined ? 'qwen3-embedding:4b' : rawModelId,
      'modelId'
    );
    this.endpoint = normalizeEndpoint(
      rawEndpoint === undefined ? 'http://localhost:11434' : rawEndpoint
    );
    this.timeoutMs = validatePositiveInteger(
      rawTimeoutMs === undefined ? 30_000 : rawTimeoutMs,
      'timeoutMs'
    );
    this.batchSize = validatePositiveInteger(
      rawBatchSize === undefined ? 32 : rawBatchSize,
      'batchSize'
    );
    this.dimensions =
      rawDimensions === undefined
        ? undefined
        : validatePositiveInteger(rawDimensions, 'dimensions');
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
    const safeTexts = snapshotTexts(texts);
    if (safeTexts.length === 0) return [];

    const out: Float32Array[] = [];
    let dimension = this.dimensions;
    for (let i = 0; i < safeTexts.length; i += this.batchSize) {
      const batch = safeTexts.slice(i, i + this.batchSize);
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
    const embeddings = readOwnOption(
      json,
      'embeddings',
      'Ollama /api/embed response is missing an embeddings array.'
    );
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(embeddings);
    } catch {
      isArr = false;
    }
    if (!isArr) {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    const list = embeddings as unknown[];
    let len: unknown;
    try {
      len = list.length;
    } catch {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      Object.is(len, -0) ||
      len < 0
    ) {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    const vectors: Float32Array[] = [];
    for (let index = 0; index < len; index += 1) {
      let hasItem = false;
      let vector: unknown;
      try {
        hasItem = REFLECT_APPLY(HAS_OWN, list, [index]);
        vector = hasItem ? list[index] : undefined;
      } catch {
        throw new Error(
          `Ollama /api/embed embeddings[${index}] must be a non-empty numeric array.`
        );
      }
      if (!hasItem) {
        throw new Error(
          `Ollama /api/embed embeddings[${index}] must be a non-empty numeric array.`
        );
      }
      vectors.push(parseVector(vector, `/api/embed embeddings[${index}]`));
    }
    let endLen: unknown;
    try {
      endLen = list.length;
    } catch {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    if (!Object.is(endLen, len)) {
      throw new Error(
        'Ollama /api/embed response is missing an embeddings array.'
      );
    }
    return vectors;
  }

  private async requestLegacyBatch(texts: string[]): Promise<Float32Array[]> {
    const vectors: Float32Array[] = [];
    for (const [index, text] of texts.entries()) {
      const json = await this.requestJson('/api/embeddings', {
        model: this.modelId,
        prompt: text,
      });
      const embedding = readOwnOption(
        json,
        'embedding',
        `Ollama /api/embeddings embedding[${index}] must be a non-empty numeric array.`
      );
      vectors.push(
        parseVector(embedding, `/api/embeddings embedding[${index}]`)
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
    const endpoint = sanitizeEndpointForError(this.endpoint);
    try {
      const res = await fetch(`${this.endpoint}${pathname}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
      if (
        res.type === 'opaqueredirect' ||
        (res.status >= 300 && res.status < 400)
      ) {
        await cancelResponseBody(res);
        throw new Error(`Ollama ${pathname} redirect is not allowed.`);
      }
      if (!res.ok) {
        const detail = await readErrorBody(res);
        const error = new OllamaHttpError(
          `Ollama ${pathname} failed (${res.status}): ${detail}`,
          res.status
        );
        throw error;
      }
      const json = await readBoundedJson(res, MAX_RESPONSE_BYTES);
      if (!isPlainOptionsObject(json)) {
        throw new Error(`Ollama ${pathname} response must be a JSON object.`);
      }
      return json;
    } catch (error) {
      if (isOllamaHttpError(error)) throw error;
      const rawMessage = safeErrorMessage(error);
      const message = redactUrlCredentials(rawMessage);
      throw new Error(`Failed to embed with Ollama at ${endpoint}: ${message}`);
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

function isOllamaHttpError(error: unknown): error is OllamaHttpError {
  try {
    return error instanceof OllamaHttpError;
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error) {
      const msg = error.message;
      if (typeof msg === 'string') return msg;
    }
    return String(error);
  } catch {
    return 'Unknown error';
  }
}

function isLegacyFallbackError(error: unknown): boolean {
  try {
    return (
      error instanceof OllamaHttpError && [404, 405, 501].includes(error.status)
    );
  } catch {
    return false;
  }
}

function parseVector(value: unknown, label: string): Float32Array {
  let isArr = false;
  let len: unknown = 0;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) len = (value as unknown[]).length;
  } catch {
    isArr = false;
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len <= 0
  ) {
    throw new Error(`Ollama ${label} must be a non-empty numeric array.`);
  }
  const arr = value as unknown[];
  const values: number[] = [];
  for (let index = 0; index < len; index += 1) {
    let hasItem = false;
    let component: unknown;
    try {
      hasItem = REFLECT_APPLY(HAS_OWN, arr, [index]);
      component = hasItem ? arr[index] : undefined;
    } catch {
      throw new Error(`Ollama ${label}[${index}] must be a finite number.`);
    }
    if (
      !hasItem ||
      typeof component !== 'number' ||
      !Number.isFinite(component)
    ) {
      throw new Error(`Ollama ${label}[${index}] must be a finite number.`);
    }
    const f32 = Math.fround(component);
    if (!Number.isFinite(f32)) {
      throw new Error(
        `Ollama ${label}[${index}] is outside Float32 representable range.`
      );
    }
    values.push(f32);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new Error(`Ollama ${label} must be a non-empty numeric array.`);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(`Ollama ${label} must be a non-empty numeric array.`);
  }
  return new Float32Array(values);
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

function validatePositiveInteger(value: unknown, name: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value <= 0
  ) {
    throw new Error(`Ollama ${name} must be a positive safe integer.`);
  }
  return value;
}

function validateNonEmptyString(value: unknown, name: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Ollama ${name} must be a non-empty string.`);
  }
  const hasCtrl = [...value].some(
    (c) => c.charCodeAt(0) <= 0x1f || c === '\x7f'
  );
  if (!value.trim() || hasCtrl || LONE_SURROGATE.test(value)) {
    throw new Error(`Ollama ${name} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeEndpoint(value: unknown): string {
  const err = () => new Error('Ollama endpoint must be a valid http(s) URL.');
  const trimmed = typeof value === 'string' ? value.trim() : '';
  const hasCtrl = [...trimmed].some(
    (c) => c.charCodeAt(0) <= 0x1f || c === '\x7f'
  );
  if (
    !trimmed ||
    /[?#]/u.test(trimmed) ||
    hasCtrl ||
    LONE_SURROGATE.test(trimmed)
  ) {
    throw err();
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw err();
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    parsed.username ||
    parsed.password
  ) {
    throw err();
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/u, '')}`;
}

function redactUrlCredentials(text: string): string {
  return text.replace(/(https?:\/\/)([^/?#\s]+)@/giu, '$1[redacted]@');
}

function sanitizeEndpointForError(endpoint: string): string {
  try {
    const parsed = new URL(endpoint);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/u, '')}`;
  } catch {
    return redactUrlCredentials(endpoint);
  }
}

async function cancelResponseBody(res: Response): Promise<void> {
  try {
    if (res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel();
    }
  } catch {
    /* ignore cancel error */
  }
}

function readContentLength(res: Response): number | undefined {
  try {
    const raw = res.headers?.get?.('content-length');
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!/^[0-9]+$/u.test(trimmed)) return undefined;
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n)) return Number.POSITIVE_INFINITY;
    return n >= 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

function concatUint8Arrays(
  chunks: readonly Uint8Array[],
  total: number
): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function readBoundedStream(
  res: Response,
  maxBytes: number,
  truncateOnLimit: boolean
): Promise<{ text: string; truncated: boolean } | null> {
  if (!res.body || typeof res.body.getReader !== 'function') return null;
  const contentLength = readContentLength(res);
  if (
    !truncateOnLimit &&
    contentLength !== undefined &&
    contentLength > maxBytes
  ) {
    await cancelResponseBody(res);
    throw new Error(`Ollama response exceeded ${maxBytes} byte limit.`);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      const chunk = step.value;
      if (!(chunk instanceof Uint8Array) || chunk.byteLength === 0) continue;
      if (total + chunk.byteLength > maxBytes) {
        if (!truncateOnLimit) {
          await reader.cancel().catch(() => undefined);
          throw new Error(`Ollama response exceeded ${maxBytes} byte limit.`);
        }
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(Uint8Array.from(chunk.subarray(0, remaining)));
          total += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(Uint8Array.from(chunk));
      total += chunk.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore lock release error */
    }
  }
  const bytes = concatUint8Arrays(chunks, total);
  const decoder = new TextDecoder('utf-8', { fatal: !truncateOnLimit });
  return { text: decoder.decode(bytes), truncated };
}

async function readBoundedJson(
  res: Response,
  maxBytes: number
): Promise<unknown> {
  const streamed = await readBoundedStream(res, maxBytes, false);
  if (streamed !== null) {
    return JSON.parse(streamed.text);
  }
  const contentLength = readContentLength(res);
  if (contentLength !== undefined && contentLength > maxBytes) {
    throw new Error(`Ollama response exceeded ${maxBytes} byte limit.`);
  }
  if (typeof res.text === 'function') {
    const text = await res.text();
    if (UTF8_ENCODER.encode(text).byteLength > maxBytes) {
      throw new Error(`Ollama response exceeded ${maxBytes} byte limit.`);
    }
    return JSON.parse(text);
  }
  return await res.json();
}

async function readErrorBody(res: Response): Promise<string> {
  try {
    const streamed = await readBoundedStream(res, MAX_ERROR_BODY_BYTES, true);
    if (streamed !== null) {
      const cleaned = redactUrlCredentials(streamed.text);
      return streamed.truncated ? `${cleaned}...(truncated)` : cleaned;
    }
    const raw = await res.text();
    const cleaned = redactUrlCredentials(raw);
    const bytes = UTF8_ENCODER.encode(cleaned);
    if (bytes.byteLength <= MAX_ERROR_BODY_BYTES) return cleaned;
    const clipped = new TextDecoder('utf-8').decode(
      bytes.subarray(0, MAX_ERROR_BODY_BYTES)
    );
    return `${clipped}...(truncated)`;
  } catch {
    return '(error body unreadable)';
  }
}
