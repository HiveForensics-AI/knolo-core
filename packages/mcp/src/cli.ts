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

function isArraySafe(value: unknown): boolean | null {
  try {
    return Array.isArray(value);
  } catch {
    return null;
  }
}

function readArgvLength(argv: readonly unknown[]): number {
  try {
    const length = argv.length;
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      Object.is(length, -0)
    ) {
      throw new Error('invalid length');
    }
    return length;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
}

function readOwnArg(
  argv: readonly unknown[],
  index: number
): { has: boolean; value: unknown } {
  try {
    const has = Object.prototype.hasOwnProperty.call(argv, index);
    const value = has ? argv[index] : undefined;
    return { has, value };
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
}

function readSafeEnv(env: unknown): NodeJS.ProcessEnv {
  if (!env || typeof env !== 'object') {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP environment must be an object.'
    );
  }
  const envIsArray = isArraySafe(env);
  if (envIsArray === null || envIsArray) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP environment must be an object.'
    );
  }
  try {
    const hasConfig = Object.prototype.hasOwnProperty.call(
      env,
      'KNOLO_MCP_CONFIG'
    );
    if (!hasConfig) {
      return {};
    }
    const rawConfig = (env as Record<string, unknown>).KNOLO_MCP_CONFIG;
    if (rawConfig === undefined) {
      return {};
    }
    return { KNOLO_MCP_CONFIG: rawConfig as string };
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP environment must be an object.'
    );
  }
}

export async function startKnoloMcpCli(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  if (isArraySafe(argv) !== true) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo MCP argv must be an array of argument strings.'
    );
  }
  const length = readArgvLength(argv);
  let help = false;
  let seenConfig = false;
  const cleanArgv: string[] = [];
  for (let index = 0; index < length; index += 1) {
    const entry = readOwnArg(argv, index);
    if (!entry.has || typeof entry.value !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `Unknown argument ${formatArg(entry.value)}.`
      );
    }
    const arg = entry.value;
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
      const next = readOwnArg(argv, index + 1);
      const value = next.value;
      if (
        !next.has ||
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
      cleanArgv.push(arg, value);
      index += 1;
      continue;
    }
    throw new KnoloPluginError('QUERY_INVALID', `Unknown argument ${arg}.`);
  }
  if (help) {
    console.error(USAGE);
    return;
  }
  const cleanEnv = readSafeEnv(env);
  const configPath = configPathFromArgs(cleanArgv, cleanEnv);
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
