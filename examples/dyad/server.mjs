/**
 * Dyad MCP stdio config helpers for Knolo.
 *
 * Pure Node built-ins. Importing this module does not spawn a process,
 * open a database, or call a model. Mirrors Dyad's CreateMcpServer input and
 * the args parsing in AddPluginDialog at commit bbd4588e22a823699c20116d990f2b05bbf66392.
 */

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.6';
export const PUBLISHED_COMMAND = 'npx';
export const PUBLISHED_ARGS = ['-y', PUBLISHED_PACKAGE];
export const PLACEHOLDER_CONFIG = '/absolute/knolo-mcp.json';
export const SERVER_NAME = 'knolo';

/**
 * Exact port of the args IIFE in AddPluginDialog.runOnCreate:
 * - empty string -> null
 * - starts with '[' and JSON.parse succeeds: array of strings -> array, otherwise null
 * - starts with '[' and JSON.parse throws -> falls through to space split
 * - otherwise -> space split (filter(Boolean))
 */
export function parseDialogArgs(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('Dialog args input must be a string.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      return Array.isArray(arr) && arr.every((x) => typeof x === 'string')
        ? arr
        : null;
    } catch {
      // fall through to space split, matching Dyad's dialog
    }
  }
  return trimmed.split(' ').filter(Boolean);
}

/** Args field text to type into the Dyad Add Plugin dialog for a config path. */
export function dialogArgsText(configPath = PLACEHOLDER_CONFIG) {
  return JSON.stringify([...PUBLISHED_ARGS, '--config', configPath]);
}

/**
 * Build the CreateMcpServer IPC input accepted by CreateMcpServerSchema for a
 * stdio server. Dyad passes command, args, env into StdioClientTransport.
 */
export function buildCreateServerInput({
  configPath = PLACEHOLDER_CONFIG,
  platform = process.platform,
} = {}) {
  return {
    name: SERVER_NAME,
    transport: 'stdio',
    command: platform === 'win32' ? 'npx.cmd' : PUBLISHED_COMMAND,
    args: [...PUBLISHED_ARGS, '--config', configPath],
    enabled: true,
    oauthEnabled: false,
  };
}

export function publishedServerJson() {
  return {
    name: SERVER_NAME,
    transport: 'stdio',
    command: PUBLISHED_COMMAND,
    args: [...PUBLISHED_ARGS, '--config', PLACEHOLDER_CONFIG],
    enabled: true,
  };
}

/** Validate a stdio CreateMcpServer input against Dyad's contract shape. */
export function validateCreateServerInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('CreateMcpServer input must be an object.');
  }
  if (typeof input.name !== 'string' || !input.name.trim()) {
    throw new Error('CreateMcpServer.name must be a non-empty string.');
  }
  if (input.transport !== 'stdio') {
    throw new Error(
      'CreateMcpServer.transport must be "stdio" for this example.'
    );
  }
  if (typeof input.command !== 'string' || !input.command.trim()) {
    throw new Error('MCP server command is required for stdio transport.');
  }
  if (
    input.args !== undefined &&
    input.args !== null &&
    (!Array.isArray(input.args) ||
      !input.args.every((x) => typeof x === 'string'))
  ) {
    throw new Error('args must be an array of strings (or null).');
  }
  if ('url' in input && input.url != null && input.transport === 'stdio') {
    throw new Error('stdio transport must not set a server url.');
  }
  return {
    command: input.command,
    args: input.args ?? [],
  };
}

/** Build the exact options object passed to StdioClientTransport by mcp_manager. */
export function buildStdioTransportOptions(input) {
  const { command, args } = validateCreateServerInput(input);
  return { command, args, env: undefined };
}

/**
 * Deep-link prefill uses payload.config.type (not transport) and splits
 * payload.config.command on plain spaces before refilling Command and Args.
 */
export function buildDeepLinkPrefill(commandLine, name = 'knolo') {
  if (typeof commandLine !== 'string' || !commandLine.trim()) {
    throw new Error('Deep-link stdio command must be a non-empty string.');
  }
  return { name, config: { type: 'stdio', command: commandLine } };
}

export function prefillCommandAndArgsFromDeepLink(payload) {
  if (!payload || payload.config?.type !== 'stdio') {
    throw new Error('Deep-link payload must use config.type === "stdio".');
  }
  const [command, ...rest] = payload.config.command.split(' ');
  return { command, argsText: rest.join(' ') };
}
