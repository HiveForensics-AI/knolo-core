import { readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BoxError } from './errors.js';
import { canonicalBoxPath, storedBoxPath } from './paths.js';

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

const CONFIG_FIELDS: readonly string[] = [
  'output',
  'grokHome',
  'agents',
  'agentId',
  'sessionId',
  'autoRebuild',
  'scopes',
  'note',
];
const AGENT_ID = /^[a-zA-Z0-9_.-]+$/u;
const MAX_BOX_CONFIG_BYTES = 1024 * 1024;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function ownEnvString(env: NodeJS.ProcessEnv, key: string): string | undefined {
  if (!env || typeof env !== 'object' || !Object.hasOwn(env, key)) {
    return undefined;
  }
  const value = env[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new BoxError('BOX_CONFIG', `${key} must be a string.`);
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
        storedBoxPath(path.join(grokHome, 'skills')),
        storedBoxPath(path.join(grokHome, 'bundled', 'skills')),
      ],
    },
    memory: { roots: [storedBoxPath(path.join(grokHome, 'memory-v2'))] },
    transcripts: { roots: [storedBoxPath(path.join(grokHome, 'sessions'))] },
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
  const grokHome = storedBoxPath(
    expandPath(envGrokHome || path.join(home, '.grok'), home, '')
  );
  const identity = resolveIdentity({}, env);
  return {
    output: storedBoxPath(path.join(home, '.knolo', 'box')),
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
    throw new BoxError('BOX_CONFIG', 'Box config path must be a valid path.');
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
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
      );
    }
    bytes = new Uint8Array(await readFile(configPath));
    if (bytes.byteLength > MAX_BOX_CONFIG_BYTES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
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
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BoxError('BOX_CONFIG', 'Box config must be a JSON object.');
  }
  const record = parsed as Record<string, unknown>;
  rejectUnknownConfigFields(record);
  // Relative paths in the file are relative to the file, not to the shell
  // that runs the command. The MCP autoRebuild hook and a background watch
  // start from another working directory with the same --config path.
  const configDir = path.dirname(canonicalBoxPath(configPath));
  const rawGrokHome = Object.hasOwn(record, 'grokHome')
    ? checkedPathString(record.grokHome, 'grokHome')
    : base.grokHome;
  const grokHome = storedBoxPath(
    path.resolve(configDir, expandPath(rawGrokHome, home, base.grokHome))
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
      throw new BoxError('BOX_CONFIG', 'scopes must be an object.');
    }
    const incoming = record.scopes as Record<string, unknown>;
    const allowedScopes = new Set<string>(SCOPE_NAMES);
    for (const key of Object.keys(incoming)) {
      if (!allowedScopes.has(key)) {
        throw new BoxError('BOX_CONFIG', `Unknown scope "${key}".`);
      }
    }
    for (const name of SCOPE_NAMES) {
      if (!Object.hasOwn(incoming, name) || incoming[name] === undefined)
        continue;
      scopes[name] = {
        roots: rootList(incoming[name], home, grokHome, configDir),
      };
    }
  }
  const rawOutput = Object.hasOwn(record, 'output')
    ? checkedPathString(record.output, 'output')
    : base.output;
  return {
    output: storedBoxPath(
      path.resolve(configDir, expandPath(rawOutput, home, grokHome))
    ),
    grokHome,
    agents,
    agentId: identity.agentId,
    ...(identity.sessionId ? { sessionId: identity.sessionId } : {}),
    autoRebuild: identity.autoRebuild,
    configPath: storedBoxPath(configPath),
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
    'KNOLO_BOX_AUTO_REBUILD must be true or false.'
  );
}

/**
 * With a misspelled `scopes`, the defaults would index memory and sessions, and
 * a field that a scope does not have, such as `exclude`, would exclude nothing.
 */
export function rejectUnknownConfigFields(
  record: Record<string, unknown>
): void {
  let problem: string | undefined;
  try {
    problem = unknownConfigField(record);
  } catch {
    problem = 'Box config has a field that cannot be read.';
  }
  if (problem) throw new BoxError('BOX_CONFIG', problem);
}

function unknownConfigField(
  record: Record<string, unknown>
): string | undefined {
  // `loadBoxConfig` returns `configPath`, so a saved BoxConfig has it.
  const { configPath: _path, ...fields } = record;
  const problem = unknownField(fields, CONFIG_FIELDS, 'Box config');
  const scopes = fields.scopes;
  if (problem || !scopes || typeof scopes !== 'object') return problem;
  for (const [name, scope] of Object.entries(scopes)) {
    if (scope && typeof scope === 'object' && !Array.isArray(scope)) {
      const inScope = unknownField(scope, ['roots'], `scope "${name}"`);
      if (inScope) return inScope;
    }
  }
  return undefined;
}

function unknownField(
  record: object,
  known: readonly string[],
  label: string
): string | undefined {
  const key = Object.keys(record).find((name) => !known.includes(name));
  return key === undefined
    ? undefined
    : `Unknown field "${key}" in ${label}. Known fields: ${known.join(', ')}.`;
}

function checkedPathString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new BoxError('BOX_CONFIG', `${label} must be a non-empty path.`);
  }
  return value;
}

function checkedAgentId(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    !AGENT_ID.test(value) ||
    value === '.' ||
    value === '..'
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be letters, digits, dot, underscore, or hyphen, and not "." or "..".`
    );
  }
  return value;
}

function checkedSessionId(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new BoxError('BOX_CONFIG', `${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 256 || trimmed.includes('\0')) {
    throw new BoxError('BOX_CONFIG', `${label} must be 1 to 256 characters.`);
  }
  return trimmed;
}

function checkedAutoRebuild(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new BoxError('BOX_CONFIG', 'autoRebuild must be true or false.');
  }
  return value;
}

function agentList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new BoxError('BOX_CONFIG', 'agents must be a non-empty list.');
  }
  const agents: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.hasOwn(value, i)) {
      throw new BoxError(
        'BOX_CONFIG',
        'Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..".'
      );
    }
    const item = value[i];
    if (
      typeof item !== 'string' ||
      !AGENT_ID.test(item) ||
      item === '.' ||
      item === '..'
    ) {
      throw new BoxError(
        'BOX_CONFIG',
        'Each agent id must be letters, digits, dot, underscore, or hyphen, and not "." or "..".'
      );
    }
    agents.push(item);
  }
  return [...new Set(agents)];
}

function rootList(
  value: unknown,
  home: string,
  grokHome: string,
  configDir: string
): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BoxError('BOX_CONFIG', 'Each scope must be an object.');
  }
  const roots = Object.hasOwn(value, 'roots')
    ? (value as { roots?: unknown }).roots
    : undefined;
  if (!Array.isArray(roots)) {
    throw new BoxError('BOX_CONFIG', 'Each scope needs a roots list.');
  }
  const resolved: string[] = [];
  for (let i = 0; i < roots.length; i += 1) {
    if (!Object.hasOwn(roots, i)) {
      throw new BoxError('BOX_CONFIG', 'Scope roots must be paths.');
    }
    const item = roots[i];
    if (typeof item !== 'string' || !item.trim() || item.includes('\0')) {
      throw new BoxError('BOX_CONFIG', 'Scope roots must be paths.');
    }
    resolved.push(
      storedBoxPath(path.resolve(configDir, expandPath(item, home, grokHome)))
    );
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
