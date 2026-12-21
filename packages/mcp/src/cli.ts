import path from 'node:path';
import { KnoloPluginError } from '@knolo/tools';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { configPathFromArgs } from './config.js';
import { openKnoloMcp } from './index.js';

const USAGE = `knolo-mcp --config <absolute-path>

Reads a pinned Knowledge Image config from --config or KNOLO_MCP_CONFIG.
Logs go to stderr. Stdout is MCP JSON-RPC only.`;

function formatArg(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export async function startKnoloMcpCli(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  if (!Array.isArray(argv)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  let help = false;
  let seenConfig = false;
  for (let index = 0; index < argv.length; index += 1) {
    const hasArg = Object.prototype.hasOwnProperty.call(argv, index);
    const arg = hasArg ? argv[index] : undefined;
    if (!hasArg || typeof arg !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `Unknown argument ${formatArg(arg)}.`
      );
    }
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--config') {
      if (seenConfig) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config may only be specified once.'
        );
      }
      const hasValue = Object.prototype.hasOwnProperty.call(argv, index + 1);
      const value = hasValue ? argv[index + 1] : undefined;
      if (
        !hasValue ||
        typeof value !== 'string' ||
        !value.trim() ||
        value === '-h' ||
        value.startsWith('--') ||
        !path.isAbsolute(value)
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          '--config requires an absolute path.'
        );
      }
      seenConfig = true;
      index += 1;
      continue;
    }
    throw new KnoloPluginError('QUERY_INVALID', `Unknown argument ${arg}.`);
  }
  if (help) {
    console.error(USAGE);
    return;
  }
  if (!env || typeof env !== 'object' || Array.isArray(env)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP environment must be an object.'
    );
  }
  const configPath = configPathFromArgs(argv, env);
  const opened = await openKnoloMcp(configPath);
  if (
    !opened.config.mounts.some((mount) =>
      mount.agents.includes(opened.config.agentId)
    )
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `agentId ${opened.config.agentId} is not listed in any mount's agents array.`
    );
  }
  serveStdio(() => opened.createServer(), {
    onerror: (error) => {
      const detail =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : 'stdio transport error';
      console.error(`knolo-mcp: ${detail}`);
    },
  });
  console.error('knolo-mcp: serving stdio');
}

export function reportKnoloMcpFailure(error: unknown): never {
  let message: string;
  if (
    error instanceof KnoloPluginError &&
    typeof error.code === 'string' &&
    error.code.trim().length > 0 &&
    typeof error.message === 'string'
  ) {
    const detail = error.message.trim() || 'Knolo MCP startup failed.';
    message = `${error.code}: ${detail}`;
  } else if (error instanceof Error && error.message.trim().length > 0) {
    message = error.message;
  } else {
    message = 'unknown error';
  }
  console.error(`knolo-mcp: ${message}`);
  process.exit(1);
}
