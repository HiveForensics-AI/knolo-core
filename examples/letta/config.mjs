/**
 * Stdio MCP server configuration for the Letta Agent SDK.
 *
 * The host owns the model and Letta session. Importing this module does not
 * spawn a subprocess, connect to a server, or call a model.
 */

import path from 'node:path';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.4';
export const LETTA_SDK_PACKAGE = '@letta-ai/letta-agent-sdk';
export const LETTA_SDK_VERSION = '0.8.93';
export const KNOLO_SERVER_NAME = 'knolo';

export const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

export const GRAPH_TOOLS = [
  'knolo_cortex_verify',
  'knolo_kar_evaluate',
  'knolo_kar_verify',
];

export function mcpConfigPath(env = process.env) {
  const raw = (env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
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
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === 'string')
  ) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  return [...parsed];
}

export function lettaMcpServers(configPath, env = process.env) {
  const resolved = configPath ?? mcpConfigPath(env);
  if (typeof resolved !== 'string' || !resolved.trim()) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  if (!path.isAbsolute(resolved)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return {
    [KNOLO_SERVER_NAME]: {
      command: env.KNOLO_MCP_COMMAND ?? 'npx',
      args: [...serverArgs(env), '--config', resolved],
    },
  };
}

export function lettaToolName(toolName) {
  return `mcp__${KNOLO_SERVER_NAME}__${toolName}`;
}
