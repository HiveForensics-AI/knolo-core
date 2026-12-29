/**
 * Stdio MCP client settings for the Strands Agents TypeScript SDK.
 *
 * The host owns the model. Importing this module does not connect and does
 * not call a model.
 */

import path from 'node:path';
import { Agent, McpClient } from '@strands-agents/sdk';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.7';

export function mcpConfigPath(): string | undefined {
  const raw = (process.env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) return undefined;
  if (!path.isAbsolute(raw)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return raw;
}

function serverArgs(): string[] {
  const raw = process.env.KNOLO_MCP_ARGS;
  if (raw === undefined) return ['-y', PUBLISHED_PACKAGE];
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === 'string')
  ) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  return parsed;
}

export function knoloClient(config?: string): McpClient {
  const resolved = config ?? mcpConfigPath();
  if (!resolved || !path.isAbsolute(resolved)) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  return new McpClient({
    applicationName: 'Knolo',
    startupTimeout: 60_000,
    transport: new StdioClientTransport({
      command: process.env.KNOLO_MCP_COMMAND ?? 'npx',
      args: [...serverArgs(), '--config', resolved],
    }),
  });
}

export function knoloAgent(config?: string): Agent {
  return new Agent({
    tools: [knoloClient(config)],
  });
}
