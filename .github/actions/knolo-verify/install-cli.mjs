/**
 * Install an exact @knolo/cli version for the composite action.
 * Ranges, tags, and shell metacharacters are rejected before npm runs.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

export function isExactCliVersion(version) {
  return EXACT_VERSION.test(String(version ?? ''));
}

/**
 * Resolve an npm invocation that works with execFileSync (no shell) on both
 * POSIX and Windows, avoiding ENOENT for extensionless `npm` and CVE-2024-27980
 * EINVAL when spawning `npm.cmd` without `cmd.exe`.
 */
export function resolveNpmInvocation({
  execPath = process.execPath,
  env = process.env,
  platform = process.platform,
  exists = existsSync,
} = {}) {
  if (platform !== 'win32') {
    return { command: 'npm', prefixArgs: [] };
  }
  const pathTools = path.win32;
  const rawPath = env.PATH ?? env.Path ?? '';
  const dirs = rawPath
    .split(pathTools.delimiter)
    .map((entry) => entry.trim().replace(/^"+|"+$/g, ''))
    .filter((entry) => entry.length > 0);

  for (const dir of dirs) {
    const localCli = pathTools.join(
      dir,
      'node_modules',
      'npm',
      'bin',
      'npm-cli.js'
    );
    if (exists(localCli)) {
      return { command: execPath, prefixArgs: [localCli] };
    }
    const parentLibCli = pathTools.resolve(
      dir,
      '..',
      'lib',
      'node_modules',
      'npm',
      'bin',
      'npm-cli.js'
    );
    if (exists(parentLibCli)) {
      return { command: execPath, prefixArgs: [parentLibCli] };
    }
    const npmExe = pathTools.join(dir, 'npm.exe');
    if (exists(npmExe)) {
      return { command: npmExe, prefixArgs: [] };
    }
  }

  const nodeDir = pathTools.dirname(execPath);
  for (const candidate of [
    pathTools.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    pathTools.resolve(
      nodeDir,
      '..',
      'lib',
      'node_modules',
      'npm',
      'bin',
      'npm-cli.js'
    ),
  ]) {
    if (exists(candidate)) {
      return { command: execPath, prefixArgs: [candidate] };
    }
  }

  return { command: 'npm', prefixArgs: [] };
}

function main() {
  const version = process.env.KNOLO_CLI_VERSION ?? '';
  if (!isExactCliVersion(version)) {
    console.error(
      'cli-version must be an exact version such as 6.2.0. Ranges and latest are rejected.'
    );
    process.exit(1);
  }

  const { command, prefixArgs } = resolveNpmInvocation();
  execFileSync(
    command,
    [
      ...prefixArgs,
      'install',
      '--global',
      `@knolo/cli@${version}`,
      '--ignore-scripts',
    ],
    { stdio: 'inherit' }
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
