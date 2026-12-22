/**
 * Stdio MCP server settings for the OpenAI Agents SDK.
 *
 * The host owns the model. Importing this module does not connect and does
 * not call a model.
 */

import path from 'node:path';
import { MCPServerStdio } from '@openai/agents';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.6';

export function mcpConfigPath(): string | undefined {
  const raw = (process.env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) return undefined;
  if (raw.includes('\0') || !path.isAbsolute(raw)) {
    throw new Error(
      'KNOLO_MCP_CONFIG must be an absolute path without NUL bytes.'
    );
  }
  return raw;
}

function serverArgs(): string[] {
  const raw = process.env.KNOLO_MCP_ARGS;
  if (raw === undefined) return ['-y', PUBLISHED_PACKAGE];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('KNOLO_MCP_ARGS must be valid JSON.');
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === 'string' && !item.includes('\0'))
  ) {
    throw new Error(
      'KNOLO_MCP_ARGS must be a JSON array of strings without NUL bytes.'
    );
  }
  return parsed;
}

export function knoloServer(config?: string): MCPServerStdio {
  const resolved = config ?? mcpConfigPath();
  if (
    typeof resolved !== 'string' ||
    !resolved.trim() ||
    resolved.includes('\0') ||
    !path.isAbsolute(resolved)
  ) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  const command = (process.env.KNOLO_MCP_COMMAND ?? 'npx').trim();
  if (!command || command.includes('\0')) {
    throw new Error(
      'KNOLO_MCP_COMMAND must be a non-empty string without NUL bytes.'
    );
  }
  return new MCPServerStdio({
    name: 'Knolo',
    command,
    args: [...serverArgs(), '--config', resolved],
    cacheToolsList: false,
    clientSessionTimeoutSeconds: 60,
    errorFunction: null,
  });
}
