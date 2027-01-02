import { Buffer } from 'node:buffer';
import type { KnoloSearchResult } from './index.js';

export type KnoloSearchJson =
  | { ok: true; json: string; bytes: number; omittedHits: number }
  | { ok: false; minimumBytes: number };

const invalidResult = 'Expected a stable search result from the service.';

function readEnvelope(result: KnoloSearchResult): KnoloSearchResult {
  try {
    const { version, hits, receipts } = result;
    if (version === 1 && Array.isArray(hits) && Array.isArray(receipts)) {
      return { version, hits, receipts };
    }
  } catch {
    // Reading a field may throw. Report the same error as a missing field.
  }
  throw new TypeError(invalidResult);
}

/**
 * Fit a service search result into a host's compact JSON body budget.
 * A missing or unreadable version-1 envelope raises TypeError.
 * Keep all receipt references and the top hit of every matching image.
 * The host can signal omissions separately, e.g. in response headers.
 */
export function fitSearchJson(
  result: KnoloSearchResult,
  maxBytes: number
): KnoloSearchJson {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    Object.is(maxBytes, -0)
  ) {
    throw new RangeError(
      'maxBytes must be a nonnegative safe integer excluding -0.'
    );
  }

  const { version, hits, receipts } = readEnvelope(result);
  const encode = (items: typeof hits) =>
    JSON.stringify({ version, hits: items, receipts });
  let bytes = Buffer.byteLength(encode([]));
  const byImage = new Map<string, number[]>();
  for (const [index, hit] of hits.entries()) {
    const group = byImage.get(hit.imageId);
    if (group) group.push(index);
    else byImage.set(hit.imageId, [index]);
  }

  const kept = new Set<number>();
  let active = [...byImage.values()];
  for (let rank = 0; active.length; rank++) {
    const next: number[][] = [];
    for (const group of active) {
      const index = group[rank];
      // A compact array adds only a comma between complete JSON entries.
      const cost =
        Buffer.byteLength(JSON.stringify(hits[index])) + (kept.size ? 1 : 0);
      // Count all first hits even on overflow to report the exact floor.
      // A later miss closes only this image, preserving a ranked prefix.
      if (rank > 0 && bytes + cost > maxBytes) continue;
      kept.add(index);
      bytes += cost;
      if (group.length > rank + 1) next.push(group);
    }
    if (bytes >= maxBytes) break;
    active = next;
  }
  if (bytes > maxBytes) return { ok: false, minimumBytes: bytes };

  const json = encode(hits.filter((_, index) => kept.has(index)));
  if (Buffer.byteLength(json) !== bytes) {
    throw new TypeError(invalidResult);
  }
  return { ok: true, json, bytes, omittedHits: hits.length - kept.size };
}
