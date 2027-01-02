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

function validateEndpoint(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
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
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.');
  }
  return raw.replace(/\/+$/u, '');
}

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

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try { DATE_GET_TIME.call(value); return true; } catch {}
  try { REGEXP_EXEC.call(value, ''); return true; } catch {}
  if (MAP_SIZE) { try { MAP_SIZE.call(value); return true; } catch {} }
  if (SET_SIZE) { try { SET_SIZE.call(value); return true; } catch {} }
  if (ARRAY_BUFFER_BYTE_LENGTH) { try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) { try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch {}
  try { WEAK_SET_HAS.call(value, value); return true; } catch {}
  try { PROMISE_THEN.call(value); return true; } catch {}
  return false;
}

const HAS_OWN = Object.prototype.hasOwnProperty;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

export async function proposeCegWithOllama(input: OllamaCegProposalRequest): Promise<{ output: unknown; prompt: string }> {
  if (!isPlainObject(input)) {
    throw new Error('Ollama CEG request input must be a plain object.');
  }
  const evidence = ownField(input, 'evidence');
  if (!Array.isArray(evidence)) {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  const rawEndpoint = ownField(input, 'endpoint');
  const endpoint = validateEndpoint(rawEndpoint === undefined ? 'http://127.0.0.1:11434' : rawEndpoint);
  const rawModel = ownField(input, 'model');
  const model = rawModel === undefined ? 'qwen3:4b' : rawModel;
  if (typeof model !== 'string' || !model.trim()) {
    throw new Error('Ollama CEG model must be a non-empty string.');
  }
  const rawSchema = ownField(input, 'schema');
  const rawFetch = ownField(input, 'fetchImpl');
  const fetchImpl = (rawFetch === undefined ? fetch : rawFetch) as typeof fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Ollama CEG fetchImpl must be a function.');
  }
  const prompt = [
    'Return one JSON object. format must be ceg-model-proposals-1.',
    'Keys are format, model, concepts, relations, bindings, and aliases.',
    'Every relation and binding must include evidenceId and a quote copied from that evidence.',
    'Do not invent dates, authority, or missing referents.',
    'Do not wrap the JSON in markdown.',
    'Domain schema:',
    JSON.stringify(rawSchema),
    'Evidence:',
    JSON.stringify(evidence),
  ].join('\n');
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
  if (!response.ok) throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  const message =
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.prototype.hasOwnProperty.call(body, 'message')
      ? (body as { message?: unknown }).message
      : undefined;
  const content =
    message &&
    typeof message === 'object' &&
    !Array.isArray(message) &&
    Object.prototype.hasOwnProperty.call(message, 'content')
      ? (message as { content?: unknown }).content
      : undefined;
  if (typeof content !== 'string') throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  let output: unknown;
  try {
    output = JSON.parse(content);
  } catch {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    throw new Error('CEG_PRODUCER_OUTPUT_INVALID');
  }
  return { output, prompt };
}
