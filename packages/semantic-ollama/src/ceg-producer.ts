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

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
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
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  BigInt.prototype,
  Symbol.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
]);

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  ...(WEAK_REF_DEREF ? [[WEAK_REF_DEREF, []] as [Function, unknown[]]] : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? [
        [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]] as [
          Function,
          unknown[],
        ],
      ]
    : []),
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(OBJ_HAS_OWN, record, [key]) ? record[key] : undefined;
}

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

function validateEndpoint(raw: unknown): string {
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
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.');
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
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.');
  }
  return raw.replace(/\/+$/u, '');
}

function validateEvidence(raw: unknown): Array<{ id: string; text: string }> {
  if (!isArraySafe(raw)) {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  const normalized: Array<{ id: string; text: string }> = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(raw, i)) {
      throw new Error(`Ollama CEG evidence entry at index ${i} must be an object.`);
    }
    const item = raw[i];
    if (!isPlainRecord(item)) {
      throw new Error(`Ollama CEG evidence entry at index ${i} must be an object.`);
    }
    const id = ownProp(item, 'id');
    const text = ownProp(item, 'text');
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error(`Ollama CEG evidence entry at index ${i} must have a non-empty string id.`);
    }
    if (typeof text !== 'string') {
      throw new Error(`Ollama CEG evidence entry at index ${i} must have a string text.`);
    }
    normalized.push({ id, text });
  }
  return normalized;
}

export async function proposeCegWithOllama(input: OllamaCegProposalRequest): Promise<{ output: unknown; prompt: string }> {
  if (!isPlainRecord(input)) {
    throw new Error('Ollama CEG request must be an object.');
  }
  const evidence = validateEvidence(ownProp(input, 'evidence'));
  const endpointOpt = ownProp(input, 'endpoint');
  const endpoint = validateEndpoint(endpointOpt === undefined ? 'http://127.0.0.1:11434' : endpointOpt);
  const modelOpt = ownProp(input, 'model');
  const model = modelOpt === undefined ? 'qwen3:4b' : modelOpt;
  if (typeof model !== 'string' || !model.trim()) {
    throw new Error('Ollama CEG model must be a non-empty string.');
  }
  const schema = ownProp(input, 'schema');
  const prompt = [
    'Return one JSON object. format must be ceg-model-proposals-1.',
    'Keys are format, model, concepts, relations, bindings, and aliases.',
    'Every relation and binding must include evidenceId and a quote copied from that evidence.',
    'Do not invent dates, authority, or missing referents.',
    'Do not wrap the JSON in markdown.',
    'Domain schema:',
    JSON.stringify(schema),
    'Evidence:',
    JSON.stringify(evidence),
  ].join('\n');
  const fetchOpt = ownProp(input, 'fetchImpl');
  const fetchImpl = (fetchOpt === undefined ? fetch : fetchOpt) as typeof fetch;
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
  if (!response || typeof response !== 'object' || !response.ok) throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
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
  if (typeof content !== 'string') throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  let output: unknown;
  try {
    output = JSON.parse(content);
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  if (!isPlainRecord(output)) {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  return { output, prompt };
}
