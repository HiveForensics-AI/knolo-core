// Verify the exact MCP response a host scored, including an empty hit list.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { json } from 'node:stream/consumers';
import { isDeepStrictEqual } from 'node:util';
import { openKnoloMcp } from '@knolo/mcp';

const { service, config } = await openKnoloMcp(process.argv[2]);
const { request, response } = await json(process.stdin);

async function matchesReceipt() {
  const { receipts, hits } = response;
  if (
    response.version !== 1 ||
    !Array.isArray(receipts) ||
    receipts.length !== 1 ||
    !Array.isArray(hits)
  ) {
    return false;
  }
  const { receiptId } = receipts[0];
  // Knolo validates the ID before any file lookup, then replays the
  // query against the pinned bytes and checks the authorization decision.
  await service.verifyReceipt(receiptId);
  const audit = JSON.parse(
    await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
  );
  const { imageId, stateRoot, match, queryResult, returned } = audit;
  if (
    audit.caller.agentId !== config.agentId ||
    audit.query !==
      request.query.normalize('NFKC').trim().replace(/\s+/gu, ' ') ||
    queryResult.plan.limit !== request.limit ||
    !isDeepStrictEqual(request.imageIds, [imageId]) ||
    hits.length !== returned.length ||
    hits.length !== audit.hitCount
  ) {
    return false;
  }
  const evidence = {
    imageId,
    receiptId,
    stateRoot,
    match,
    planRoot: queryResult.planRoot,
    resultRoot: queryResult.resultRoot,
  };
  if (!isDeepStrictEqual(receipts[0], evidence)) return false;
  for (const [index, { objectId, start, end }] of returned.entries()) {
    const range = { objectId, start, end };
    const { content, kind } = await service.get(
      { imageId, stateRoot, ...range },
      { agentId: config.agentId }
    );
    const expected = { ...range, ...evidence, kind, excerpt: content };
    if (!isDeepStrictEqual(hits[index], expected)) return false;
  }
  return true;
}

process.stdout.write(JSON.stringify(await matchesReceipt()));
