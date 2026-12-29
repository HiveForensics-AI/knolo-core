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
  const argSnapshot: string[] = [];
  let help = false;
  let seenConfig = false;
  const argvLength = argv.length;
  for (let index = 0; index < argvLength; index += 1) {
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
      argSnapshot.push(arg);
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
        value.includes('\0') ||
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
      argSnapshot.push(arg, value);
      index += 1;
      continue;
    }
    throw new KnoloPluginError('QUERY_INVALID', `Unknown argument ${arg}.`);
  }
  if (argv.length !== argvLength) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv length changed during validation.'
    );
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
  const configPath = configPathFromArgs(argSnapshot, env);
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
      console.error(`knolo-mcp: ${formatStartupFailure(error)}`);
    },
  });
  console.error('knolo-mcp: serving stdio');
}

function formatStartupFailure(error: unknown): string {
  try {
    if (error instanceof KnoloPluginError) {
      const code = error.code;
      const message = error.message;
      if (
        typeof code === 'string' &&
        code.trim().length > 0 &&
        typeof message === 'string'
      ) {
        return `${code}: ${message}`;
      }
      return 'IMAGE_UNAVAILABLE: Knolo startup failed.';
    }
    if (
      error instanceof Error &&
      typeof error.message === 'string' &&
      error.message.trim().length > 0
    ) {
      return error.message;
    }
  } catch {
    return 'IMAGE_UNAVAILABLE: Knolo startup failed.';
  }
  return 'unknown error';
}

export function reportKnoloMcpFailure(error: unknown): never {
  console.error(`knolo-mcp: ${formatStartupFailure(error)}`);
  process.exit(1);
}
