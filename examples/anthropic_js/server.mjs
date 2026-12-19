// Stdio MCP transport settings and Anthropic JS SDK tool wiring for Knolo.
//
// The host owns the Claude model. Importing this module does not start the
// server and does not call the Anthropic API.
import path from 'node:path';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mcpTools } from '@anthropic-ai/sdk/helpers/beta/mcp';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.5';

export const SYSTEM_PROMPT =
  'Answer from knolo_search and knolo_get only. Include each receipt id in ' +
  'the reply. A receipt means the image pin and policy check ran. It does ' +
  'not mean a claim is proven. Do not invent passages.';

export function mcpConfigPath(env = process.env) {
  const raw = (env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) return null;
  if (!path.isAbsolute(raw)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return raw;
}

export function serverArgs(env = process.env) {
  const raw = env.KNOLO_MCP_ARGS;
  if (raw === undefined) {
    return ['-y', PUBLISHED_PACKAGE];
  }
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  return [...parsed];
}

export function createKnoloTransport(configPath = mcpConfigPath(), env = process.env) {
  if (!configPath) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  const command = env.KNOLO_MCP_COMMAND || 'npx';
  return new StdioClientTransport({
    command,
    args: [...serverArgs(env), '--config', configPath],
  });
}

export function buildAnthropicTools(tools, mcpClient) {
  return mcpTools(tools, mcpClient);
}
