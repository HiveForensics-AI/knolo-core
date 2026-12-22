import path from 'node:path';
import { McpClient } from '@strands-agents/sdk';

export async function knoloClient(config = process.env.KNOLO_MCP_CONFIG) {
  if (!config || !path.isAbsolute(config)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  const raw = process.env.KNOLO_MCP_ARGS;
  const args: unknown = raw === undefined ? ['-y', '@knolo/mcp@0.2.6'] : JSON.parse(raw);
  if (!Array.isArray(args) || !args.every(arg => typeof arg === 'string')) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  const [client] = await McpClient.loadServers({
    knolo: {
      command: process.env.KNOLO_MCP_COMMAND ?? 'npx',
      args: [...args, '--config', config],
      startupTimeout: 60000,
    },
  });
  return client;
}
