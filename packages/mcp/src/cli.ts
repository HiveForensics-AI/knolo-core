import path from 'node:path';
import { KnoloPluginError } from '@knolo/tools';
import {
  type JSONRPCMessage,
  serializeMessage,
  STDIO_DEFAULT_MAX_BUFFER_SIZE,
} from '@modelcontextprotocol/server';
import {
  serveStdio,
  StdioServerTransport,
} from '@modelcontextprotocol/server/stdio';
import { configPathFromArgs } from './config.js';
import { openKnoloMcp } from './index.js';
import { failure } from './tool-response.js';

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

export class KnoloStdioTransport extends StdioServerTransport {
  override send(message: JSONRPCMessage): Promise<void> {
    if (!('result' in message)) return super.send(message);
    const { structuredContent, content, ...metadata } = message.result;
    if (
      !structuredContent ||
      typeof structuredContent !== 'object' ||
      !('hits' in structuredContent && 'receipts' in structuredContent) ||
      !Array.isArray(content) ||
      typeof content[0]?.text !== 'string'
    ) {
      return super.send(message);
    }

    const text = content[0].text;
    const envelope = serializeMessage({
      ...message,
      result: {
        ...metadata,
        content: [{ ...content[0], text: '' }],
        structuredContent: {},
      },
    });
    // Both copies of the already-escaped JSON cost 1–3 UTF-8 bytes per code unit each.
    const cap = STDIO_DEFAULT_MAX_BUFFER_SIZE;
    if (
      text.length * 6 + Buffer.byteLength(envelope) <= cap ||
      (text.length * 2 < cap &&
        Buffer.byteLength(serializeMessage(message)) <= cap)
    ) {
      return super.send(message);
    }
    return super.send({
      ...message,
      result: {
        ...metadata,
        ...failure(
          new KnoloPluginError(
            'QUERY_INVALID',
            'knolo_search result exceeds the stdio buffer. Retry with a smaller limit.'
          )
        ),
      },
    });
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
    transport: new KnoloStdioTransport(),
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
