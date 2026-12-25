import { fileURLToPath } from 'node:url';
import { createRuntime } from 'mcporter';

const [imageId, ...terms] = process.argv.slice(2);
const query = terms.join(' ').trim();
if (!imageId || !query) {
  throw new Error('Usage: node search.mjs <image-id> <query>');
}

const runtime = await createRuntime({
  configPath: fileURLToPath(new URL('./mcporter.json', import.meta.url)),
});

async function call(name, args) {
  const result = await runtime.callTool('knolo', name, { args });
  if (result.isError || !result.structuredContent) {
    throw new Error(result.content?.[0]?.text ?? `${name} returned no data`);
  }
  return result.structuredContent;
}

async function search() {
  const { mounts } = await call('knolo_status', {});
  if (!mounts.some((m) => m.imageId === imageId && m.status === 'ready')) {
    throw new Error(`No ready Knolo mount named ${imageId}`);
  }
  const { hits, receipts } = await call('knolo_search', {
    query,
    imageIds: [imageId],
    limit: 1,
  });
  const receipt = receipts.find((entry) => entry.imageId === imageId);
  if (!receipt) throw new Error(`No search receipt for ${imageId}`);
  const { results } = await call('knolo_verify', { imageId });
  const pin = results.find((result) => result.imageId === imageId);
  if (!pin?.valid || pin.stateRoot !== receipt.stateRoot) {
    throw new Error('The mount changed during search. Retry the query.');
  }
  if (!hits.length) return { receipt, evidence: null };

  // Re-read just the returned byte range, even for a truncated excerpt.
  const [hit] = hits;
  const { objectId, stateRoot, start, end } = hit;
  const evidence = await call('knolo_get', {
    imageId,
    objectId,
    stateRoot,
    start,
    end,
  });
  if (
    hit.imageId !== imageId ||
    hit.receiptId !== receipt.receiptId ||
    stateRoot !== receipt.stateRoot ||
    evidence.imageId !== imageId ||
    evidence.objectId !== objectId ||
    evidence.stateRoot !== stateRoot ||
    evidence.start !== start ||
    evidence.end !== end ||
    evidence.content !== hit.excerpt
  ) {
    throw new Error('The fetched excerpt does not match the search hit.');
  }
  return { receipt, evidence };
}

try {
  console.log(JSON.stringify(await search(), null, 2));
} finally {
  await runtime.close();
}
