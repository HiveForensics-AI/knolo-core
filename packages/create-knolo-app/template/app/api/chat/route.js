import { existsSync } from 'node:fs';
import path from 'node:path';
import { query } from '@knolo/core';
import { mountPack } from '@knolo/core/node';

const MAX_MESSAGE_CHARS = 4096;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;

function isPlainBody(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function truncateSnippet(text, maxUnits = 220) {
  if (typeof text !== 'string') return '';
  if (
    typeof maxUnits !== 'number' ||
    !Number.isSafeInteger(maxUnits) ||
    maxUnits < 1
  ) {
    return '';
  }
  const normalized = text.replace(/\s+/g, ' ');
  if (normalized.length <= maxUnits) {
    return normalized;
  }
  const last = normalized.charCodeAt(maxUnits - 1);
  const next = normalized.charCodeAt(maxUnits);
  const end =
    last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
      ? maxUnits - 1
      : maxUnits;
  return normalized.slice(0, end);
}

export async function POST(request) {
  if (!request || typeof request.json !== 'function') {
    return Response.json({ error: 'Invalid request object' }, { status: 400 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }
  if (!isPlainBody(body)) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  const rawMessage = REFLECT_APPLY(HAS_OWN, body, ['message'])
    ? body.message
    : undefined;
  if (typeof rawMessage !== 'string') {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  if (rawMessage.includes('\0') || LONE_SURROGATE.test(rawMessage)) {
    return Response.json(
      { error: 'message contains invalid control characters or lone surrogates' },
      { status: 400 }
    );
  }
  const message = rawMessage.trim();
  if (!message) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return Response.json(
      { error: `message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters` },
      { status: 400 }
    );
  }

  const packPath = path.resolve(process.cwd(), 'dist/knowledge.knolo');
  if (!existsSync(packPath)) {
    return Response.json(
      {
        error:
          'Knowledge pack not found at dist/knowledge.knolo. Run "npm run knolo:build" and retry.',
      },
      { status: 400 }
    );
  }

  let kb;
  let hits;
  try {
    kb = await mountPack({ src: packPath });
    hits = query(kb, message, { topK: 4 }).map((hit) => ({
      title: kb.headings?.[hit.blockId] || hit.source || `Block ${hit.blockId}`,
      path: kb.docIds?.[hit.blockId] || hit.source,
      score: hit.score,
      snippet: truncateSnippet(hit.text, 220),
    }));
  } catch {
    return Response.json(
      { error: 'Failed to mount or query dist/knowledge.knolo' },
      { status: 500 }
    );
  }

  const answer =
    hits.length > 0
      ? `Based on your docs, here are the most relevant passages:\n\n${hits
          .map((hit, index) => `${index + 1}. ${hit.snippet}`)
          .join('\n')}`
      : 'I could not find relevant passages in /docs yet. Add docs and rebuild the pack.';

  return Response.json({ answer, hits });
}
