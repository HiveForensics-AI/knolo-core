/**
 * Stdio MCP server settings for the OpenAI Agents SDK.
 *
 * The host owns the model. Importing this module does not connect and does
 * not call a model.
 */

import path from 'node:path';
import { MCPServerStdio } from '@openai/agents';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.5';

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

function buildServerArgs(config: string): string[] {
  const args = serverArgs();
  const updated: string[] = [];
  let configCount = 0;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--config') {
      const value = args[index + 1];
      if (!value || !value.trim() || value.startsWith('-')) {
        throw new Error('KNOLO_MCP_ARGS --config is missing a path.');
      }
      configCount += 1;
      if (configCount > 1) {
        throw new Error('KNOLO_MCP_ARGS must not repeat --config.');
      }
      updated.push('--config', config);
      index += 1;
    } else if (arg.startsWith('--config=')) {
      if (!arg.slice('--config='.length).trim()) {
        throw new Error('KNOLO_MCP_ARGS --config is missing a path.');
      }
      configCount += 1;
      if (configCount > 1) {
        throw new Error('KNOLO_MCP_ARGS must not repeat --config.');
      }
      updated.push('--config', config);
    } else {
      updated.push(arg);
    }
  }
  if (configCount === 0) {
    updated.push('--config', config);
  }
  return updated;
}

export function knoloServer(config?: string): MCPServerStdio {
  const resolved = config ?? mcpConfigPath();
  if (resolved === undefined) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  const trimmedConfig = typeof resolved === 'string' ? resolved.trim() : '';
  if (!trimmedConfig || !path.isAbsolute(trimmedConfig)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  const command = (process.env.KNOLO_MCP_COMMAND ?? 'npx').trim();
  if (!command) {
    throw new Error('KNOLO_MCP_COMMAND must be a non-empty string.');
  }
  return new MCPServerStdio({
    name: 'Knolo',
    command,
    args: buildServerArgs(trimmedConfig),
    cacheToolsList: false,
    clientSessionTimeoutSeconds: 60,
    errorFunction: null,
  });
}
