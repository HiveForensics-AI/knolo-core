/**
 * Experimental local model adapter.
 * It returns proposal JSON. It does not validate, repair, or compile that JSON.
 * The caller passes the JSON to validateModelProposals in @knolo/core authoring.
 */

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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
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
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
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

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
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
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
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
  if (
    typeof raw !== 'string' ||
    !raw.trim() ||
    CTRL_OR_SPACE.test(raw) ||
    LONE_SURROGATE.test(raw) ||
    raw.includes('\\')
  ) {
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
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
  const schemeSep = raw.indexOf('://');
  const afterScheme = raw.slice(schemeSep + 3);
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
  return raw.replace(/\/+$/u, '');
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
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new Error('Ollama CEG evidence must not be sparse.');
      }
      const item = arr[i];
      if (!isPlainRecord(item)) {
        throw new Error('Ollama CEG evidence entries must be plain objects.');
      }
      const id = ownProp(item, 'id');
      const text = ownProp(item, 'text');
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
    if (arr.length !== len) {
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
  const evidence = snapshotEvidence(ownProp(input, 'evidence'));
  const rawEndpoint = ownProp(input, 'endpoint');
  const endpoint = validateEndpoint(rawEndpoint ?? 'http://127.0.0.1:11434');
  const rawModel = ownProp(input, 'model');
  const model = rawModel ?? 'qwen3:4b';
  if (
    typeof model !== 'string' ||
    !model.trim() ||
    LONE_SURROGATE.test(model)
  ) {
    throw new Error('Ollama CEG model must be a non-empty string.');
  }
  const schemaJson = serializeJsonField(ownProp(input, 'schema'), 'schema');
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
  const rawFetch = ownProp(input, 'fetchImpl');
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
  if (
    !response ||
    typeof response !== 'object' ||
    !response.ok ||
    typeof response.json !== 'function'
  ) {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  const message = isPlainRecord(body) ? ownProp(body, 'message') : undefined;
  const content = isPlainRecord(message)
    ? ownProp(message, 'content')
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
