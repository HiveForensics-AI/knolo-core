// Pure-JS validator for Quarkus LangChain4j MCP stdio application.properties.
import path from 'node:path';

export const PINNED_MCP_PACKAGE = '@knolo/mcp@0.2.7';

const SECRET_KEY_RE = /(?:api[-_.]?key|secret|password|token)/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isAbsoluteConfigPath(candidate) {
  return path.posix.isAbsolute(candidate) || path.win32.isAbsolute(candidate);
}

export function parseQuarkusMcpProperties(rawText, clientName = 'knolo') {
  if (typeof rawText !== 'string' || rawText.includes('\0')) {
    throw new TypeError('Properties input must be a string without NUL bytes.');
  }
  if (
    typeof clientName !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,31}$/.test(clientName)
  ) {
    throw new TypeError('clientName must be a lowercase slug.');
  }

  const entries = Object.create(null);
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      throw new TypeError(`Invalid properties line: ${trimmed}`);
    }
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!key || FORBIDDEN_KEYS.has(key)) {
      throw new TypeError(`Forbidden property key: ${key}`);
    }
    if (SECRET_KEY_RE.test(key)) {
      throw new TypeError(`Properties must not embed credentials (${key}).`);
    }
    entries[key] = value;
  }

  const prefix = `quarkus.langchain4j.mcp.${clientName}.`;
  const transport = entries[`${prefix}transport-type`];
  if (transport !== 'stdio') {
    throw new TypeError(`${prefix}transport-type must be "stdio".`);
  }
  const rawCommand = entries[`${prefix}command`];
  if (typeof rawCommand !== 'string' || !rawCommand) {
    throw new TypeError(`${prefix}command must be set.`);
  }
  const tokens = rawCommand.split(',').map((part) => part.trim());
  if (
    tokens.length !== 5 ||
    tokens[0] !== 'npx' ||
    tokens[1] !== '-y' ||
    tokens[2] !== PINNED_MCP_PACKAGE ||
    tokens[3] !== '--config' ||
    !isAbsoluteConfigPath(tokens[4])
  ) {
    throw new TypeError(
      `${prefix}command must be npx,-y,${PINNED_MCP_PACKAGE},--config,<absolute-path>.`
    );
  }

  return {
    clientName,
    transport,
    command: tokens[0],
    args: tokens.slice(1),
    configPath: tokens[4],
  };
}
