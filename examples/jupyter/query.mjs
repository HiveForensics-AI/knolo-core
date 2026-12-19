import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openKnoloMcp } from '@knolo/mcp';

// A new search writes new audit IDs, even when the evidence is identical.
// Hash stable fields in result order so that a reranking also changes the pin.
function fingerprint(query, { receipts, hits }) {
  const withoutId = ({ receiptId, ...stable }) => stable;
  const snapshot = {
    version: 1,
    query,
    receipts: receipts.map(withoutId),
    hits: hits.map(withoutId),
  };
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

async function run() {
  const { query, expected } = JSON.parse(readFileSync(0, 'utf8'));
  const { service, config } = await openKnoloMcp(process.env.KNOLO_MCP_CONFIG);
  const caller = { agentId: config.agentId };
  if (config.sessionId !== undefined) caller.sessionId = config.sessionId;
  const result = await service.search({ query }, caller);
  if (!result.receipts.length) throw new Error('No visible mount');

  // Replay every receipt, including the receipts for an empty result.
  for (const row of result.receipts) {
    await service.verifyReceipt(row.receiptId);
  }
  const pin = fingerprint(query, result);
  if (expected !== null && expected !== pin) {
    process.exitCode = 3;
    return;
  }
  process.stdout.write(JSON.stringify({ pin, ...result }));
}

// Notebook outputs may be saved or shared. Keep paths, queries and exception
// details out of error output. The Python host translates the exit codes.
run().catch(() => {
  process.exitCode = 2;
});
