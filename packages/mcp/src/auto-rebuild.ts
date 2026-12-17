import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

export const DEFAULT_REBUILD_TIMEOUT_MS = 60_000;
export const MAX_REBUILD_TIMEOUT_MS = 600_000;

export type RebuildSpec = {
  command: string;
  args: readonly string[];
  timeoutMs?: number;
};

export type ResolvedRebuildCommand = {
  file: string;
  args: string[];
  windowsVerbatimArguments: boolean;
};

const WINDOWS = process.platform === 'win32';
const WINDOWS_BATCH_SHIM = /\.(cmd|bat)$/i;

function quoteForCmd(value: string): string {
  return /[\s"&|<>^()]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function windowsComspec(env: NodeJS.ProcessEnv): string {
  return (
    env.ComSpec ||
    path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe')
  );
}

/**
 * Node 20.12+ on Windows throws EINVAL synchronously when spawning .cmd/.bat
 * shims (such as npm's knolo-box.cmd) without a shell. Route only .cmd/.bat
 * commands through cmd.exe /d /s /c with verbatim quoting so native binaries
 * stay direct and paths containing spaces reach the shim intact.
 */
export function resolveRebuildCommand(
  spec: Pick<RebuildSpec, 'command' | 'args'>,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): ResolvedRebuildCommand {
  if (platform === 'win32' && WINDOWS_BATCH_SHIM.test(spec.command)) {
    const quotedCommand = quoteForCmd(spec.command);
    const line = [quotedCommand, ...spec.args.map(quoteForCmd)].join(' ');
    const commandLine = quotedCommand.startsWith('"') ? `"${line}"` : line;
    return {
      file: windowsComspec(env),
      args: ['/d', '/s', '/c', commandLine],
      windowsVerbatimArguments: true,
    };
  }
  return {
    file: spec.command,
    args: [...spec.args],
    windowsVerbatimArguments: false,
  };
}

// Resolves on exit, on a spawn error, and on timeout. It never rejects, so
// the caller always refreshes from whatever files are installed and the pin
// checks decide what is served. A command that runs past its timeout is
// killed, so a hung hook cannot block every later tool call.
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const target = resolveRebuildCommand(spec);
    let child: ChildProcess;
    try {
      // On POSIX the hook leads its own process group, so a timeout also kills
      // the processes it started (npm run, npx) and none of them can write the
      // image after the call has moved on.
      child = spawn(target.file, target.args, {
        stdio: 'ignore',
        detached: !WINDOWS,
        windowsHide: true,
        windowsVerbatimArguments: target.windowsVerbatimArguments,
      });
    } catch {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      killTree(child);
      finish();
    }, spec.timeoutMs ?? DEFAULT_REBUILD_TIMEOUT_MS);
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    }
    child.once('error', finish);
    child.once('close', finish);
  });
}

function killTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (WINDOWS) {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    }).once('error', () => child.kill('SIGKILL'));
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}
