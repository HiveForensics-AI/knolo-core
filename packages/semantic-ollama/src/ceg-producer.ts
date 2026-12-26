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
  const trimmed = raw.trim();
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
    throw new Error('Ollama CEG endpoint must be a valid http(s) URL without credentials, query, or hash.');
  }
  return trimmed.replace(/\/+$/u, '');
}

export async function proposeCegWithOllama(input: OllamaCegProposalRequest): Promise<{ output: unknown; prompt: string }> {
  if (!Array.isArray(input.evidence)) {
    throw new Error('Ollama CEG evidence must be an array.');
  }
  const endpoint = validateEndpoint(input.endpoint ?? 'http://127.0.0.1:11434');
  const rawModel = input.model ?? 'qwen3:4b';
  if (typeof rawModel !== 'string' || !rawModel.trim()) {
    throw new Error('Ollama CEG model must be a non-empty string.');
  }
  const model = rawModel.trim();
  const prompt = [
    'Return one JSON object. format must be ceg-model-proposals-1.',
    'Keys are format, model, concepts, relations, bindings, and aliases.',
    'Every relation and binding must include evidenceId and a quote copied from that evidence.',
    'Do not invent dates, authority, or missing referents.',
    'Do not wrap the JSON in markdown.',
    'Domain schema:',
    JSON.stringify(input.schema),
    'Evidence:',
    JSON.stringify(input.evidence),
  ].join('\n');
  const fetchImpl = input.fetchImpl ?? fetch;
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
