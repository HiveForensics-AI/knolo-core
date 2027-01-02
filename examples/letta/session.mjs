// Letta Agent SDK session configuration for @knolo/mcp over stdio.
// Importing this module does not open a network connection, spawn a server, or
// call a model. The host owns Letta credentials, agent state, and model calls.
import path from 'node:path';
import { types } from 'node:util';
import { pathToFileURL } from 'node:url';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.7';
export const LETTA_AGENT_SDK_VERSION = '0.8.123';

const MAX_SERVER_ARGS = 1024;

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return null;
  }
}

function isExoticBuiltinSafe(value) {
  try {
    return (
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value)
    );
  } catch {
    return true;
  }
}

function isPlainObjectSafe(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const arr = isArraySafe(value);
  if (arr === null || arr) {
    return false;
  }
  if (isExoticBuiltinSafe(value)) {
    return false;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnProperty(target, key) {
  try {
    if (!Object.prototype.hasOwnProperty.call(target, key)) {
      return undefined;
    }
    return target[key];
  } catch {
    throw new TypeError(`Cannot read option "${key}" from options object.`);
  }
}

function readDenseStringArray(raw) {
  const arr = isArraySafe(raw);
  if (arr !== true) {
    throw new TypeError('serverArgs must be an array of strings.');
  }
  let length;
  try {
    length = raw.length;
  } catch {
    throw new TypeError('serverArgs must be a readable array of strings.');
  }
  if (
    typeof length !== 'number' ||
    Object.is(length, -0) ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_SERVER_ARGS
  ) {
    throw new TypeError(
      'serverArgs length must be a bounded non-negative integer.'
    );
  }
  const copy = [];
  for (let i = 0; i < length; i += 1) {
    let hasIndex;
    let item;
    try {
      hasIndex = Object.prototype.hasOwnProperty.call(raw, i);
      item = hasIndex ? raw[i] : undefined;
    } catch {
      throw new TypeError('serverArgs entries must be readable strings.');
    }
    if (!hasIndex) {
      throw new TypeError('serverArgs must not contain sparse holes.');
    }
    if (typeof item !== 'string') {
      throw new TypeError('serverArgs entries must be strings.');
    }
    copy.push(item);
  }
  return copy;
}

export function resolveKnoloMcpConfigPath(rawPath) {
  if (typeof rawPath !== 'string') {
    throw new TypeError(
      'KNOLO_MCP_CONFIG must be a non-empty absolute path string.'
    );
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('KNOLO_MCP_CONFIG must be a non-empty absolute path.');
  }
  if (!path.isAbsolute(trimmed) && !path.posix.isAbsolute(trimmed)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return trimmed;
}

export function createKnoloMcpServersConfig(configPath, options = {}) {
  const resolvedConfig = resolveKnoloMcpConfigPath(configPath);
  if (!isPlainObjectSafe(options)) {
    throw new TypeError('options must be a plain object.');
  }

  const rawCommand = safeReadOwnProperty(options, 'command');
  const command = rawCommand === undefined ? 'npx' : rawCommand;
  if (typeof command !== 'string' || !command.trim()) {
    throw new TypeError('command must be a non-empty string.');
  }

  const rawServerArgs = safeReadOwnProperty(options, 'serverArgs');
  const serverArgs =
    rawServerArgs === undefined
      ? ['-y', PUBLISHED_PACKAGE]
      : readDenseStringArray(rawServerArgs);

  return {
    knolo: {
      command: command.trim(),
      args: [...serverArgs, '--config', resolvedConfig],
    },
  };
}

export function buildLettaSessionOptions(configPath, options = {}) {
  return {
    mcpServers: createKnoloMcpServersConfig(configPath, options),
  };
}

async function runLiveSession() {
  const configPath = resolveKnoloMcpConfigPath(process.env.KNOLO_MCP_CONFIG);
  const apiKey = (process.env.LETTA_API_KEY ?? '').trim();
  const agentId = (process.env.LETTA_AGENT_ID ?? '').trim();
  const prompt =
    process.argv[2] ??
    'Search the pinned Knolo Knowledge Image for enterprise refunds, verify the mount, and cite the qr_ receipt id.';

  if (!apiKey || !agentId) {
    throw new Error(
      'Set LETTA_API_KEY, LETTA_AGENT_ID, and KNOLO_MCP_CONFIG to run a live Letta session. For offline verification without credentials, run: node --test examples/letta/smoke.mjs'
    );
  }

  let sdk;
  try {
    sdk = await import('@letta-ai/letta-agent-sdk');
  } catch (error) {
    throw new Error(
      `Install @letta-ai/letta-agent-sdk@${LETTA_AGENT_SDK_VERSION} in your host project before running live sessions: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const client = new sdk.LettaAgentClient({
    backend: process.env.LETTA_BACKEND || 'cloud',
    apiKey,
  });
  const sessionOptions = buildLettaSessionOptions(configPath);
  const session = client.resumeSession(agentId, sessionOptions);
  try {
    await session.send(prompt);
    for await (const event of session.stream()) {
      if (
        event &&
        event.type === 'assistant' &&
        typeof event.content === 'string'
      ) {
        process.stdout.write(`${event.content}\n`);
      }
    }
  } finally {
    if (typeof session.close === 'function') {
      await session.close();
    }
  }
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runLiveSession().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
