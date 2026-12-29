import { openKnoloMcp } from '@knolo/mcp';

const [config, ...receiptIds] = process.argv.slice(2);
if (!config || !receiptIds.length) {
  throw new Error('Expected a config path and at least one query receipt ID');
}
const { service } = await openKnoloMcp(config);
for (const id of receiptIds) await service.verifyReceipt(id);
console.log(`Replayed ${receiptIds.length} query receipts.`);
