import { fileURLToPath } from 'node:url';
import { MCPClient } from '@mcp-use/client';

const server = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);

export async function searchDesks(desks, query) {
  const mcpServers = Object.fromEntries(
    Array.from(desks, ([name, config]) => [
      name,
      {
        command: process.execPath,
        args: [server, '--config', config],
        timeout: 15_000,
      },
    ])
  );
  const client = new MCPClient({ mcpServers });
  try {
    const results = [];
    for (const desk of desks.keys()) {
      const connection = await client.connect(desk);
      const response = await connection.callTool(
        'knolo_search',
        { query, limit: 1 },
        { timeout: 15_000 }
      );
      if (response.isError)
        throw new Error(`${desk}: ${response.content[0]?.text}`);
      const hit = response.structuredContent?.hits?.[0];
      if (!hit || hit.match !== 'all')
        throw new Error(`${desk}: no full match`);
      // The image pin identifies the content, not the audit directory.
      results.push({ desk, hit });
    }
    return results;
  } finally {
    await client.close();
  }
}
