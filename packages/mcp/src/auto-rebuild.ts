import { spawn, type ChildProcess } from 'node:child_process';

export const DEFAULT_REBUILD_TIMEOUT_MS = 60_000;
export const MAX_REBUILD_TIMEOUT_MS = 600_000;
// How long a timed-out hook may take to die after it is killed. It bounds
// the wait if the kill itself hangs; a normal kill finishes far sooner.
export const REBUILD_KILL_GRACE_MS = 5_000;

export type RebuildSpec = {
  command: string;
  args: readonly string[];
  timeoutMs?: number;
};

const WINDOWS = process.platform === 'win32';
const HAS_OWN = Object.prototype.hasOwnProperty;

function isPlainSpec(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
  try {
    Date.prototype.getTime.call(value);
    return false;
  } catch {}
  try {
    RegExp.prototype.exec.call(value, '');
    return false;
  } catch {}
  try {
    Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get?.call(value);
    return false;
  } catch {}
  try {
    Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get?.call(value);
    return false;
  } catch {}
  return true;
}

// Resolves on exit, on a spawn error, and on timeout. It never rejects, so
// the caller always refreshes from whatever files are installed and the pin
// checks decide what is served. A command that runs past its timeout is
// killed, so a hung hook cannot block every later tool call.
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  if (!isPlainSpec(spec)) {
    return Promise.resolve();
  }
  const command = HAS_OWN.call(spec, 'command') ? spec.command : undefined;
  const rawArgs = HAS_OWN.call(spec, 'args') ? spec.args : undefined;
  const rawTimeout = HAS_OWN.call(spec, 'timeoutMs')
    ? spec.timeoutMs
    : undefined;
  if (
    typeof command !== 'string' ||
    command.trim().length === 0 ||
    command.includes('\0')
  ) {
    return Promise.resolve();
  }
  if (!Array.isArray(rawArgs)) {
    return Promise.resolve();
  }
  const args: string[] = [];
  for (let i = 0; i < rawArgs.length; i += 1) {
    if (!HAS_OWN.call(rawArgs, i)) return Promise.resolve();
    const entry = rawArgs[i];
    if (typeof entry !== 'string' || entry.includes('\0')) {
      return Promise.resolve();
    }
    args.push(entry);
  }
  let timeoutMs = DEFAULT_REBUILD_TIMEOUT_MS;
  if (rawTimeout !== undefined) {
    if (
      typeof rawTimeout !== 'number' ||
      !Number.isSafeInteger(rawTimeout) ||
      Object.is(rawTimeout, -0) ||
      rawTimeout <= 0 ||
      rawTimeout > MAX_REBUILD_TIMEOUT_MS
    ) {
      return Promise.resolve();
    }
    timeoutMs = rawTimeout;
  }
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let childDone = false;
    let killDone = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    // On POSIX the hook leads its own process group, so a timeout also kills
    // the processes it started (npm run, npx) and none of them can write the
    // image after the call has moved on.
    let child: ChildProcess;
    try {
      child = spawn(command, args, {
        stdio: 'ignore',
        detached: !WINDOWS,
        windowsHide: true,
      });
    } catch {
      resolve();
      return;
    }
    // After a timeout, wait until the kill has finished and the hook has
    // exited. Resolving earlier lets the caller refresh, and the runner start
    // the next rebuild, while the killed hook can still write the image.
    const timer = setTimeout(() => {
      timedOut = true;
      grace = setTimeout(finish, REBUILD_KILL_GRACE_MS);
      killTree(child, () => {
        killDone = true;
        if (childDone) finish();
      });
    }, timeoutMs);
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (grace !== undefined) clearTimeout(grace);
      resolve();
    }
    function exited() {
      childDone = true;
      if (!timedOut || killDone) finish();
    }
    child.once('error', exited);
    child.once('close', exited);
  });
}

function killTree(child: ChildProcess, done: () => void): void {
  const pid = child.pid;
  if (pid === undefined) {
    done();
    return;
  }
  if (WINDOWS) {
    // taskkill runs asynchronously. The tree is gone only once it exits.
    const taskkill = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    taskkill.once('error', () => {
      child.kill('SIGKILL');
      done();
    });
    taskkill.once('close', done);
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
  done();
}
