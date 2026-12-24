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

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const message =
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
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
    snippet: truncateSnippet(relevantPart(hit.text, message, 220), 220),
  }));

  const answer =
    hits.length > 0
      ? `Based on your docs, here are the most relevant passages:\n\n${hits
          .map((hit, index) => `${index + 1}. ${hit.snippet}`)
          .join('\n')}`
      : 'I could not find relevant passages in /docs yet. Add docs and rebuild the pack.';

  return Response.json({ answer, hits });
}

// The pack has one block per file. Start at the part of the file with the most
// different words of the question, where a long word counts more than "the".
function relevantPart(text, question, maxUnits) {
  if (text.replace(/\s+/g, ' ').length <= maxUnits) return text;
  const wordsOf = (value) =>
    [...value.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((match) => ({
      word: match[0]
        .normalize('NFKD')
        .replace(/\p{M}+/gu, '')
        .toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
    }));
  const asked = new Set(wordsOf(question).map(({ word }) => word));
  const found = wordsOf(text).filter(({ word }) => asked.has(word));

  let best = { start: 0, end: 0, score: 0 };
  for (let i = 0; i < found.length; i++) {
    const { start } = found[i];
    const seen = new Set();
    let score = 0;
    let end = start;
    for (let j = i; j < found.length; j++) {
      const match = found[j];
      if (match.end - start > maxUnits) break;
      if (seen.has(match.word)) continue;
      seen.add(match.word);
      score += Math.min(match.word.length, 8);
      end = match.end;
    }
    // The same words from a later start: more room for the text behind them.
    const tighter = score === best.score && end === best.end;
    if (score > best.score || tighter) best = { start, end, score };
  }

  // Go back to the start of the line or sentence while the words still fit.
  const earliest = Math.max(0, best.end - maxUnits);
  const lead = text.slice(earliest, best.start);
  const sentence = [...lead.matchAll(/\n\s*|[.!?]\s+/g)].at(-1);
  if (sentence)
    return text.slice(earliest + sentence.index + sentence[0].length);
  return text.slice(earliest === 0 ? 0 : best.start);
}
