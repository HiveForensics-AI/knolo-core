import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// The TLS fixtures mint a throwaway certificate with the openssl CLI. Windows
// has no openssl on PATH by default, but Git for Windows ships one, so look
// there before giving up on the suites that need a real HTTPS listener.
function isRunnable(command) {
  const probe = spawnSync(command, ['version'], { stdio: 'ignore' });
  return !probe.error && probe.status === 0;
}

function gitRoot() {
  const probe = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) return null;
  // <root>/mingw64/libexec/git-core on a Git for Windows install.
  return path.resolve(probe.stdout.trim(), '..', '..', '..');
}

function windowsCandidates() {
  const roots = [
    gitRoot(),
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ].filter(Boolean);
  return roots.map((root) => path.join(root, 'usr', 'bin', 'openssl.exe'));
}

export function resolveOpenssl() {
  if (isRunnable('openssl')) return 'openssl';
  if (process.platform !== 'win32') return null;
  for (const candidate of windowsCandidates()) {
    if (existsSync(candidate) && isRunnable(candidate)) return candidate;
  }
  return null;
}

export const OPENSSL_MISSING =
  'The TLS exchange fixtures need the openssl CLI; install Git for Windows ' +
  'or OpenSSL, or put openssl on PATH.';
