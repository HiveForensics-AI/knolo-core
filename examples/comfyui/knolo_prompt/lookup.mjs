import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';

async function lookup() {
  const file = process.env.KNOLO_COMFY_CONFIG;
  if (!file || !isAbsolute(file)) {
    return { error: 'KNOLO_COMFY_CONFIG must be an absolute path.' };
  }
  const config = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(config.mounts) || config.mounts.length !== 1) {
    return { error: 'Configure exactly one Knolo prompt mount.' };
  }
  const service = await KnoloOpenClawService.create(config);
  process.stdin.setEncoding('utf8');
  let query = '';
  for await (const chunk of process.stdin) query += chunk;

  // A second hit is enough to detect ambiguity. Do not silently feed a
  // fallback match (e.g. "paper" for "paper ocean") into conditioning.
  const { hits } = await service.search(
    { query, limit: 2 },
    { agentId: 'comfyui' }
  );
  if (!hits.length || hits[0].match !== 'all') {
    return { error: 'No full match. Use specific terms without OR.' };
  }
  if (hits.length > 1) {
    return { error: 'Multiple style references match. Narrow the query.' };
  }
  const { excerpt, imageId, objectId, stateRoot, receiptId, start, end } =
    hits[0];
  await service.verifyReceipt(receiptId);
  return {
    excerpt,
    citation: { imageId, objectId, stateRoot, receiptId, start, end },
  };
}

try {
  process.stdout.write(JSON.stringify(await lookup()));
} catch (error) {
  // Do not send host paths, stack traces or the mount configuration to the graph.
  const code = error instanceof KnoloPluginError ? error.code : 'CONFIG_ERROR';
  process.stdout.write(
    JSON.stringify({ error: `Knolo lookup failed (${code}).` })
  );
}
