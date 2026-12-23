import {
  lstat,
  mkdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { defaultBoxConfig, expandPath, type BoxConfig } from './config.js';
import { isDeniedInitPath } from './deny.js';
import { BoxError } from './errors.js';

export const WORKFLOW_CANDIDATES = [
  'agent-data/workflows',
  'sand-data/workflows',
] as const;

export const MANAGED_CANDIDATES = [
  'agent-data/managed-skills/skills',
  'sand-data/managed-skills/skills',
] as const;

export const MEMORY_CANDIDATES = [
  'memory-v2',
  'agent-data/memory-v2',
  'sand-data/memory-v2',
] as const;

export const TRANSCRIPT_CANDIDATES = [
  'sessions',
  'agent-data/sessions',
  'sand-data/sessions',
] as const;

const AGENT_ID = /^(?!\.\.?$)[a-zA-Z0-9_.-]+$/u;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_BOX_CONFIG_BYTES = 1024 * 1024;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function assertPathString(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0')
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must be a non-empty NUL-free path.`
    );
  }
  return value;
}

function assertOptionalPathString(
  value: unknown,
  label: string
): string | undefined {
  if (value === undefined) return undefined;
  return assertPathString(value, label);
}

function snapshotInitRequest(raw: InitRequest): InitRequest {
  if (!isPlainRecord(raw)) {
    throw new BoxError('BOX_CONFIG', 'initBox request must be a plain object.');
  }
  const configPath = assertPathString(
    ownField(raw, 'configPath'),
    'configPath'
  );
  const home = assertPathString(ownField(raw, 'home'), 'home');
  const rawRoots = ownField(raw, 'roots');
  if (!isArraySafe(rawRoots)) {
    throw new BoxError('BOX_CONFIG', 'roots must be an array of paths.');
  }
  let len: number;
  try {
    len = rawRoots.length;
  } catch {
    throw new BoxError('BOX_CONFIG', 'roots must be an array of paths.');
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new BoxError('BOX_CONFIG', 'roots must be an array of paths.');
  }
  const roots: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let present: boolean;
    let entry: unknown;
    try {
      present = Reflect.apply(HAS_OWN, rawRoots, [i]) as boolean;
      entry = present ? rawRoots[i] : undefined;
    } catch {
      throw new BoxError('BOX_CONFIG', 'roots must be an array of paths.');
    }
    if (!present) {
      throw new BoxError('BOX_CONFIG', 'roots must not be sparse.');
    }
    roots.push(assertPathString(entry, 'root'));
  }
  let endLen: number;
  try {
    endLen = rawRoots.length;
  } catch {
    throw new BoxError('BOX_CONFIG', 'roots must not mutate.');
  }
  if (endLen !== len) {
    throw new BoxError('BOX_CONFIG', 'roots must not mutate.');
  }
  const rawEnv = ownField(raw, 'env');
  const safeEnv = isPlainRecord(rawEnv)
    ? (rawEnv as NodeJS.ProcessEnv)
    : undefined;
  const rawAgentId = ownField(raw, 'agentId');
  if (rawAgentId !== undefined && typeof rawAgentId !== 'string') {
    throw new BoxError('BOX_CONFIG', 'agentId must be a string when provided.');
  }
  return {
    configPath,
    roots,
    skills: assertOptionalPathString(ownField(raw, 'skills'), 'skills'),
    managedSkills: assertOptionalPathString(
      ownField(raw, 'managedSkills'),
      'managedSkills'
    ),
    memory: assertOptionalPathString(ownField(raw, 'memory'), 'memory'),
    transcripts: assertOptionalPathString(
      ownField(raw, 'transcripts'),
      'transcripts'
    ),
    files: assertOptionalPathString(ownField(raw, 'files'), 'files'),
    home,
    env: safeEnv,
    tolerant: ownField(raw, 'tolerant') === true,
    agentId: rawAgentId,
    autoRebuild: ownField(raw, 'autoRebuild') === true,
    hubSkills: assertOptionalPathString(
      ownField(raw, 'hubSkills'),
      'hubSkills'
    ),
    force: ownField(raw, 'force') === true,
    merge: ownField(raw, 'merge') === true,
  };
}

export type InitRequest = {
  configPath: string;
  roots: string[];
  skills?: string;
  managedSkills?: string;
  memory?: string;
  transcripts?: string;
  files?: string;
  home: string;
  env?: NodeJS.ProcessEnv;
  tolerant?: boolean;
  agentId?: string;
  autoRebuild?: boolean;
  hubSkills?: string;
  force?: boolean;
  merge?: boolean;
};

export type InitResult = BoxConfig & { reports: string[] };

export async function initBox(rawRequest: InitRequest): Promise<InitResult> {
  const request = snapshotInitRequest(rawRequest);
  if (request.force === true && request.merge === true) {
    throw new BoxError('BOX_CONFIG', 'Pass either --merge or --force.');
  }
  // --force replaces the file. A malformed config must not block that.
  const existing =
    request.force === true
      ? undefined
      : await readConfigFile(request.configPath);
  if (existing && request.merge !== true && request.force !== true) {
    throw new BoxError(
      'BOX_CONFIG',
      `Config already exists: ${request.configPath}. Pass --force to replace it.`
    );
  }
  if (request.merge === true && !existing) {
    throw new BoxError(
      'BOX_CONFIG',
      `No config to merge at ${request.configPath}.`
    );
  }
  const base = defaultBoxConfig(request.env ?? process.env, request.home);
  const scanRoots = [
    ...new Set([
      ...request.roots.map((root) => path.resolve(root)),
      base.grokHome,
    ]),
  ];
  const workflows = await resolveRole(
    'workflows',
    WORKFLOW_CANDIDATES,
    scanRoots,
    request.skills,
    request.tolerant === true,
    '--skills'
  );
  const managed = await resolveRole(
    'managed skills',
    MANAGED_CANDIDATES,
    scanRoots,
    request.managedSkills,
    request.tolerant === true,
    '--managed-skills'
  );
  const memory = await resolveOptional(
    'memory',
    MEMORY_CANDIDATES,
    scanRoots,
    request.memory
  );
  const transcripts = await resolveOptional(
    'transcripts',
    TRANSCRIPT_CANDIDATES,
    scanRoots,
    request.transcripts
  );
  const files = await resolveFiles(request.files);
  const agentId =
    request.agentId !== undefined ? checkedAgentId(request.agentId) : undefined;
  const skillRoots = [...workflows.roots, ...managed.roots];
  if (request.hubSkills !== undefined) {
    await mkdir(request.hubSkills, { recursive: true, mode: 0o700 });
    const real = await realpath(request.hubSkills);
    if (!hubSkillsAllowed(real)) {
      throw new BoxError(
        'BOX_CONFIG',
        `hub skills path ${request.hubSkills} resolves to a denied path.`
      );
    }
    skillRoots.push(real);
  }
  const config: BoxConfig = {
    output: base.output,
    grokHome: base.grokHome,
    agents: ['box'],
    ...(agentId !== undefined ? { agentId } : {}),
    ...(request.autoRebuild === true ? { autoRebuild: true } : {}),
    scopes: {
      files: { roots: files.roots },
      skills: { roots: [...new Set(skillRoots)] },
      memory: { roots: memory.roots },
      transcripts: { roots: transcripts.roots },
    },
  };
  const stored =
    request.merge === true && existing
      ? await mergeConfig(existing, config, request.home, request.configPath)
      : config;
  await mkdir(path.dirname(request.configPath), {
    recursive: true,
    mode: 0o700,
  });
  await writeFile(request.configPath, `${JSON.stringify(stored, null, 2)}\n`, {
    mode: 0o600,
  });
  const reports = [memory.report, transcripts.report, files.report];
  if (request.tolerant === true) {
    for (const report of [workflows.report, managed.report]) {
      if (report) reports.push(report);
    }
  }
  return {
    output: stringField(stored, 'output', config.output),
    grokHome: stringField(stored, 'grokHome', config.grokHome),
    agents: agentsField(stored, config.agents),
    scopes: scopesField(stored, config.scopes),
    ...(stringField(stored, 'agentId', '')
      ? { agentId: stringField(stored, 'agentId', '') }
      : {}),
    ...(stored.autoRebuild === true ? { autoRebuild: true as const } : {}),
    reports,
  };
}

async function readConfigFile(
  configPath: string
): Promise<Record<string, unknown> | undefined> {
  let bytes: Buffer;
  try {
    const info = await stat(configPath);
    if (info.size > MAX_BOX_CONFIG_BYTES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
      );
    }
    bytes = await readFile(configPath);
  } catch (error) {
    if (error instanceof BoxError) throw error;
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return undefined;
    }
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  let text: string;
  try {
    text = FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BoxError('BOX_CONFIG', 'Box config must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function stringField(
  stored: BoxConfig | Record<string, unknown>,
  key: string,
  fallback: string
): string {
  const value = ownField(stored as Record<string, unknown>, key);
  return typeof value === 'string' ? value : fallback;
}

function isDenseStringArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.hasOwn(value, i) || typeof value[i] !== 'string') return false;
  }
  return true;
}

function agentsField(
  stored: BoxConfig | Record<string, unknown>,
  fallback: string[]
): string[] {
  const value = ownField(stored as Record<string, unknown>, 'agents');
  if (!isDenseStringArray(value)) {
    return fallback;
  }
  return value;
}

function scopesField(
  stored: BoxConfig | Record<string, unknown>,
  fallback: BoxConfig['scopes']
): BoxConfig['scopes'] {
  const value = ownField(stored as Record<string, unknown>, 'scopes');
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fallback;
  const record = value as Record<string, unknown>;
  const scopes = { ...fallback };
  for (const name of ['files', 'skills', 'memory', 'transcripts'] as const) {
    const entry = ownField(record, name);
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const roots = ownField(entry as Record<string, unknown>, 'roots');
    if (!isDenseStringArray(roots)) continue;
    scopes[name] = { roots };
  }
  return scopes;
}

async function mergeConfig(
  existing: Record<string, unknown>,
  fresh: BoxConfig,
  home: string,
  configPath: string
): Promise<Record<string, unknown>> {
  const next: Record<string, unknown> = { ...existing };
  const rawScopes = ownField(existing, 'scopes');
  const priorScopes =
    rawScopes && typeof rawScopes === 'object' && !Array.isArray(rawScopes)
      ? { ...(rawScopes as Record<string, unknown>) }
      : {};
  const scopes: Record<string, unknown> = { ...priorScopes };
  // Resolve stored paths exactly as loadBoxConfig does. Discovered roots
  // are already absolute and keep their original meaning.
  const configDir = path.dirname(path.resolve(configPath));
  const rawGrokHome = ownField(existing, 'grokHome');
  const grokHome = path.resolve(
    configDir,
    expandPath(
      typeof rawGrokHome === 'string' ? rawGrokHome : fresh.grokHome,
      home,
      fresh.grokHome
    )
  );
  for (const name of ['files', 'skills', 'memory', 'transcripts'] as const) {
    const priorEntry = ownField(scopes, name);
    const entry =
      priorEntry && typeof priorEntry === 'object' && !Array.isArray(priorEntry)
        ? { ...(priorEntry as Record<string, unknown>) }
        : {};
    // An omitted scope still has loader defaults. Writing only the scan
    // would replace those defaults with an explicit list.
    const listed = explicitRoots(priorEntry);
    const prior = listed ?? implicitScopeRoots(name, grokHome);
    entry.roots = await unionRoots(
      prior,
      fresh.scopes[name].roots,
      home,
      grokHome,
      configDir
    );
    scopes[name] = entry;
  }
  next.scopes = scopes;
  if (typeof ownField(next, 'output') !== 'string') next.output = fresh.output;
  if (typeof ownField(next, 'grokHome') !== 'string')
    next.grokHome = fresh.grokHome;
  const existingAgents = ownField(next, 'agents');
  if (!isDenseStringArray(existingAgents)) {
    next.agents = fresh.agents;
  }
  if (fresh.agentId !== undefined) next.agentId = fresh.agentId;
  if (fresh.autoRebuild === true) next.autoRebuild = true;
  return next;
}

function explicitRoots(entry: unknown): string[] | undefined {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry))
    return undefined;
  const roots = ownField(entry as Record<string, unknown>, 'roots');
  if (!Array.isArray(roots)) return undefined;
  return roots.filter(
    (item): item is string => typeof item === 'string' && item.length > 0
  );
}

function implicitScopeRoots(
  name: 'files' | 'skills' | 'memory' | 'transcripts',
  grokHome: string
): string[] {
  if (name === 'skills') {
    return [
      path.join(grokHome, 'skills'),
      path.join(grokHome, 'bundled', 'skills'),
    ];
  }
  if (name === 'memory') return [path.join(grokHome, 'memory-v2')];
  if (name === 'transcripts') return [path.join(grokHome, 'sessions')];
  return [];
}

async function unionRoots(
  existing: readonly string[],
  found: readonly string[],
  home: string,
  grokHome: string,
  configDir: string
): Promise<string[]> {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const root of [...existing, ...found]) {
    const key = await rootKey(root, home, grokHome, configDir);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(root);
  }
  return out;
}

async function rootKey(
  root: string,
  home: string,
  grokHome: string,
  configDir: string
): Promise<string> {
  const resolved = path.resolve(configDir, expandPath(root, home, grokHome));
  try {
    return await realpath(resolved);
  } catch {
    return resolved;
  }
}

// `.knolo` is denied so a scan cannot index the box output.
// `~/.knolo/skills` is the one directory setup always adds.
function hubSkillsAllowed(real: string): boolean {
  const parts = real.split(/[\\/]+/u).filter((part) => part.length > 0);
  const base = parts.at(-1)?.toLowerCase();
  const parent = parts.at(-2)?.toLowerCase();
  if (parent === '.knolo' && base === 'skills') {
    const rest = path.dirname(path.dirname(real));
    return !isDeniedInitPath(rest);
  }
  return !isDeniedInitPath(real);
}

function checkedAgentId(value: string): string {
  if (!AGENT_ID.test(value)) {
    throw new BoxError(
      'BOX_CONFIG',
      'agentId must be letters, digits, dot, underscore, or hyphen.'
    );
  }
  return value;
}

async function resolveOptional(
  label: string,
  relatives: readonly string[],
  roots: readonly string[],
  override: string | undefined
): Promise<{ roots: string[]; report: string }> {
  if (override !== undefined) {
    const found = await resolveOne(label, override);
    return { roots: [found], report: `${label}: ${found}` };
  }
  const found: string[] = [];
  const denied: string[] = [];
  for (const root of roots) {
    for (const relative of relatives) {
      for (const candidate of await pathsForCandidate(root, relative)) {
        const resolved = await resolveCandidate(candidate);
        if (!resolved) continue;
        if (resolved.denied) {
          denied.push(resolved.real);
          continue;
        }
        found.push(resolved.real);
      }
    }
  }
  const unique = [...new Set(found)];
  if (unique.length === 1) {
    return { roots: unique, report: `${label}: ${unique[0]}` };
  }
  if (unique.length === 0) {
    const skipped = denied.length ? ` Denied ${denied.join(', ')}.` : '';
    return {
      roots: [],
      report: `${label}: no directory found.${skipped}`,
    };
  }
  return {
    roots: [],
    report: `${label}: found more than one directory, left empty. Found ${unique.join(', ')}.`,
  };
}

async function resolveFiles(
  override: string | undefined
): Promise<{ roots: string[]; report: string }> {
  if (override === undefined) {
    return { roots: [], report: 'files: opt-in, left empty.' };
  }
  const found = await resolveOne('files', override);
  return { roots: [found], report: `files: ${found}` };
}

async function resolveOne(label: string, override: string): Promise<string> {
  const found = await resolveCandidate(override);
  if (!found) {
    throw new BoxError(
      'BOX_CONFIG',
      `Could not use ${label} path ${override}.`
    );
  }
  if (found.denied) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} path ${override} resolves to a denied path.`
    );
  }
  return found.real;
}

async function resolveRole(
  label: string,
  relatives: readonly string[],
  roots: readonly string[],
  override: string | undefined,
  tolerant: boolean,
  flagName: string
): Promise<{ roots: string[]; report?: string }> {
  if (override !== undefined) {
    const found = await resolveCandidate(override);
    if (!found) {
      throw new BoxError(
        'BOX_CONFIG',
        `Could not use ${label} path ${override}.`
      );
    }
    if (found.denied) {
      throw new BoxError(
        'BOX_CONFIG',
        `${label} path ${override} resolves to a denied path.`
      );
    }
    return { roots: [found.real] };
  }
  const found: string[] = [];
  for (const root of roots) {
    for (const relative of relatives) {
      for (const candidate of await pathsForCandidate(root, relative)) {
        const resolved = await resolveCandidate(candidate);
        if (!resolved || resolved.denied) continue;
        found.push(resolved.real);
      }
    }
  }
  const unique = [...new Set(found)];
  if (unique.length === 1) return { roots: unique };
  if (!tolerant) {
    throw new BoxError(
      'BOX_CONFIG',
      `${label} must resolve to one directory. Found ${unique.length}.`
    );
  }
  if (unique.length === 0) {
    return { roots: [], report: emptySkillReport(label, roots) };
  }
  return {
    roots: [],
    report: `${label}: found ${unique.length} directories. Pass ${flagName} <path>.`,
  };
}

function emptySkillReport(label: string, roots: readonly string[]): string {
  const scanned =
    roots.length > 0
      ? roots.map((root) => path.resolve(root)).join(', ')
      : '(none)';
  return `${label}: no directory found. Scanned ${scanned}. A root needs to contain agent-data or sand-data, or be the skill folder itself.`;
}

async function pathsForCandidate(
  root: string,
  relative: string
): Promise<string[]> {
  const resolved = path.resolve(root);
  const paths = [path.join(resolved, relative)];
  let real = resolved;
  try {
    await lstat(resolved);
    real = await realpath(resolved);
  } catch {
    return paths;
  }
  const base = path.basename(real);
  if (base !== 'agent-data' && base !== 'sand-data') return paths;
  const prefix = `${base}/`;
  if (!relative.startsWith(prefix)) return paths;
  const rest = relative.slice(prefix.length);
  if (!rest) return paths;
  paths.push(path.join(real, rest));
  return paths;
}

async function resolveCandidate(
  candidate: string
): Promise<{ real: string; denied: boolean } | undefined> {
  try {
    await lstat(candidate);
    const real = await realpath(candidate);
    if (!(await stat(real)).isDirectory()) return undefined;
    return { real, denied: isDeniedInitPath(real) };
  } catch {
    return undefined;
  }
}
