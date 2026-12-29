import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { createKnoloMcp, loadKnoloMcpConfigFile } from '@knolo/mcp';
import { KnoloPluginError } from '@knolo/tools';

async function run(request) {
  const config = await loadKnoloMcpConfigFile(process.argv[2]);
  if (config.autoRebuild) return { error: 'Use a static Knolo configuration.' };
  // Each invocation opens the current pins and policy. No listener or model API.
  const { service } = await createKnoloMcp(config);
  const caller = {
    agentId: config.agentId,
    sessionId: config.sessionId ?? 'llm-tools-knolo',
  };
  if (request.action === 'search') {
    const { hits } = await service.search(
      {
        query: request.query,
        ...(request.imageId === null ? {} : { imageIds: [request.imageId] }),
        limit: Math.min(3, config.maxHits),
      },
      caller
    );
    // Keep the receipt on the hit. An earlier mount can have a zero-hit receipt.
    return {
      hits: hits.map(
        ({ imageId, objectId, stateRoot, receiptId, match, start, end }) => ({
          imageId,
          objectId,
          stateRoot,
          receiptId,
          match,
          start,
          end,
        })
      ),
    };
  }
  if (request.action !== 'read') return { error: 'Unknown action.' };
  const { receiptId, match, imageId, objectId, stateRoot, start, end } =
    request.hit;
  await service.verifyReceipt(receiptId);

  // Verification checks a receipt in isolation. Also check it covers this hit
  // and the exact byte range Knolo returned at search time.
  const file = path.join(config.auditDir, receiptId + '.json');
  const receipt = JSON.parse(
    (await readFile(file, 'utf8')).replace(/^\uFEFF/, '')
  );
  const span = receipt.returned.find((entry) => entry.objectId === objectId);
  if (
    !span ||
    span.start !== start ||
    span.end !== end ||
    receipt.receiptId !== receiptId ||
    receipt.imageId !== imageId ||
    receipt.stateRoot !== stateRoot ||
    receipt.match !== match
  ) {
    return { error: 'Receipt does not cover the selected hit.' };
  }
  const evidence = await service.get(
    { imageId, objectId, stateRoot, start, end },
    caller
  );
  // A smaller excerpt budget between calls can silently shorten a valid read.
  if (evidence.start !== start || evidence.end !== end) {
    return { error: 'Evidence range changed. Search again.' };
  }
  return { ...evidence, receiptId, match };
}

try {
  const request = JSON.parse(await text(process.stdin));
  console.log(JSON.stringify(await run(request)));
} catch (err) {
  const error =
    err instanceof KnoloPluginError ? err.code : 'Knolo request failed.';
  console.log(JSON.stringify({ error }));
}
