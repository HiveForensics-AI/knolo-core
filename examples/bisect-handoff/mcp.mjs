// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';

export const cli = fileURLToPath(
  new URL('../../packages/cli/bin/knolo.mjs', import.meta.url)
);

export async function withReader(config, run) {
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'bisect-handoff', version: '1.0.0' });
  const [reader, writer] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(reader), server.connect(writer)]);
    return await run(async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, JSON.stringify(result.content));
      return result.structuredContent;
    });
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}
