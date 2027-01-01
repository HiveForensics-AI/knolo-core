import { Buffer } from 'node:buffer';
import type { KnoloSearchResult } from './index.js';

export type KnoloSearchContext = {
  /** JSON array of { hit, imageId, excerpt }. hit indexes the original result.hits. */
  json: string;
  byteLength: number;
  /** In receipt order, including images with no hits. Kept outside the byte budget. */
  coverage: Array<{ imageId: string; available: number; included: number }>;
};

type Entry = { hit: number; json: string; cost: number };

/**
 * Present complete excerpts from one service result to a byte-limited host.
 * Maximize distinct image IDs before spending spare bytes on rank and extra hits.
 * Keep the original result locally for citation, authorization and receipt replay.
 */
export function packSearchContext(
  result: KnoloSearchResult,
  maxBytes: number
): KnoloSearchContext {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 2)
    throw new RangeError('maxBytes must fit at least [] (2 UTF-8 bytes).');
  let hits: KnoloSearchResult['hits'];
  let receipts: KnoloSearchResult['receipts'];
  try {
    // Read each field once. Getters and Array.isArray on a revoked proxy can throw.
    if (result?.version !== 1) throw new TypeError();
    hits = result.hits;
    receipts = result.receipts;
    if (!Array.isArray(hits) || !Array.isArray(receipts)) throw new TypeError();
  } catch {
    throw new TypeError('Expected a Knolo search result.');
  }

  const groups = new Map<
    string,
    {
      receipt: KnoloSearchResult['receipts'][number];
      entries: Entry[];
      minimum: number;
      available: number;
      included: number;
    }
  >();
  for (const receipt of receipts) {
    if (
      !receipt ||
      typeof receipt.imageId !== 'string' ||
      groups.has(receipt.imageId)
    )
      throw new TypeError('Expected one receipt per image.');
    groups.set(receipt.imageId, {
      receipt,
      entries: [],
      minimum: Infinity,
      available: 0,
      included: 0,
    });
  }
  for (let hit = 0; hit < hits.length; hit++) {
    const item = hits[hit];
    const imageId = item?.imageId;
    const excerpt = item?.excerpt;
    const group = groups.get(imageId);
    if (
      !group ||
      typeof excerpt !== 'string' ||
      item.receiptId !== group.receipt.receiptId ||
      item.stateRoot !== group.receipt.stateRoot ||
      item.planRoot !== group.receipt.planRoot ||
      item.resultRoot !== group.receipt.resultRoot ||
      item.match !== group.receipt.match
    )
      throw new TypeError('Expected a search hit with a matching receipt.');
    group.available++;
    const json = JSON.stringify({ hit, imageId, excerpt });
    // Count a comma per item. In a nonempty array the last comma pays for "]".
    const entry = { hit, json, cost: Buffer.byteLength(json) + 1 };
    if (entry.cost + 1 > maxBytes) continue;
    group.entries.push(entry);
    group.minimum = Math.min(group.minimum, entry.cost);
  }

  // Every represented image costs at least its cheapest entry. Buying these
  // minima in ascending order therefore covers as many images as possible.
  let free = maxBytes - 1;
  const eligible = [...groups.values()].filter((g) => g.entries.length);
  for (const group of [...eligible].sort((a, b) => a.minimum - b.minimum)) {
    if (group.minimum > free) break;
    free -= group.minimum;
    group.included = 1;
  }

  const selected = new Set<Entry>();
  const active = eligible.filter((g) => g.included);
  for (const group of active) {
    free += group.minimum;
    const first = group.entries.find((entry) => entry.cost <= free)!;
    selected.add(first);
    free -= first.cost;
  }
  // Offer each remaining image its next fitting excerpt before another round.
  let queues = active.map((group) => ({ group, next: 0 }));
  while (queues.length && free > 0) {
    queues = queues.filter((queue) => {
      const { group } = queue;
      while (queue.next < group.entries.length) {
        const entry = group.entries[queue.next++];
        if (selected.has(entry) || entry.cost > free) continue;
        selected.add(entry);
        free -= entry.cost;
        group.included++;
        return queue.next < group.entries.length;
      }
      return false;
    });
  }
  const ordered = [...selected].sort((a, b) => a.hit - b.hit);
  const json = '[' + ordered.map((entry) => entry.json).join(',') + ']';
  return {
    json,
    byteLength: Buffer.byteLength(json),
    coverage: [...groups].map(([imageId, { available, included }]) => ({
      imageId,
      available,
      included,
    })),
  };
}
