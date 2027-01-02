/**
 * Experimental local model adapter.
 * It returns proposal JSON. It does not validate, repair, or compile that JSON.
 * The caller passes the JSON to validateModelProposals in @knolo/core authoring.
 */

import { types as utilTypes } from 'node:util';

export type OllamaCegProposalRequest = {
  evidence: Array<{ id: string; text: string }>;
  schema: unknown;
  model?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
};

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const CTRL_OR_SPACE = /[\u0000-\u0020\u007F-\u009F]|\s/;
const MODEL_CTRL = /[\u0000-\u001F\u007F-\u009F]/;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const CLEARED_PROBES = new WeakSet<object>();

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;

function handlePromiseRejection(value: object): void {
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    // Ignore if receiver is not a native Promise.
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (utilTypes.isPromise(value)) {
      handlePromiseRejection(value);
      return true;
    }
    if (
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isNativeError(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_SET_HAS.call(CLEARED_PROBES, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (WEAK_REF_DEREF) {
      try {
        REFLECT_APPLY(WEAK_REF_DEREF, value, []);
        return true;
      } catch {
        /* not WeakRef */
      }
    }
    if (FINALIZATION_REGISTRY_UNREGISTER) {
      try {
        REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
        return true;
      } catch {
        /* not FinalizationRegistry */
      }
    }
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        /* not URL */
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        /* not URLSearchParams */
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  WEAK_SET_ADD.call(CLEARED_PROBES, value);
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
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

function hasDotSegment(rawPath: string): boolean {
  if (!rawPath) return false;
  for (const segment of rawPath.split('/')) {
    const normalized = segment.replace(/%2e/gi, '.');
    if (normalized === '.' || normalized === '..') return true;
  }
  return false;
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (ARRAY_IS_ARRAY(current)) {
        for (let i = 0; i < current.length; i += 1) {
          stack.push(current[i]);
        }
        continue;
      }
      if (REFLECT_APPLY(HAS_OWN, current, ['__proto__'])) return true;
      for (const key of Object.keys(current as Record<string, unknown>)) {
        stack.push((current as Record<string, unknown>)[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

function validateEndpoint(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL.');
  }
  if (MODEL_CTRL.test(raw) || LONE_SURROGATE.test(raw)) {
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL.');
  }
  const trimmed = raw.trim();
  if (!trimmed || CTRL_OR_SPACE.test(trimmed) || trimmed.includes('\\')) {
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL.');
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
      'Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.'
    );
  }
  const schemeSep = trimmed.indexOf('://');
  const afterScheme = trimmed.slice(schemeSep + 3);
  const slashIdx = afterScheme.indexOf('/');
  const rawPath = slashIdx === -1 ? '' : afterScheme.slice(slashIdx);
  if (hasDotSegment(rawPath) || /%2f|%5c/i.test(rawPath)) {
    throw new Error(
      'Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.'
    );
  }
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    throw new Error(
      'Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.'
    );
  }
  if (
    /[\u0000-\u001F\u007F-\u009F]/.test(decodedPath) ||
    LONE_SURROGATE.test(decodedPath) ||
    decodedPath.includes('\\') ||
    hasDotSegment(decodedPath)
  ) {
    throw new Error(
      'Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.'
    );
  }
  return trimmed.replace(/\/+$/u, '');
}

function serializeJsonField(value: unknown, label: string): string {
  if (value === undefined) {
    throw new Error(`Ollama CEG ${label} must be JSON-serializable.`);
  }
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error(`Ollama CEG ${label} must be JSON-serializable.`);
  }
  if (typeof serialized !== 'string') {
    throw new Error(`Ollama CEG ${label} must be JSON-serializable.`);
  }
  return serialized;
}

function snapshotEvidence(
  rawEvidence: unknown
): Array<{ id: string; text: string }> {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(rawEvidence);
  } catch {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  if (!isArr) {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  const arr = rawEvidence as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  const out: Array<{ id: string; text: string }> = [];
  try {
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, arr, [0]) ||
        !REFLECT_APPLY(HAS_OWN, arr, [len - 1]))
    ) {
      throw new Error('Ollama CEG evidence must not be sparse.');
    }
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(arr.length, len)) {
        throw new Error('Ollama CEG evidence mutated during read.');
      }
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new Error('Ollama CEG evidence must not be sparse.');
      }
      const item = arr[i];
      if (!Object.is(arr.length, len)) {
        throw new Error('Ollama CEG evidence mutated during read.');
      }
      if (!isPlainRecord(item)) {
        throw new Error('Ollama CEG evidence entries must be plain objects.');
      }
      const id = ownProp(
        item,
        'id',
        'Ollama CEG evidence entries must contain valid id and text strings.'
      );
      const text = ownProp(
        item,
        'text',
        'Ollama CEG evidence entries must contain valid id and text strings.'
      );
      if (
        typeof id !== 'string' ||
        !id.trim() ||
        LONE_SURROGATE.test(id) ||
        typeof text !== 'string' ||
        LONE_SURROGATE.test(text)
      ) {
        throw new Error(
          'Ollama CEG evidence entries must contain valid id and text strings.'
        );
      }
      out.push({ id, text });
    }
    if (!Object.is(arr.length, len)) {
      throw new Error('Ollama CEG evidence mutated during read.');
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('Ollama CEG evidence')
    ) {
      throw error;
    }
    throw new Error('Ollama CEG evidence must be an array.');
  }
  return out;
}

export async function proposeCegWithOllama(
  input: OllamaCegProposalRequest
): Promise<{ output: unknown; prompt: string }> {
  if (!isPlainRecord(input)) {
    throw new Error('Ollama CEG proposal request must be a plain object.');
  }
  const reqErr = 'Ollama CEG proposal request must be a plain object.';
  const evidence = snapshotEvidence(ownProp(input, 'evidence', reqErr));
  const rawEndpoint = ownProp(input, 'endpoint', reqErr);
  const endpoint = validateEndpoint(rawEndpoint ?? 'http://127.0.0.1:11434');
  const rawModel = ownProp(input, 'model', reqErr) ?? 'qwen3:4b';
  if (
    typeof rawModel !== 'string' ||
    !rawModel.trim() ||
    LONE_SURROGATE.test(rawModel) ||
    MODEL_CTRL.test(rawModel)
  ) {
    throw new Error('Ollama CEG model must be a non-empty string.');
  }
  const model = rawModel.trim();
  const schemaJson = serializeJsonField(
    ownProp(input, 'schema', reqErr),
    'schema'
  );
  const evidenceJson = serializeJsonField(evidence, 'evidence');
  const prompt = [
    'Return one JSON object. format must be ceg-model-proposals-1.',
    'Keys are format, model, concepts, relations, bindings, and aliases.',
    'Every relation and binding must include evidenceId and a quote copied from that evidence.',
    'Do not invent dates, authority, or missing referents.',
    'Do not wrap the JSON in markdown.',
    'Domain schema:',
    schemaJson,
    'Evidence:',
    evidenceJson,
  ].join('\n');
  const rawFetch = ownProp(input, 'fetchImpl', reqErr);
  const fetchImpl = rawFetch ?? fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Ollama CEG fetchImpl must be a function.');
  }
  const response = await fetchImpl(`${endpoint}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  let responseOk = false;
  let responseJsonFn: unknown;
  try {
    responseOk =
      Boolean(response) && typeof response === 'object' && response.ok === true;
    responseJsonFn = responseOk
      ? (response as { json?: unknown }).json
      : undefined;
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  if (!responseOk || typeof responseJsonFn !== 'function') {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  let body: unknown;
  try {
    body = await (responseJsonFn as () => Promise<unknown>).call(response);
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  const outErr = 'CEG_PRODUCER_OUTPUT_INVALID';
  const message = isPlainRecord(body)
    ? ownProp(body, 'message', outErr)
    : undefined;
  const content = isPlainRecord(message)
    ? ownProp(message, 'content', outErr)
    : undefined;
  if (typeof content !== 'string')
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  let output: unknown;
  try {
    output = JSON.parse(content);
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  if (!isPlainRecord(output) || hasOwnProtoKey(output)) {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  return { output, prompt };
}
