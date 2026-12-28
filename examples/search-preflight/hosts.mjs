import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';

// Exercise the adapter's public tool, including its handling of request.limit.
// A direct service.search() call has different behavior above maxHits.
export async function search(host, config, request) {
  const context = { toolCallId: 'preflight', messages: [] };
  switch (host) {
    case 'ai-sdk': {
      const { knoloTools } = await import('@knolo/ai-sdk');
      const tools = await knoloTools(config);
      return tools.knolo_search.execute(request, context);
    }
    case 'mastra': {
      const { knoloMastraTools } = await import('@knolo/mastra');
      const tools = await knoloMastraTools(config);
      return tools.knolo_search.execute(request, context);
    }
    case 'openai-agents': {
      const { knoloTools } = await import('@knolo/openai-agents');
      const tools = await knoloTools(config);
      return tools.knolo_search.invoke({}, JSON.stringify(request));
    }
    case 'mcp': {
      const { server } = await createKnoloMcp(config);
      const client = new Client({ name: 'search-preflight', version: '1.0.0' });
      const [left, right] = InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([client.connect(left), server.connect(right)]);
        const result = await client.callTool({
          name: 'knolo_search',
          arguments: request,
        });
        if (result.isError) throw new Error('MCP search failed.');
        return result.structuredContent;
      } finally {
        await Promise.all([client.close(), server.close()]);
      }
    }
    default:
      throw new Error('Unknown host.');
  }
}
