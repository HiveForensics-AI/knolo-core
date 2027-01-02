/**
 * knolo setup
 *
 * Writes a local box config and builds it when knolo-box is on PATH.
 * It does not install a pack, call a hub write API, or open a network
 * connection. A missing knolo-box is one line, and setup still exits 0.
 */
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { resolveRegistryUrl } from './registry/config.mjs';

export const SETUP_HELP = `Usage: knolo setup [--registry <url>] [--root <dir>] [--agent <id>] [--auto-rebuild] [--reset] [--skills <path>] [--managed-skills <path>] [--memory <path>] [--transcripts <path>]

Resolves the hub the same way as the other hub commands.
Scans ~/.grok when that directory exists, plus every --root.
--root may be the parent of agent-data, or the agent-data directory itself.
Runs knolo-box init --tolerant, then knolo-box build --config.
Keeps an existing config and rebuilds it. Pass --reset to replace it.
--agent, --auto-rebuild, --root, and the scope paths merge into an existing config.
Always includes ~/.knolo/skills as a skills root.
When no skill folder is found, setup names the roots it scanned.
Pass --agent to set the caller name. Pass --auto-rebuild to rebuild on the next search.
Does not prompt. Does not install a pack or call the hub.
A missing knolo-box is printed, and setup still exits 0.
When more than one skill folder matches, pass --skills or --managed-skills.`;

export async function runKnoloSetup(
  args,
  {
    env = process.env,
    homeDir = homedir(),
    platform = process.platform,
    spawnImpl = spawnBox,
    print = console.log,
    printError = console.error,
  } = {}
) {
  const parsed = parseSetupArgs(args);
  if (parsed.help) {
    print(SETUP_HELP);
    return { ok: true, help: true };
  }
  const registry = resolveRegistryUrl({ value: parsed.registry, env });
  const box = await findOnPath('knolo-box', envValue(env, 'PATH', platform), {
    platform,
    pathExt: envValue(env, 'PATHEXT', platform),
  });
  const configPath = path.resolve(
    path.join(homeDir, '.knolo', 'box', 'box.config.json')
  );
  const hubSkills = path.resolve(path.join(homeDir, '.knolo', 'skills'));
  const grokHome = resolveGrokHome(env, homeDir);
  const roots = [];
  if (await directoryExists(grokHome)) roots.push(grokHome);
  for (const root of parsed.roots) roots.push(root);

  const existing = await fileExists(configPath);
  const hubPresent =
    existing && (await configHasHubRoot(configPath, hubSkills, homeDir));
  const replace = !existing || parsed.reset === true;
  const merge =
    existing && !parsed.reset && (requestsNewConfig(parsed) || !hubPresent);

  let built = false;
  if (!box) {
    printError('knolo-box is not on PATH. Skipping the local index.');
    if (existing && !parsed.reset) printError('Kept the existing config.');
  } else if (existing && !replace && !merge) {
    const buildStatus = await spawnImpl(
      box,
      ['build', '--config', configPath],
      { env }
    );
    if (buildStatus !== 0) {
      throw new Error(`knolo-box build exited with status ${buildStatus}.`);
    }
    built = true;
    printError('Kept the existing config.');
  } else {
    const initArgs = [
      'init',
      '--config',
      configPath,
      '--tolerant',
      '--hub-skills',
      hubSkills,
    ];
    if (parsed.reset && existing) initArgs.push('--force');
    if (merge) initArgs.push('--merge');
    for (const root of roots) initArgs.push('--root', root);
    if (parsed.agent) initArgs.push('--agent', parsed.agent);
    if (parsed.autoRebuild) initArgs.push('--auto-rebuild');
    if (parsed.skills) initArgs.push('--skills', parsed.skills);
    if (parsed.managedSkills)
      initArgs.push('--managed-skills', parsed.managedSkills);
    if (parsed.memory) initArgs.push('--memory', parsed.memory);
    if (parsed.transcripts) initArgs.push('--transcripts', parsed.transcripts);
    const initStatus = await spawnImpl(box, initArgs, { env });
    if (initStatus !== 0) {
      throw new Error(`knolo-box init exited with status ${initStatus}.`);
    }
    const buildStatus = await spawnImpl(
      box,
      ['build', '--config', configPath],
      { env }
    );
    if (buildStatus !== 0) {
      throw new Error(`knolo-box build exited with status ${buildStatus}.`);
    }
    built = true;
    if (existing && !parsed.reset) printError('Kept the existing config.');
    if (
      (await skillRootsBesideHub(configPath, hubSkills, homeDir)).length === 0
    ) {
      printError('No Grok skill folder was found.');
      const scanned = roots.length > 0 ? roots.join(', ') : grokHome;
      printError(
        `Scanned ${scanned}. A root needs to contain agent-data or sand-data, or be the skill folder itself.`
      );
    }
  }

  print(`Config: ${configPath}`);
  print('First install: knolo skill install <publisher>/<name>');
  print(`Connector: knolo-box mcp --config ${configPath}`);
  print(`Publish needs a token from ${registry}/dashboard/tokens.`);
  return { ok: true, registry, built, configPath };
}

export function resolveGrokHome(env, homeDir) {
  let rawValue;
  try {
    rawValue =
      env &&
      typeof env === 'object' &&
      Object.prototype.hasOwnProperty.call(env, 'GROK_HOME')
        ? env.GROK_HOME
        : undefined;
  } catch {
    rawValue = undefined;
  }
  const configured = typeof rawValue === 'string' ? rawValue.trim() : '';
  const raw = configured || path.join(homeDir, '.grok');
  return path.resolve(expandHome(raw, homeDir));
}

function envValue(env, name, platform = process.platform) {
  if (!env || typeof env !== 'object') return undefined;
  try {
    if (Object.prototype.hasOwnProperty.call(env, name)) {
      const exact = env[name];
      if (exact !== undefined) return exact;
    }
    if (platform !== 'win32') return undefined;
    const lower = name.toLowerCase();
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === lower) {
        const candidate = env[key];
        if (candidate !== undefined) return candidate;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function unquotePathDir(dir, platform) {
  const trimmed = dir.trim();
  if (
    platform === 'win32' &&
    trimmed.length >= 2 &&
    trimmed.startsWith('"') &&
    trimmed.endsWith('"')
  ) {
    return trimmed.slice(1, -1);
  }
  return dir;
}

// On Windows an npm-installed bin is a .cmd shim, not a POSIX script, so
// look for the PATHEXT executables before the bare name. The bare name stays
// last so a native executable still wins and directories still fail closed.
function readOption(options, key, fallback) {
  if (!options || typeof options !== 'object') return fallback;
  try {
    if (!Object.prototype.hasOwnProperty.call(options, key)) {
      return fallback;
    }
    const value = options[key];
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

export function binCandidates(
  name,
  platform = process.platform,
  pathExt = process.env.PATHEXT
) {
  if (typeof name !== 'string' || !name) return [];
  if (platform !== 'win32') return [name];
  const rawExt =
    typeof pathExt === 'string' && pathExt.length > 0
      ? pathExt
      : '.COM;.EXE;.BAT;.CMD';
  const extensions = rawExt.split(';').filter(Boolean);
  return [...extensions.map((extension) => `${name}${extension}`), name];
}

export async function findOnPath(name, pathEnv, options = {}) {
  if (typeof name !== 'string' || !name) return null;
  const rawPlatform = readOption(options, 'platform', process.platform);
  const platform =
    typeof rawPlatform === 'string' ? rawPlatform : process.platform;
  const pathExt = readOption(options, 'pathExt', process.env.PATHEXT);
  const delimiter = platform === 'win32' ? ';' : ':';
  const rawPath = typeof pathEnv === 'string' ? pathEnv : '';
  const dirs = rawPath
    .split(delimiter)
    .map((dir) => unquotePathDir(dir, platform))
    .filter(Boolean);
  const names = binCandidates(name, platform, pathExt);
  for (const dir of dirs) {
    for (const candidateName of names) {
      const candidate = path.join(dir, candidateName);
      try {
        await access(candidate, constants.X_OK);
        // A directory passes X_OK, and spawning it fails with EACCES.
        if ((await stat(candidate)).isFile()) return candidate;
      } catch {
        // Try the next candidate.
      }
    }
  }
  return null;
}

function requestsNewConfig(parsed) {
  return (
    parsed.roots.length > 0 ||
    parsed.autoRebuild === true ||
    Boolean(parsed.agent) ||
    Boolean(parsed.skills) ||
    Boolean(parsed.managedSkills) ||
    Boolean(parsed.memory) ||
    Boolean(parsed.transcripts)
  );
}

const MAX_SETUP_ARGS = 1024;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

function formatArg(value) {
  if (typeof value === 'string') return value;
  try {
    return String(value);
  } catch {
    return typeof value;
  }
}

function snapshotSetupArgs(args) {
  let isArr = false;
  let len = 0;
  try {
    isArr = ARRAY_IS_ARRAY(args);
    if (isArr) len = args.length;
  } catch {
    throw new Error('Setup arguments must be a dense array of strings.');
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > MAX_SETUP_ARGS
  ) {
    throw new Error('Setup arguments must be a dense array of strings.');
  }
  if (len > 0) {
    try {
      if (
        !REFLECT_APPLY(HAS_OWN, args, [0]) ||
        !REFLECT_APPLY(HAS_OWN, args, [len - 1])
      ) {
        throw new Error('sparse');
      }
    } catch {
      throw new Error('Setup arguments must be a dense array of strings.');
    }
  }
  const snapped = [];
  for (let index = 0; index < len; index += 1) {
    let item;
    try {
      if (!Object.is(args.length, len)) {
        throw new Error('mutated');
      }
      if (!REFLECT_APPLY(HAS_OWN, args, [index])) {
        throw new Error('sparse');
      }
      item = args[index];
    } catch {
      throw new Error('Setup arguments must be a dense array of strings.');
    }
    if (typeof item !== 'string') {
      throw new Error(`Unknown argument for setup: ${formatArg(item)}`);
    }
    snapped.push(item);
  }
  let endLen;
  try {
    endLen = args.length;
  } catch {
    throw new Error('Setup arguments must be a dense array of strings.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Setup arguments must be a dense array of strings.');
  }
  return snapped;
}

function parseSetupArgs(rawArgs) {
  const args = snapshotSetupArgs(rawArgs);
  const parsed = { roots: [], autoRebuild: false, reset: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') {
      if (args.length > 1) {
        const extra = args.find((_, itemIndex) => itemIndex !== index);
        throw new Error(`Unknown argument for setup: ${formatArg(extra)}`);
      }
      return { help: true };
    }
    if (arg === '--auto-rebuild') {
      parsed.autoRebuild = true;
      continue;
    }
    if (arg === '--reset') {
      parsed.reset = true;
      continue;
    }
    if (arg === '--root') {
      parsed.roots.push(oneValue(args, index, arg));
      index += 1;
      continue;
    }
    const key = singleFlag(arg);
    if (key) {
      if (parsed[key] !== undefined) {
        throw new Error(`${arg} accepts one value.`);
      }
      parsed[key] = oneValue(args, index, arg);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument for setup: ${formatArg(arg)}`);
  }
  return parsed;
}

function singleFlag(arg) {
  if (arg === '--registry') return 'registry';
  if (arg === '--agent') return 'agent';
  if (arg === '--skills') return 'skills';
  if (arg === '--managed-skills') return 'managedSkills';
  if (arg === '--memory') return 'memory';
  if (arg === '--transcripts') return 'transcripts';
  return null;
}

function oneValue(args, index, arg) {
  const value = index + 1 < args.length ? args[index + 1] : undefined;
  if (typeof value !== 'string' || !value.trim() || value.startsWith('--')) {
    throw new Error(`Missing value for ${arg}`);
  }
  return value;
}

async function fileExists(candidate) {
  try {
    await access(candidate, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function directoryExists(candidate) {
  try {
    return (await stat(candidate)).isDirectory();
  } catch {
    return false;
  }
}

async function configHasHubRoot(configPath, hubSkills, homeDir) {
  const roots = await skillRoots(configPath);
  const hub = await canonicalDir(hubSkills);
  for (const root of roots) {
    if ((await canonicalDir(expandHome(root, homeDir))) === hub) return true;
  }
  return false;
}

async function skillRootsBesideHub(configPath, hubSkills, homeDir) {
  const roots = await skillRoots(configPath);
  const hub = await canonicalDir(hubSkills);
  const others = [];
  for (const root of roots) {
    if ((await canonicalDir(expandHome(root, homeDir))) === hub) continue;
    others.push(root);
  }
  return others;
}

async function skillRoots(configPath) {
  let config;
  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch {
    return [];
  }
  const roots = config?.scopes?.skills?.roots;
  if (!Array.isArray(roots)) return [];
  return roots.filter((root) => typeof root === 'string' && root.length > 0);
}

function expandHome(input, homeDir) {
  if (input === '~') return homeDir;
  if (input.startsWith('~/') || input.startsWith('~\\')) {
    return path.join(homeDir, ...input.slice(2).split(/[\\/]/));
  }
  return input;
}

async function canonicalDir(candidate) {
  try {
    return await realpath(candidate);
  } catch {
    return path.resolve(candidate);
  }
}

function quoteForCmd(value) {
  const text = String(value);
  return /[\s"&|<>^]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// A .cmd/.bat shim needs cmd.exe on Windows; a native executable does not.
// Keep the args quoted so config paths with spaces still reach the shim.
function windowsComspec() {
  return (
    process.env.ComSpec ||
    path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe')
  );
}

export function spawnBoxCommand(command, args) {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(command)) {
    const quotedFile = quoteForCmd(command);
    const line = [quotedFile, ...args.map(quoteForCmd)].join(' ');
    return {
      file: windowsComspec(),
      // cmd /s /c strips the first and last quote, so a quoted executable
      // needs one more outer pair around the whole command line.
      args: ['/d', '/s', '/c', quotedFile.startsWith('"') ? `"${line}"` : line],
    };
  }
  return { file: command, args };
}

export function spawnBox(command, args, options = {}) {
  const target = spawnBoxCommand(command, args);
  return new Promise((resolve, reject) => {
    const child = spawn(target.file, target.args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) reject(new Error(`knolo-box exited from ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}
