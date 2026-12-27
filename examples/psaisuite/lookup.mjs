import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { KnoloOpenClawService } from '@knolo/tools';

async function lookup(configPath, args) {
  if (!args || Object.keys(args).length !== 1 ||
      typeof args.query !== 'string' || !args.query.trim()) {
    throw new Error('Expected a query only.');
  }
  if (!isAbsolute(configPath)) throw new Error('Expected an absolute config path.');
  const config = JSON.parse(readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
  const [mount] = config.mounts;
  if (config.mounts.length !== 1 ||
      ![config.auditDir, mount.path, mount.policyPath].every(isAbsolute)) {
    throw new Error('Expected one mount with absolute paths.');
  }

  const service = await KnoloOpenClawService.create(config);
  const result = await service.search(
    { query: args.query, limit: 1 },
    { agentId: 'psaisuite' },
  );
  const [receipt] = result.receipts;
  await service.verifyReceipt(receipt.receiptId);
  const [hit] = result.hits;
  if (!hit) return { status: 'empty' };

  const { imageId, objectId, stateRoot, receiptId, match, start, end, excerpt } = hit;
  return { status: 'found', imageId, objectId, stateRoot, receiptId, match, start, end, excerpt };
}

try {
  // The outer JSON string crosses the PowerShell native pipeline as ASCII.
  const args = JSON.parse(JSON.parse(readFileSync(0, 'utf8')));
  const candidate = await lookup(process.argv[2], args);
  const ascii = JSON.stringify(candidate).replace(/[^\x20-\x7e]/g, ch =>
    '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  process.stdout.write(ascii + '\n');
} catch {
  // Paths, the query and local Knolo error details stay out of model turns.
  process.exitCode = 1;
}
