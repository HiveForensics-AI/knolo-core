import { randomBytes } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  realpath,
  rename,
  stat,
  unlink,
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

const SCOPE_NAMES = ['files', 'skills', 'memory', 'transcripts'] as const;

export async function initBox(request: InitRequest): Promise<InitResult> {
  if (!isRecordObject(request)) {
    throw new BoxError('BOX_CONFIG', 'Init request must be an object.');
  }
  const reqRecord = request;
  const rawConfigPath = ownField(reqRecord, 'configPath');
  const rawHome = ownField(reqRecord, 'home');
  const rawRoots = ownField(reqRecord, 'roots');
  const rawSkills = ownField(reqRecord, 'skills');
  const rawManagedSkills = ownField(reqRecord, 'managedSkills');
  const rawMemory = ownField(reqRecord, 'memory');
  const rawTranscripts = ownField(reqRecord, 'transcripts');
  const rawFiles = ownField(reqRecord, 'files');
  const rawEnv = ownField(reqRecord, 'env') as NodeJS.ProcessEnv | undefined;
  const tolerant = ownField(reqRecord, 'tolerant') === true;
  const rawAgentId = ownField(reqRecord, 'agentId');
  const autoRebuild = ownField(reqRecord, 'autoRebuild') === true;
  const rawHubSkills = ownField(reqRecord, 'hubSkills');
  const force = ownField(reqRecord, 'force') === true;
  const merge = ownField(reqRecord, 'merge') === true;

  if (!isValidPathString(rawConfigPath)) {
    throw new BoxError('BOX_CONFIG', 'configPath must be a non-empty path.');
  }
  if (!isValidPathString(rawHome)) {
    throw new BoxError('BOX_CONFIG', 'home must be a non-empty path.');
  }
  if (!isValidPathArray(rawRoots)) {
    throw new BoxError(
      'BOX_CONFIG',
      'roots must be a dense array of non-empty paths.'
    );
  }
  const configPath = rawConfigPath;
  const home = rawHome;
  const roots = rawRoots;

  if (force && merge) {
    throw new BoxError('BOX_CONFIG', 'Pass either --merge or --force.');
  }
  // --force replaces the file. A malformed config must not block that.
  const existing = force ? undefined : await readConfigFile(configPath);
  if (existing && !merge && !force) {
    throw new BoxError(
      'BOX_CONFIG',
      `Config already exists: ${configPath}. Pass --force to replace it.`
    );
  }
  if (merge && !existing) {
    throw new BoxError('BOX_CONFIG', `No config to merge at ${configPath}.`);
  }
  const base = defaultBoxConfig(rawEnv ?? process.env, home);
  const scanRoots = [
    ...new Set([...roots.map((root) => path.resolve(root)), base.grokHome]),
  ];
  const workflows = await resolveRole(
    'workflows',
    WORKFLOW_CANDIDATES,
    scanRoots,
    rawSkills as string | undefined,
    tolerant,
    '--skills'
  );
  const managed = await resolveRole(
    'managed skills',
    MANAGED_CANDIDATES,
    scanRoots,
    rawManagedSkills as string | undefined,
    tolerant,
    '--managed-skills'
  );
  const memory = await resolveOptional(
    'memory',
    MEMORY_CANDIDATES,
    scanRoots,
    rawMemory as string | undefined
  );
  const transcripts = await resolveOptional(
    'transcripts',
    TRANSCRIPT_CANDIDATES,
    scanRoots,
    rawTranscripts as string | undefined
  );
  const files = await resolveFiles(rawFiles as string | undefined);
  const agentId =
    rawAgentId !== undefined ? checkedAgentId(rawAgentId) : undefined;
  const skillRoots = [...workflows.roots, ...managed.roots];
  if (rawHubSkills !== undefined) {
    const real = await resolveHubSkills(rawHubSkills);
    skillRoots.push(real);
  }
  const config: BoxConfig = {
    output: base.output,
    grokHome: base.grokHome,
    agents: ['box'],
    ...(agentId !== undefined ? { agentId } : {}),
    ...(autoRebuild ? { autoRebuild: true } : {}),
    scopes: {
      files: { roots: files.roots },
      skills: { roots: [...new Set(skillRoots)] },
      memory: { roots: memory.roots },
      transcripts: { roots: transcripts.roots },
    },
  };
  const stored =
    merge && existing
      ? await mergeConfig(existing, config, home, configPath)
      : config;
  await writeConfigFile(
    configPath,
    `${JSON.stringify(stored, null, 2)}\n`,
    force || merge
  );
  const reports = [memory.report, transcripts.report, files.report];
  if (tolerant) {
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
    ...(ownField(stored as Record<string, unknown>, 'autoRebuild') === true
      ? { autoRebuild: true as const }
      : {}),
    reports,
  };
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function isValidPathString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0')
  );
}

function isValidPathArray(value: unknown): value is string[] {
  try {
    if (!Array.isArray(value)) return false;
    for (let i = 0; i < value.length; i += 1) {
      if (!Object.hasOwn(value, i) || !isValidPathString(value[i])) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveCanonicalCandidate(target: string): Promise<string> {
  let current = path.resolve(target);
  const tail: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as NodeJS.ErrnoException).code
          : undefined;
      if (code !== 'ENOENT') {
        throw error;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return tail.length > 0
          ? path.join(current, ...tail.reverse())
          : current;
      }
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

async function resolveHubSkills(rawHubSkills: unknown): Promise<string> {
  if (!isValidPathString(rawHubSkills)) {
    throw new BoxError(
      'BOX_CONFIG',
      'hub skills path must be a non-empty path.'
    );
  }
  const target = path.resolve(rawHubSkills);
  try {
    const existing = await stat(target);
    if (!existing.isDirectory()) {
      throw new BoxError(
        'BOX_CONFIG',
        `hub skills path ${rawHubSkills} is not a directory.`
      );
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as NodeJS.ErrnoException).code
        : undefined;
    if (code !== 'ENOENT') {
      throw new BoxError(
        'BOX_CONFIG',
        `Could not use hub skills path ${rawHubSkills}.`
      );
    }
  }
  let candidateReal: string;
  try {
    candidateReal = await resolveCanonicalCandidate(target);
  } catch {
    throw new BoxError(
      'BOX_CONFIG',
      `Could not use hub skills path ${rawHubSkills}.`
    );
  }
  if (!hubSkillsAllowed(candidateReal)) {
    throw new BoxError(
      'BOX_CONFIG',
      `hub skills path ${rawHubSkills} resolves to a denied path.`
    );
  }
  try {
    await mkdir(target, { recursive: true, mode: 0o700 });
    const real = await realpath(target);
    if (!(await stat(real)).isDirectory()) {
      throw new BoxError(
        'BOX_CONFIG',
        `hub skills path ${rawHubSkills} is not a directory.`
      );
    }
    if (!hubSkillsAllowed(real)) {
      throw new BoxError(
        'BOX_CONFIG',
        `hub skills path ${rawHubSkills} resolves to a denied path.`
      );
    }
    return real;
  } catch (error) {
    if (error instanceof BoxError) throw error;
    throw new BoxError(
      'BOX_CONFIG',
      `Could not use hub skills path ${rawHubSkills}.`
    );
  }
}

async function writeConfigFile(
  configPath: string,
  payload: string,
  allowReplace: boolean
): Promise<void> {
  try {
    const existing = await lstat(configPath);
    if (existing.isSymbolicLink()) {
      throw new BoxError(
        'BOX_CONFIG',
        `Refusing to write symlink config at ${configPath}.`
      );
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as NodeJS.ErrnoException).code
        : undefined;
    if (code !== 'ENOENT') {
      throw new BoxError('BOX_CONFIG', `Could not write ${configPath}.`);
    }
  }
  const dir = path.dirname(configPath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!allowReplace) {
    try {
      await writeFile(configPath, payload, { flag: 'wx', mode: 0o600 });
      return;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as NodeJS.ErrnoException).code
          : undefined;
      if (code === 'EEXIST') {
        throw new BoxError(
          'BOX_CONFIG',
          `Config already exists: ${configPath}. Pass --force to replace it.`
        );
      }
      throw new BoxError('BOX_CONFIG', `Could not write ${configPath}.`);
    }
  }
  const tempPath = path.join(
    dir,
    `.${path.basename(configPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  );
  let created = false;
  try {
    await writeFile(tempPath, payload, { flag: 'wx', mode: 0o600 });
    created = true;
    await rename(tempPath, configPath);
  } catch (error) {
    if (created) {
      await unlink(tempPath).catch(() => undefined);
    }
    if (error instanceof BoxError) throw error;
    throw new BoxError('BOX_CONFIG', `Could not write ${configPath}.`);
  }
}

async function readConfigFile(
  configPath: string
): Promise<Record<string, unknown> | undefined> {
  let bytes: Buffer;
  try {
    const linkInfo = await lstat(configPath);
    if (linkInfo.isSymbolicLink()) {
      throw new BoxError(
        'BOX_CONFIG',
        `Refusing to read symlink config at ${configPath}.`
      );
    }
    if (!linkInfo.isFile()) {
      throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
    }
    if (linkInfo.size > MAX_BOX_CONFIG_BYTES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
      );
    }
    const flags =
      fsConstants.O_RDONLY |
      (fsConstants.O_NONBLOCK ?? 0) |
      (fsConstants.O_NOFOLLOW ?? 0);
    const handle = await open(configPath, flags);
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new BoxError('BOX_CONFIG', `Could not read ${configPath}.`);
      }
      if (info.size > MAX_BOX_CONFIG_BYTES) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
        );
      }
      const chunks: Buffer[] = [];
      let total = 0;
      const scratch = Buffer.allocUnsafe(16384);
      for (;;) {
        const { bytesRead } = await handle.read(
          scratch,
          0,
          scratch.length,
          null
        );
        if (bytesRead === 0) break;
        total += bytesRead;
        if (total > MAX_BOX_CONFIG_BYTES) {
          throw new BoxError(
            'BOX_CONFIG',
            `Box config exceeds the maximum size limit (${MAX_BOX_CONFIG_BYTES} bytes).`
          );
        }
        chunks.push(Buffer.from(scratch.subarray(0, bytesRead)));
      }
      bytes = Buffer.concat(chunks, total);
    } finally {
      await handle.close();
    }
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
      ? (rawScopes as Record<string, unknown>)
      : {};
  const scopes: Record<string, unknown> = {};
  // Resolve stored paths exactly as loadBoxConfig does. Discovered roots
  // are already absolute and keep their original meaning.
  const configDir = path.dirname(path.resolve(configPath));
  const rawGrokHome = ownField(existing, 'grokHome');
  const validGrokHome = isValidPathString(rawGrokHome)
    ? rawGrokHome
    : fresh.grokHome;
  const grokHome = path.resolve(
    configDir,
    expandPath(validGrokHome, home, fresh.grokHome)
  );
  for (const name of SCOPE_NAMES) {
    const priorEntry = ownField(priorScopes, name);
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
  if (!isValidPathString(ownField(next, 'output'))) next.output = fresh.output;
  if (!isValidPathString(ownField(next, 'grokHome'))) {
    next.grokHome = fresh.grokHome;
  }
  const existingAgents = ownField(next, 'agents');
  if (!isValidAgentsArray(existingAgents)) {
    next.agents = fresh.agents;
  }
  if (fresh.agentId !== undefined) {
    next.agentId = fresh.agentId;
  } else if (Object.hasOwn(next, 'agentId')) {
    const existingAgentId = ownField(next, 'agentId');
    if (
      typeof existingAgentId !== 'string' ||
      !AGENT_ID.test(existingAgentId)
    ) {
      delete next.agentId;
    }
  }
  if (fresh.autoRebuild === true) {
    next.autoRebuild = true;
  } else if (
    Object.hasOwn(next, 'autoRebuild') &&
    typeof ownField(next, 'autoRebuild') !== 'boolean'
  ) {
    delete next.autoRebuild;
  }
  if (Object.hasOwn(next, 'sessionId')) {
    const sid = ownField(next, 'sessionId');
    if (
      typeof sid !== 'string' ||
      sid.trim().length < 1 ||
      sid.trim().length > 256 ||
      sid.includes('\0')
    ) {
      delete next.sessionId;
    }
  }
  return next;
}

function isValidAgentsArray(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (
      !Object.hasOwn(value, i) ||
      typeof value[i] !== 'string' ||
      !AGENT_ID.test(value[i])
    ) {
      return false;
    }
  }
  return true;
}

function explicitRoots(entry: unknown): string[] | undefined {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry))
    return undefined;
  const roots = ownField(entry as Record<string, unknown>, 'roots');
  if (!Array.isArray(roots)) return undefined;
  const out: string[] = [];
  for (let i = 0; i < roots.length; i += 1) {
    if (Object.hasOwn(roots, i) && isValidPathString(roots[i])) {
      out.push(roots[i]);
    }
  }
  return out;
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
    const rest = path.join(path.sep, ...parts.slice(0, -2));
    return !isDeniedInitPath(rest);
  }
  return !isDeniedInitPath(real);
}

function checkedAgentId(value: unknown): string {
  if (typeof value !== 'string' || !AGENT_ID.test(value)) {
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
