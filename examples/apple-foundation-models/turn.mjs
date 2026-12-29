// One invocation, one host-owned mount and caller. Only a query or a
// selection crosses from the native process. The model cannot supply proof.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKnoloMcp, loadKnoloMcpConfigFile } from '@knolo/mcp';

const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

export async function openTurn(configPath, terms) {
  const required = terms === undefined ? [] : words(terms);
  if (
    terms !== undefined &&
    (!required.length || Buffer.byteLength(terms) > 128)
  ) {
    throw new Error('Provide up to 128 bytes of required keywords.');
  }
  const config = await loadKnoloMcpConfigFile(configPath);
  if (config.autoRebuild || config.mounts.length !== 1 || config.maxHits < 2) {
    throw new Error('Use one fixed mount and a search limit of at least two.');
  }
  const cap = Math.min(config.maxExcerptBytes, 512);
  const { service } = await createKnoloMcp({ ...config, maxExcerptBytes: cap });
  const caller = { agentId: config.agentId };
  if (config.sessionId !== undefined) caller.sessionId = config.sessionId;
  const imageId = config.mounts[0].id;
  const issued = new Map();
  let finished = false;
  let searches = 0;

  async function replay(hit) {
    await service.verifyReceipt(hit.receiptId);
    // Verification alone could replay a different, valid receipt placed
    // at this path. Bind the on-disk record to the hit we issued.
    const raw = await readFile(
      join(config.auditDir, hit.receiptId + '.json'),
      'utf8'
    );
    const receipt = JSON.parse(raw);
    if (
      receipt.receiptId !== hit.receiptId ||
      (hit.digest && receipt.recordDigest !== hit.digest)
    ) {
      throw new Error('Receipt changed.');
    }
    const { objectId, stateRoot, start, end } = hit;
    const slice = await service.get(
      { imageId, objectId, stateRoot, start, end },
      caller
    );
    if (
      slice.content !== hit.excerpt ||
      slice.start !== start ||
      slice.end !== end
    ) {
      throw new Error('Cannot reproduce the returned excerpt.');
    }
    return receipt.recordDigest;
  }

  // The pipe driver awaits each response before handling the next line.
  return async function exchange(request) {
    if (finished) throw new Error('Turn closed.');
    if (
      !request ||
      typeof request !== 'object' ||
      Object.keys(request).length !== 1
    ) {
      throw new Error('Expected one query or selection.');
    }
    if (Object.hasOwn(request, 'query')) {
      const { query } = request;
      if (
        typeof query !== 'string' ||
        !query.trim() ||
        Buffer.byteLength(query) > 256
      ) {
        throw new Error('Expected 1–256 bytes of search text.');
      }
      if (++searches > 4) throw new Error('Search budget exceeded.');
      const result = await service.search({ query, limit: 2 }, caller);
      const [hit] = result.hits;
      // "monthly refunds" can match two different sentences, each partly.
      if (!hit || hit.match !== 'all' || result.hits.length !== 1) {
        return { ticket: 0 };
      }
      // Keep even a shortened model query bound to the user's literal
      // terms. Reject possibly truncated excerpts (up to 3 UTF-8 tail bytes).
      const tokens = words(hit.excerpt);
      if (
        hit.end >= cap - 3 ||
        !required.every((word) => tokens.includes(word))
      ) {
        return { ticket: 0 };
      }
      const digest = await replay(hit);
      issued.set(searches, { ...hit, digest });
      return { ticket: searches, excerpt: hit.excerpt };
    }
    if (!Object.hasOwn(request, 'select')) throw new Error('Unknown request.');
    finished = true;
    if (request.select === 0) return { answer: null };
    const hit = issued.get(request.select);
    if (!hit) throw new Error('Selection was never issued in this turn.');
    // Recheck the on-disk pin and receipt after generation. The only text
    // rendered to the user comes from the original, authorized hit.
    const [pin] = await service.verify(imageId, caller);
    if (pin.stateRoot !== hit.stateRoot) throw new Error('Mount changed.');
    await replay(hit);
    const { receiptId, objectId, stateRoot, start, end, excerpt } = hit;
    return {
      answer: excerpt,
      citation: { imageId, objectId, stateRoot, start, end, receiptId },
    };
  };
}
