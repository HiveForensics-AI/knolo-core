/**
 * knolo setup
 *
 * Writes a local box config and builds it when knolo-box is on PATH.
 * It does not install a pack, call a hub write API, or open a network
 * connection. A missing knolo-box is one line, and setup still exits 0.
 */
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, open, realpath, stat } from 'node:fs/promises';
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
  const box = await findOnPath('knolo-box', env.PATH);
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
  const merge = existing && !parsed.reset && (requestsNewConfig(parsed) || !hubPresent);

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
    if (parsed.managedSkills) initArgs.push('--managed-skills', parsed.managedSkills);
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
    if ((await skillRootsBesideHub(configPath, hubSkills, homeDir)).length === 0) {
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
  const configured = typeof env.GROK_HOME === 'string' ? env.GROK_HOME.trim() : '';
  const raw = configured || path.join(homeDir, '.grok');
  if (raw === '~') return homeDir;
  if (raw.startsWith('~/')) return path.resolve(path.join(homeDir, raw.slice(2)));
  return path.resolve(raw);
}

// On Windows an npm-installed bin is a .cmd shim, not a POSIX script, so
// look for the PATHEXT executables before the bare name. The bare name stays
// last so a native executable still wins and directories still fail closed.
export function binCandidates(
  name,
  platform = process.platform,
  pathExt = process.env.PATHEXT
) {
  if (platform !== 'win32') return [name];
  const extensions = String(pathExt || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(Boolean);
  return [...extensions.map((extension) => `${name}${extension}`), name];
}

export async function findOnPath(name, pathEnv) {
  const dirs = String(pathEnv ?? '')
    .split(path.delimiter)
    .filter(Boolean);
  const names = binCandidates(name);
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

function parseSetupArgs(args) {
  const parsed = { roots: [], autoRebuild: false, reset: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') return { help: true };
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
    throw new Error(`Unknown argument for setup: ${arg}`);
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
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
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

const MAX_SETUP_CONFIG_BYTES = 1024 * 1024;
const FATAL_UTF8 = new TextDecoder('utf-8', { fatal: true });
const OPEN_NONBLOCK_RDONLY =
  constants.O_RDONLY | (constants.O_NONBLOCK ?? 0);

async function skillRoots(configPath) {
  let config;
  try {
    const handle = await open(configPath, OPEN_NONBLOCK_RDONLY);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_SETUP_CONFIG_BYTES) return [];
      const chunks = [];
      let total = 0;
      for (;;) {
        const want = Math.min(65_536, MAX_SETUP_CONFIG_BYTES - total + 1);
        const buf = Buffer.allocUnsafe(want);
        const { bytesRead } = await handle.read(buf, 0, want, null);
        if (bytesRead === 0) break;
        total += bytesRead;
        if (total > MAX_SETUP_CONFIG_BYTES) return [];
        chunks.push(buf.subarray(0, bytesRead));
      }
      config = JSON.parse(FATAL_UTF8.decode(Buffer.concat(chunks, total)));
    } finally {
      await handle.close().catch(() => {});
    }
  } catch {
    return [];
  }
  const scopes =
    config && typeof config === 'object' && Object.hasOwn(config, 'scopes')
      ? config.scopes
      : undefined;
  const skills =
    scopes && typeof scopes === 'object' && Object.hasOwn(scopes, 'skills')
      ? scopes.skills
      : undefined;
  const roots =
    skills && typeof skills === 'object' && Object.hasOwn(skills, 'roots')
      ? skills.roots
      : undefined;
  if (!Array.isArray(roots)) return [];
  const out = [];
  for (let i = 0; i < roots.length; i += 1) {
    if (!Object.hasOwn(roots, i)) continue;
    const root = roots[i];
    if (typeof root === 'string' && root.length > 0) out.push(root);
  }
  return out;
}

function expandHome(input, homeDir) {
  if (input === '~') return homeDir;
  if (input.startsWith('~/')) return path.join(homeDir, input.slice(2));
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
