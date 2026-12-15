import { readFile } from 'node:fs/promises';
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
  /**
   * Written into knolo-mcp.json on every build, so a rebuild (build, watch,
   * autoRebuild) keeps it. Absent means legacy-v1.
   */
  textMatcher?: BoxTextMatcher;
  configPath?: string;
};

export type BoxTextMatcher = 'legacy-v1' | 'unicode-nfkc-v2';

// A copy of a configuration value that holds only its own data: records
// become null-prototype records of their own enumerable string keys, arrays
// new arrays of their own indices, both written with Object.defineProperty.
// Each property is read once, through its own descriptor; an accessor is
// rejected without being called. So a key that the input does not own (for
// example an optional key on a polluted Object.prototype, such as grokHome or
// autoRebuild) is never seen by the validation or by the code that uses the
// copy, and no inherited setter runs. Built-ins captured when the module
// loads.
const configOwnKeysV1 = Reflect.ownKeys;
const configDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const configDefineV1 = Object.defineProperty;
const configCreateV1 = Object.create;
const configIsArrayV1 = Array.isArray;
const configHasOwnV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;
const CONFIG_MAX_DEPTH_V1 = 64;

function failConfigV1(message: string, _topKey: string): never {
  throw new BoxError('BOX_CONFIG', message);
}

function defineConfigFieldV1(
  target: object,
  key: string,
  value: unknown
): void {
  const descriptor = configCreateV1(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = true;
  descriptor.configurable = true;
  configDefineV1(target, key, descriptor);
}

function configFieldPathV1(at: string, key: string): string {
  return at ? at + '.' + key : key;
}

function configDataFieldV1(source: object, key: string, at: string): unknown {
  const descriptor = configDescriptorV1(source, key);
  if (descriptor === undefined) return undefined;
  if (!configHasOwnV1(descriptor, 'value'))
    failConfigV1(
      configFieldPathV1(at, key) + ' must be a data property, not an accessor.',
      at === '' ? key : ''
    );
  return descriptor.value;
}

function ownConfigDataV1(value: unknown, at = '', depth = 0): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth >= CONFIG_MAX_DEPTH_V1)
    failConfigV1((at || 'config') + ' is nested too deeply.', '');
  if (configIsArrayV1(value)) {
    const length = configDataFieldV1(value, 'length', at) as number;
    const copy: unknown[] = [];
    for (let index = 0; index < length; index++) {
      const key = String(index);
      defineConfigFieldV1(
        copy,
        key,
        ownConfigDataV1(
          configDataFieldV1(value, key, at),
          configFieldPathV1(at, key),
          depth + 1
        )
      );
    }
    return copy;
  }
  const copy = configCreateV1(null) as Record<string, unknown>;
  const keys = configOwnKeysV1(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (typeof key !== 'string') continue;
    const descriptor = configDescriptorV1(value, key);
    if (descriptor === undefined || descriptor.enumerable !== true) continue;
    if (!configHasOwnV1(descriptor, 'value'))
      failConfigV1(
        configFieldPathV1(at, key) +
          ' must be a data property, not an accessor.',
        at === '' ? key : ''
      );
    defineConfigFieldV1(
      copy,
      key,
      ownConfigDataV1(descriptor.value, configFieldPathV1(at, key), depth + 1)
    );
  }
  return copy;
}

const AGENT_ID = /^[a-zA-Z0-9_.-]+$/u;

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
  const grokHome = path.resolve(
    expandPath(env.GROK_HOME?.trim() || path.join(home, '.grok'), home, '')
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
  if (!configPath) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      (await readFile(configPath, 'utf8')).replace(/^\uFEFF/, '')
    );
  } catch {
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BoxError('BOX_CONFIG', 'Box config must be a JSON object.');
  }
  // Only the file's own data properties, in null-prototype records: an
  // optional key the file does not set (grokHome, output, scopes,
  // autoRebuild...) is never read from a polluted Object.prototype.
  const record = ownConfigDataV1(parsed) as Record<string, unknown>;
  // Relative paths in the file are relative to the file, not to the shell
  // that runs the command. The MCP autoRebuild hook and a background watch
  // start from another working directory with the same --config path.
  const configDir = path.dirname(path.resolve(configPath));
  const grokHome = path.resolve(
    configDir,
    expandPath(
      typeof record.grokHome === 'string' ? record.grokHome : base.grokHome,
      home,
      base.grokHome
    )
  );
  const identity = resolveIdentity(record, env);
  const textMatcher = Object.hasOwn(record, 'textMatcher')
    ? checkedTextMatcher(record.textMatcher)
    : undefined;
  const agents =
    record.agents === undefined ? base.agents : agentList(record.agents);
  const scopes = defaultScopes(grokHome);
  if (record.scopes !== undefined) {
    if (
      !record.scopes ||
      typeof record.scopes !== 'object' ||
      Array.isArray(record.scopes)
    ) {
      throw new BoxError('BOX_CONFIG', 'scopes must be an object.');
    }
    const incoming = record.scopes as Record<string, unknown>;
    for (const name of SCOPE_NAMES) {
      if (incoming[name] === undefined) continue;
      scopes[name] = {
        roots: rootList(incoming[name], home, grokHome, configDir),
      };
    }
  }
  return {
    output: path.resolve(
      configDir,
      expandPath(
        typeof record.output === 'string' ? record.output : base.output,
        home,
        grokHome
      )
    ),
    grokHome,
    agents,
    agentId: identity.agentId,
    ...(identity.sessionId ? { sessionId: identity.sessionId } : {}),
    autoRebuild: identity.autoRebuild,
    ...(textMatcher ? { textMatcher } : {}),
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
  const value = env.KNOLO_BOX_AGENT_ID?.trim();
  return value ? checkedAgentId(value, 'KNOLO_BOX_AGENT_ID') : 'box';
}

function envSessionId(env: NodeJS.ProcessEnv): string | undefined {
  const value = env.KNOLO_BOX_SESSION_ID?.trim();
  return value ? checkedSessionId(value, 'KNOLO_BOX_SESSION_ID') : undefined;
}

function envAutoRebuild(env: NodeJS.ProcessEnv): boolean {
  const value = env.KNOLO_BOX_AUTO_REBUILD?.trim();
  if (!value) return false;
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  throw new BoxError(
    'BOX_CONFIG',
    'KNOLO_BOX_AUTO_REBUILD must be true or false.'
  );
}

function checkedAgentId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !AGENT_ID.test(value)) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be letters, digits, dot, underscore, or hyphen.`
    );
  }
  return value;
}

function checkedSessionId(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new BoxError('BOX_CONFIG', `${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 256) {
    throw new BoxError('BOX_CONFIG', `${label} must be 1 to 256 characters.`);
  }
  return trimmed;
}

function checkedTextMatcher(value: unknown): BoxTextMatcher {
  if (value !== 'legacy-v1' && value !== 'unicode-nfkc-v2') {
    throw new BoxError(
      'BOX_CONFIG',
      "textMatcher must be 'legacy-v1' or 'unicode-nfkc-v2'."
    );
  }
  return value;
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
  const agents = value.map((item) => {
    if (typeof item !== 'string' || !AGENT_ID.test(item)) {
      throw new BoxError(
        'BOX_CONFIG',
        'Each agent id must be letters, digits, dot, underscore, or hyphen.'
      );
    }
    return item;
  });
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
  const roots = (value as { roots?: unknown }).roots;
  if (!Array.isArray(roots)) {
    throw new BoxError('BOX_CONFIG', 'Each scope needs a roots list.');
  }
  return roots.map((item) => {
    if (typeof item !== 'string' || item.length === 0) {
      throw new BoxError('BOX_CONFIG', 'Scope roots must be paths.');
    }
    return path.resolve(configDir, expandPath(item, home, grokHome));
  });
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
  if (withHome.startsWith('~/')) return path.join(home, withHome.slice(2));
  return withHome;
}
