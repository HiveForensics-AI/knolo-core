/**
 * Stdio MCP server settings and @google/genai mcpToTool wiring for Knolo.
 *
 * The host owns the model. Importing this module does not start the server
 * and does not call Gemini.
 */
import path from 'node:path';
import { mcpToTool } from '@google/genai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.5';

export const SYSTEM_INSTRUCTION =
  'Answer from knolo_search and knolo_get only. Include each receipt id in ' +
  'the reply. A receipt means the image pin and policy check ran. It does ' +
  'not mean a claim is proven. Do not invent passages.';

export function mcpConfigPath() {
  const raw = (process.env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) return null;
  if (!path.isAbsolute(raw)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return raw;
}

export function serverArgs() {
  const raw = process.env.KNOLO_MCP_ARGS;
  if (raw === undefined) return ['-y', PUBLISHED_PACKAGE];
  const parsed = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === 'string')
  ) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  return [...parsed];
}

export function createTransport(configPath = mcpConfigPath()) {
  if (!configPath) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  const command = process.env.KNOLO_MCP_COMMAND || 'npx';
  return new StdioClientTransport({
    command,
    args: [...serverArgs(), '--config', configPath],
  });
}

export async function connectKnoloClient(configPath = mcpConfigPath()) {
  const transport = createTransport(configPath);
  const client = new Client({
    name: 'knolo-google-genai-js',
    version: '0.1.0',
  });
  await client.connect(transport);
  return client;
}

export function buildGenerateConfig(client) {
  return {
    systemInstruction: SYSTEM_INSTRUCTION,
    tools: [mcpToTool(client)],
  };
}
