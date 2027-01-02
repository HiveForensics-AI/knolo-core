import { existsSync } from 'node:fs';
import path from 'node:path';
import { query } from '@knolo/core';
import { mountPack } from '@knolo/core/node';

const PACK_PATH = path.resolve(process.cwd(), 'dist/knowledge.knolo');

function truncateSnippet(text, maxUnits = 220) {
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

function isPlainBody(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export async function POST(request) {
  if (!request || typeof request.json !== 'function') {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }
  const body = await Promise.resolve()
    .then(() => request.json())
    .catch(() => ({}));
  const message =
    isPlainBody(body) &&
    Object.prototype.hasOwnProperty.call(body, 'message') &&
    typeof body.message === 'string'
      ? body.message.trim()
      : '';

  if (!message) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }

  if (!existsSync(PACK_PATH)) {
    return Response.json(
      {
        error:
          'Knowledge pack not found at dist/knowledge.knolo. Run "npm run knolo:build" and retry.',
      },
      { status: 400 }
    );
  }

  const kb = await mountPack({ src: PACK_PATH });
  const hits = query(kb, message, { topK: 4 }).map((hit) => ({
    title: kb.headings?.[hit.blockId] || hit.source || `Block ${hit.blockId}`,
    path: kb.docIds?.[hit.blockId] || hit.source,
    score: hit.score,
    snippet: truncateSnippet(hit.text, 220),
  }));

  const answer =
    hits.length > 0
      ? `Based on your docs, here are the most relevant passages:\n\n${hits
          .map((hit, index) => `${index + 1}. ${hit.snippet}`)
          .join('\n')}`
      : 'I could not find relevant passages in /docs yet. Add docs and rebuild the pack.';

  return Response.json({ answer, hits });
}
