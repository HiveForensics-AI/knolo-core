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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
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
  if (!Array.isArray(raw)) {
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
