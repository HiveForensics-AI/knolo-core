import { readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BoxError } from './errors.js';

export const SCOPE_NAMES = [
  'files',
  'skills',
  'memory',
  'transcripts',
] as const;

export type BoxScopeName = (typeof SCOPE_NAMES)[number];

export type BoxConfig = {
  output: string;
  grokHome: string;
  agents: string[];
  scopes: Record<BoxScopeName, { roots: string[] }>;
  agentId?: string;
  sessionId?: string;
  autoRebuild?: boolean;
  configPath?: string;
};

const AGENT_ID = /^[a-zA-Z0-9_.-]+$/u;
const MAX_BOX_CONFIG_BYTES = 1024 * 1024;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

const SAFE_SCOPE_KEY = /^[a-zA-Z0-9_.-]{1,64}$/;
const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function shownValue(value: string): string {
  const cleaned = value
    .replace(ANSI_ESCAPE, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim();
  if (cleaned.length === 0) return '(unprintable)';
  return cleaned.length > 64 ? `${cleaned.slice(0, 64)}...` : cleaned;
}

function shownScopeKey(key: string): string {
  return SAFE_SCOPE_KEY.test(key) ? key : shownValue(key);
}

function pathFailureReason(value: unknown): string {
  if (typeof value !== 'string') return `Got ${describeType(value)}.`;
  if (value.includes('\0')) return 'Must not contain NUL bytes.';
  return 'Must not be blank.';
}

function ownEnvString(env: NodeJS.ProcessEnv, key: string): string | undefined {
  if (!env || typeof env !== 'object' || !Object.hasOwn(env, key)) {
    return undefined;
  }
  const value = env[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new BoxError(
      'BOX_CONFIG',
      `${key} must be a string. Got ${describeType(value)}.`
    );
  }
  return value;
}

function defaultScopes(
  grokHome: string
): Record<BoxScopeName, { roots: string[] }> {
  return {
    files: { roots: [] },
    skills: {
      roots: [
        path.join(grokHome, 'skills'),
        path.join(grokHome, 'bundled', 'skills'),
      ],
    },
    memory: { roots: [path.join(grokHome, 'memory-v2')] },
    transcripts: { roots: [path.join(grokHome, 'sessions')] },
  };
}

export function defaultBoxConfig(
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): BoxConfig {
  const envGrokHome = ownEnvString(env, 'GROK_HOME')?.trim();
  if (envGrokHome && envGrokHome.includes('\0')) {
    throw new BoxError('BOX_CONFIG', 'GROK_HOME must not contain NUL bytes.');
  }
  const grokHome = path.resolve(
    expandPath(envGrokHome || path.join(home, '.grok'), home, '')
  );
  const identity = resolveIdentity({}, env);
  return {
    output: path.join(home, '.knolo', 'box'),
    grokHome,
    agents: ['box'],
    agentId: identity.agentId,
    ...(identity.sessionId ? { sessionId: identity.sessionId } : {}),
    autoRebuild: identity.autoRebuild,
    scopes: defaultScopes(grokHome),
  };
}

export async function loadBoxConfig(
  configPath: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir()
): Promise<BoxConfig> {
  const base = defaultBoxConfig(env, home);
  if (configPath === undefined || configPath === '') return base;
  if (
    typeof configPath !== 'string' ||
    !configPath.trim() ||
    configPath.includes('\0')
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      `Box config path must be a valid path. ${pathFailureReason(configPath)}`
    );
  }
  let bytes: Uint8Array;
  try {
    const info = await stat(configPath);
    if (!info.isFile()) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config ${configPath} must be a regular file.`
      );
    }
    if (info.size > MAX_BOX_CONFIG_BYTES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes). Got ${info.size} bytes.`
      );
    }
    bytes = new Uint8Array(await readFile(configPath));
    if (bytes.byteLength > MAX_BOX_CONFIG_BYTES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes). Got ${bytes.byteLength} bytes.`
      );
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  let text: string;
  try {
    text = FATAL_UTF8_DECODER.decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    throw new BoxError(
      'BOX_CONFIG',
      `Box config ${configPath} is not valid UTF-8.`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BoxError(
      'BOX_CONFIG',
      `Could not read ${configPath}. Invalid JSON.`
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BoxError(
      'BOX_CONFIG',
      `Box config must be a JSON object. Got ${describeType(parsed)}.`
    );
  }
  const record = parsed as Record<string, unknown>;
  // Relative paths in the file are relative to the file, not to the shell
  // that runs the command. The MCP autoRebuild hook and a background watch
  // start from another working directory with the same --config path.
  const configDir = path.dirname(path.resolve(configPath));
  const rawGrokHome = Object.hasOwn(record, 'grokHome')
    ? checkedPathString(record.grokHome, 'grokHome')
    : base.grokHome;
  const grokHome = path.resolve(
    configDir,
    expandPath(rawGrokHome, home, base.grokHome)
  );
  const identity = resolveIdentity(record, env);
  const agents = Object.hasOwn(record, 'agents')
    ? agentList(record.agents)
    : base.agents;
  const scopes = defaultScopes(grokHome);
  if (Object.hasOwn(record, 'scopes') && record.scopes !== undefined) {
    if (
      !record.scopes ||
      typeof record.scopes !== 'object' ||
      Array.isArray(record.scopes)
    ) {
      throw new BoxError(
        'BOX_CONFIG',
        `scopes must be an object. Got ${describeType(record.scopes)}.`
      );
    }
    const incoming = record.scopes as Record<string, unknown>;
    const allowedScopes = new Set<string>(SCOPE_NAMES);
    for (const key of Object.keys(incoming)) {
      if (!allowedScopes.has(key)) {
        throw new BoxError(
          'BOX_CONFIG',
          `Unknown scope "${shownScopeKey(key)}". Expected one of: ${SCOPE_NAMES.join(', ')}.`
        );
      }
    }
    for (const name of SCOPE_NAMES) {
      if (!Object.hasOwn(incoming, name) || incoming[name] === undefined)
        continue;
      scopes[name] = {
        roots: rootList(incoming[name], name, home, grokHome, configDir),
      };
    }
  }
  const rawOutput = Object.hasOwn(record, 'output')
    ? checkedPathString(record.output, 'output')
    : base.output;
  return {
    output: path.resolve(configDir, expandPath(rawOutput, home, grokHome)),
    grokHome,
    agents,
    agentId: identity.agentId,
    ...(identity.sessionId ? { sessionId: identity.sessionId } : {}),
    autoRebuild: identity.autoRebuild,
    configPath: path.resolve(configPath),
    scopes,
  };
}

function resolveIdentity(
  record: Record<string, unknown>,
  env: NodeJS.ProcessEnv
): { agentId: string; sessionId?: string; autoRebuild: boolean } {
  const agentId = Object.hasOwn(record, 'agentId')
    ? checkedAgentId(record.agentId, 'agentId')
    : envAgentId(env);
  const sessionId = Object.hasOwn(record, 'sessionId')
    ? checkedSessionId(record.sessionId, 'sessionId')
    : envSessionId(env);
  return {
    agentId,
    ...(sessionId ? { sessionId } : {}),
    autoRebuild: Object.hasOwn(record, 'autoRebuild')
      ? checkedAutoRebuild(record.autoRebuild)
      : envAutoRebuild(env),
  };
}

function envAgentId(env: NodeJS.ProcessEnv): string {
  const value = ownEnvString(env, 'KNOLO_BOX_AGENT_ID')?.trim();
  return value ? checkedAgentId(value, 'KNOLO_BOX_AGENT_ID') : 'box';
}

function envSessionId(env: NodeJS.ProcessEnv): string | undefined {
  const value = ownEnvString(env, 'KNOLO_BOX_SESSION_ID')?.trim();
  return value ? checkedSessionId(value, 'KNOLO_BOX_SESSION_ID') : undefined;
}

function envAutoRebuild(env: NodeJS.ProcessEnv): boolean {
  const value = ownEnvString(env, 'KNOLO_BOX_AUTO_REBUILD')?.trim();
  if (!value) return false;
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  throw new BoxError(
    'BOX_CONFIG',
    `KNOLO_BOX_AUTO_REBUILD must be true or false. Got "${shownValue(value)}".`
  );
}

function checkedPathString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be a non-empty path. ${pathFailureReason(value)}`
    );
  }
  return value;
}

function checkedAgentId(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be letters, digits, dot, underscore, or hyphen, and not "." or "..". Got ${describeType(value)}.`
    );
  }
  if (value === '.' || value === '..') {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be letters, digits, dot, underscore, or hyphen, and not "." or "..". Got "${value}".`
    );
  }
  if (!AGENT_ID.test(value)) {
    const detail = value.trim()
      ? `Got "${shownValue(value)}".`
      : 'Must not be blank.';
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be letters, digits, dot, underscore, or hyphen, and not "." or "..". ${detail}`
    );
  }
  return value;
}

function checkedSessionId(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be a string. Got ${describeType(value)}.`
    );
  }
  const trimmed = value.trim();
  if (trimmed.includes('\0')) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be 1 to 256 characters. Must not contain NUL bytes.`
    );
  }
  if (trimmed.length < 1) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be 1 to 256 characters. Must not be blank.`
    );
  }
  if (trimmed.length > 256) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be 1 to 256 characters. Got ${trimmed.length} characters.`
    );
  }
  return trimmed;
}

function checkedAutoRebuild(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new BoxError(
      'BOX_CONFIG',
      `autoRebuild must be true or false. Got ${describeType(value)}.`
    );
  }
  return value;
}

function agentList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new BoxError(
      'BOX_CONFIG',
      `agents must be a non-empty list. Got ${describeType(value)}.`
    );
  }
  if (value.length === 0) {
    throw new BoxError(
      'BOX_CONFIG',
      'agents must be a non-empty list. Received an empty array.'
    );
  }
  const agents: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.hasOwn(value, i)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..". agents[${i}] is missing.`
      );
    }
    const item = value[i];
    if (typeof item !== 'string') {
      throw new BoxError(
        'BOX_CONFIG',
        `Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..". agents[${i}] must be a string, got ${describeType(item)}.`
      );
    }
    if (item === '.' || item === '..') {
      throw new BoxError(
        'BOX_CONFIG',
        `Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..". agents[${i}] must not be "${item}".`
      );
    }
    if (!AGENT_ID.test(item)) {
      const detail = item.trim()
        ? `agents[${i}] ("${shownValue(item)}") contains unsupported characters.`
        : `agents[${i}] must not be blank.`;
      throw new BoxError(
        'BOX_CONFIG',
        `Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..". ${detail}`
      );
    }
    agents.push(item);
  }
  return [...new Set(agents)];
}

function rootList(
  value: unknown,
  scopeName: BoxScopeName,
  home: string,
  grokHome: string,
  configDir: string
): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BoxError(
      'BOX_CONFIG',
      `Each scope must be an object. scopes.${scopeName} got ${describeType(value)}.`
    );
  }
  const roots = Object.hasOwn(value, 'roots')
    ? (value as { roots?: unknown }).roots
    : undefined;
  if (!Array.isArray(roots)) {
    throw new BoxError(
      'BOX_CONFIG',
      `Each scope needs a roots list. scopes.${scopeName}.roots must be an array, got ${describeType(roots)}.`
    );
  }
  const resolved: string[] = [];
  for (let i = 0; i < roots.length; i += 1) {
    if (!Object.hasOwn(roots, i)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Scope roots must be paths. scopes.${scopeName}.roots[${i}] is missing.`
      );
    }
    const item = roots[i];
    if (typeof item !== 'string' || !item.trim() || item.includes('\0')) {
      throw new BoxError(
        'BOX_CONFIG',
        `Scope roots must be paths. scopes.${scopeName}.roots[${i}] is invalid: ${pathFailureReason(item)}`
      );
    }
    resolved.push(path.resolve(configDir, expandPath(item, home, grokHome)));
  }
  return resolved;
}

export function expandPath(
  input: string,
  home: string,
  grokHome: string
): string {
  const withHome = input
    .replaceAll('${GROK_HOME}', grokHome)
    .replaceAll('$GROK_HOME', grokHome);
  if (withHome === '~') return home;
  if (withHome.startsWith('~/') || withHome.startsWith('~\\'))
    return path.join(home, withHome.slice(2));
  return withHome;
}
