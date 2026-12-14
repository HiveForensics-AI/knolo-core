import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const imageId = 'delivery';
const config = process.env.KNOLO_MCP_CONFIG;
if (!config || !isAbsolute(config))
  throw new Error('Set an absolute KNOLO_MCP_CONFIG');
const bin = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
const client = new Client({ name: 'blender-preflight', version: '1.0.0' });

async function call(name, args) {
  const response = await client.callTool({ name, arguments: args });
  if (response.isError || !response.structuredContent)
    throw new Error(name + ' failed');
  return response.structuredContent;
}

async function delivery() {
  const { maxHits, maxExcerptBytes = 1600 } = JSON.parse(
    await readFile(config, 'utf8')
  );
  // A one-hit server cap hides conflicting delivery rules even with limit: 2.
  if (maxHits !== undefined && maxHits < 2)
    throw new Error('Set maxHits to at least 2 to check for conflicts');
  const { results } = await call('knolo_verify', { imageId });
  const pin = results[0];
  if (!pin?.valid || pin.imageId !== imageId || pin.stale)
    throw new Error('Invalid or stale mount');
  const { hits } = await call('knolo_search', {
    query: 'renderdelivery',
    imageIds: [imageId],
    limit: 2,
  });
  if (hits.length !== 1) throw new Error('Expected one delivery rule');
  const hit = hits[0];
  if (
    hit.match !== 'all' ||
    hit.imageId !== imageId ||
    hit.stateRoot !== pin.stateRoot ||
    !hit.receiptId.startsWith('qr_') ||
    hit.start !== 0
  )
    throw new Error('Unexpected hit');
  const { objectId, stateRoot, receiptId, start, end } = hit;
  // A cap exactly at END could hide a suffix. Allow room for a UTF-8 scalar.
  if (end + 4 > maxExcerptBytes)
    throw new Error('Rule too close to excerpt cap');
  const read = await call('knolo_get', {
    imageId,
    objectId,
    stateRoot,
    start,
    end,
  });
  if (
    read.content !== hit.excerpt ||
    read.start !== start ||
    read.end !== end ||
    read.stateRoot !== stateRoot ||
    read.objectId !== objectId ||
    read.imageId !== imageId
  )
    throw new Error('Delivery evidence changed');
  // One canonical line, with a mandatory terminator so a clipped prefix cannot pass.
  const match =
    /^renderdelivery ([1-9]\d{0,5})x([1-9]\d{0,5}) square END$/.exec(
      read.content
    );
  if (!match) throw new Error('Incomplete or unsupported delivery rule');
  return {
    width: Number(match[1]),
    height: Number(match[2]),
    square: true,
    source: {
      imageId,
      objectId,
      stateRoot,
      receiptId,
      start,
      end,
      sha256: pin.byteSha256,
    },
  };
}

try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [bin, '--config', config],
    })
  );
  console.log(JSON.stringify(await delivery()));
} finally {
  await client.close();
}
