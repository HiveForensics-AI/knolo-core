/**
 * Install an exact @knolo/cli version for the composite action.
 * Ranges, tags, and shell metacharacters are rejected before npm runs.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXACT_SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function isExactSemver(version) {
  return typeof version === 'string' && EXACT_SEMVER_RE.test(version);
}

export function resolveNpmInstallCommand(
  version,
  {
    platform = process.platform,
    env = process.env,
    execPath = process.execPath,
  } = {}
) {
  if (!isExactSemver(version)) {
    throw new Error(
      'cli-version must be an exact version such as 6.2.0. Ranges and latest are rejected.'
    );
  }
  const npmArgs = [
    'install',
    '--global',
    `@knolo/cli@${version}`,
    '--ignore-scripts',
  ];
  if (platform === 'win32') {
    const npmExecPath =
      typeof env?.npm_execpath === 'string' ? env.npm_execpath.trim() : '';
    if (npmExecPath) {
      return { command: execPath, args: [npmExecPath, ...npmArgs] };
    }
    const comspec =
      typeof env?.ComSpec === 'string' && env.ComSpec.trim()
        ? env.ComSpec
        : 'cmd.exe';
    return {
      command: comspec,
      args: ['/d', '/s', '/c', 'npm.cmd', ...npmArgs],
    };
  }
  return { command: 'npm', args: npmArgs };
}

function main() {
  const version = process.env.KNOLO_CLI_VERSION ?? '';
  if (!isExactSemver(version)) {
    console.error(
      'cli-version must be an exact version such as 6.2.0. Ranges and latest are rejected.'
    );
    process.exit(1);
  }
  const { command, args } = resolveNpmInstallCommand(version);
  execFileSync(command, args, { stdio: 'inherit' });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
