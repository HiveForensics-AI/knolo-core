/**
 * Stdio MCP configuration for VoltAgent (@voltagent/core).
 *
 * The host owns the model. Importing this module does not connect and does
 * not call a model.
 */

import path from 'node:path';
import { MCPConfiguration } from '@voltagent/core';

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

export function knoloMcpConfig(config?: string): MCPConfiguration<'knolo'> {
  const resolved = config ?? mcpConfigPath();
  if (resolved === undefined) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  return new MCPConfiguration({
    servers: {
      knolo: {
        type: 'stdio',
        command: process.env.KNOLO_MCP_COMMAND ?? 'npx',
        args: [...serverArgs(), '--config', resolved],
        timeout: 60_000,
      },
    },
  });
}
