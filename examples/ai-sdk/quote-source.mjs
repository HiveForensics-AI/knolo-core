import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { knoloTools, loadKnoloAiSdkConfigFile } from '@knolo/ai-sdk';
import {
  KNOLO_RECEIPT_BUNDLE_VERSION,
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
} from '@knolo/core';
import { citeReceiptBundle } from '@knolo/tools';

const utf8 = new TextDecoder('utf-8', { fatal: true });
const bundleLimit = 16 * 1024 * 1024;

async function readLocal(path, limit) {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) {
      throw new Error('Expected a regular file within the configured limit.');
    }
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        offset,
        bytes.length - offset
      );
      if (!bytesRead) throw new Error('File size changed.');
      offset += bytesRead;
    }
    if ((await file.stat()).size !== stat.size) {
      throw new Error('File size changed.');
    }
    return bytes;
  } finally {
    await file.close();
  }
}

async function openHost(configPath, imageId) {
  const config = await loadKnoloAiSdkConfigFile(configPath);
  const mount = config.mounts.find((entry) => entry.id === imageId);
  if (!mount?.agents.includes(config.agentId)) {
    throw new Error('Mount unavailable.');
  }
  return { config, mount, tools: await knoloTools(config) };
}

// A receipt records a search excerpt. Check the chosen subrange separately,
// including the read permission, both before sending it and on chat restore.
async function checkQuote({ config, mount, tools }, bundle, raw, span) {
  const image = await readLocal(mount.path, config.maxImageBytes);
  const { answer, report } = citeReceiptBundle(bundle, image, raw);
  const { objectId, start, end, quote } = span;
  const { receipt } = bundle;
  if (
    report.type !== OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION ||
    report.decision !== 'allow' ||
    report.principal !== mount.principal ||
    report.byteSha256 !== mount.sha256 ||
    report.stateRoot !== mount.stateRoot ||
    receipt.imageId !== mount.id ||
    receipt.caller?.agentId !== config.agentId ||
    receipt.match !== 'all' ||
    !receipt.returned.some(
      (row) => row.objectId === objectId && row.start <= start && end <= row.end
    )
  ) {
    throw new Error('The receipt does not cover this quote on this mount.');
  }
  const read = await tools.knolo_get.execute(
    { imageId: mount.id, objectId, stateRoot: mount.stateRoot, start, end },
    { toolCallId: randomUUID(), messages: [] }
  );
  if (
    read.content !== quote ||
    read.start !== start ||
    read.end !== end ||
    Buffer.byteLength(quote) !== end - start
  ) {
    throw new Error('Source bytes differ from the proposed quote.');
  }
  return answer;
}

export async function replayKnoloQuote({ configPath, imageId, source, raw }) {
  if (source?.type !== 'source-document' || !source.providerMetadata?.knolo) {
    throw new Error('Expected a Knolo document source.');
  }
  if (!(raw instanceof Uint8Array) || raw.length > bundleLimit) {
    throw new Error('Expected receipt bundle bytes within the size limit.');
  }
  const data = structuredClone(source.providerMetadata.knolo);
  const bytes = Buffer.from(raw);
  const bundle = JSON.parse(utf8.decode(bytes));
  const host = await openHost(configPath, imageId);
  const citation = await checkQuote(host, bundle, bytes, data);
  if (!isDeepStrictEqual(citation, data.citation)) {
    throw new Error('Saved citation differs from the archived bundle.');
  }
  return data.quote;
}

// Only the server supplies config, mount and archive. A model may choose a
// candidate and propose a quote. It never supplies a path, byte range or pin.
export async function knoloQuoteSource({
  configPath,
  imageId,
  query,
  choose,
  archive,
}) {
  const host = await openHost(configPath, imageId);
  const { config, tools, mount } = host;
  const options = { toolCallId: randomUUID(), messages: [] };
  const { hits, receipts } = await tools.knolo_search.execute(
    { query, imageIds: [imageId] },
    options
  );

  // This host requires every kept term. Neither OR nor fallback results qualify.
  if (!hits.length || receipts[0].match !== 'all') return null;
  const { receiptId } = receipts[0];
  // Capture the record before a slow choice can outlive audit retention.
  const record = await readLocal(
    join(config.auditDir, `${receiptId}.json`),
    bundleLimit
  );
  const receipt = JSON.parse(utf8.decode(record));
  const candidates = new Map(hits.map((hit) => [randomUUID(), hit]));
  const selection = await choose(
    Array.from(candidates, ([id, hit]) => ({ id, excerpt: hit.excerpt }))
  );
  if (selection === null) return null;
  const id = selection?.id;
  const hit = candidates.get(id);
  const quote = selection?.quote;
  if (!hit || typeof quote !== 'string' || !quote.trim()) {
    throw new Error('Expected a current candidate and a nonempty quote.');
  }

  const { objectId, excerpt } = hit;
  const offset = excerpt.indexOf(quote);
  if (offset < 0 || excerpt.lastIndexOf(quote) !== offset) {
    throw new Error('Quote must occur exactly once in the selected excerpt.');
  }
  const start = hit.start + Buffer.byteLength(excerpt.slice(0, offset));
  const end = start + Buffer.byteLength(quote);
  const span = { quote, objectId, start, end };

  // Replay the unredacted bundle locally. Its bytes stay in the host archive.
  const policy = JSON.parse(
    utf8.decode(await readLocal(mount.policyPath, bundleLimit))
  );
  const bundle = {
    version: KNOLO_RECEIPT_BUNDLE_VERSION,
    type: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
    pack: { byteSha256: mount.sha256, stateRoot: mount.stateRoot },
    principal: mount.principal,
    policy,
    redacted: null,
    receipt,
  };
  const raw = Buffer.from(`${JSON.stringify(bundle, null, 2)}\n`);
  if (raw.length > bundleLimit) throw new Error('Receipt bundle too large.');
  const citation = await checkQuote(host, bundle, raw, span);
  if (
    receipt.receiptId !== hit.receiptId ||
    receipt.queryResult.planRoot !== hit.planRoot ||
    receipt.queryResult.resultRoot !== hit.resultRoot
  ) {
    throw new Error('The receipt does not cover this search hit.');
  }

  await archive(citation.bundleSha256, raw);
  return {
    type: 'source-document',
    sourceId: id,
    mediaType: 'text/plain',
    title: 'Knolo excerpt',
    providerMetadata: {
      knolo: { ...span, citation },
    },
  };
}
