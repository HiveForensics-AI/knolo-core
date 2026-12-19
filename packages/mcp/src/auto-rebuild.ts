import { spawn, type ChildProcess } from 'node:child_process';

export const DEFAULT_REBUILD_TIMEOUT_MS = 60_000;
export const MAX_REBUILD_TIMEOUT_MS = 600_000;
// How long a timed-out hook may take to die after it is killed. It bounds
// the wait if the kill itself hangs; a normal kill finishes far sooner.
export const REBUILD_KILL_GRACE_MS = 5_000;

export type RebuildSpec = {
  command: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
};

const WINDOWS = process.platform === 'win32';

function ownProp<T extends object, K extends keyof T>(
  record: T,
  key: K
): T[K] | undefined {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function resolveRebuildTimeoutMs(raw: unknown): number {
  if (raw === undefined) return DEFAULT_REBUILD_TIMEOUT_MS;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    throw new Error(
      `Rebuild timeoutMs must be a positive finite number up to ${MAX_REBUILD_TIMEOUT_MS}.`
    );
  }
  return Math.min(Math.trunc(raw) || 1, MAX_REBUILD_TIMEOUT_MS);
}

/** Run the rebuild command quietly and resolve when it finishes or times out. */
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    return Promise.reject(new Error('Rebuild spec must be an object.'));
  }
  const command = ownProp(spec, 'command');
  if (
    typeof command !== 'string' ||
    !command.trim() ||
    command.includes('\0')
  ) {
    return Promise.reject(
      new Error('Rebuild command must be a non-empty string without NUL bytes.')
    );
  }
  const rawArgs = ownProp(spec, 'args');
  let args: string[] = [];
  if (rawArgs !== undefined) {
    if (!Array.isArray(rawArgs)) {
      return Promise.reject(
        new Error('Rebuild args must be an array of strings.')
      );
    }
    args = [];
    for (let i = 0; i < rawArgs.length; i += 1) {
      if (
        !Object.prototype.hasOwnProperty.call(rawArgs, i) ||
        typeof rawArgs[i] !== 'string' ||
        rawArgs[i].includes('\0')
      ) {
        return Promise.reject(
          new Error('Rebuild args must contain only strings without NUL bytes.')
        );
      }
      args.push(rawArgs[i]);
    }
  }
  const cwd = ownProp(spec, 'cwd');
  if (
    cwd !== undefined &&
    (typeof cwd !== 'string' || !cwd.trim() || cwd.includes('\0'))
  ) {
    return Promise.reject(
      new Error('Rebuild cwd must be a non-empty string without NUL bytes.')
    );
  }
  let timeoutMs: number;
  try {
    timeoutMs = resolveRebuildTimeoutMs(ownProp(spec, 'timeoutMs'));
  } catch (error) {
    return Promise.reject(error);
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
        cwd,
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
      grace.unref?.();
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

function safeKillChild(child: ChildProcess): void {
  try {
    child.kill('SIGKILL');
  } catch {
    // Process already exited or cannot be signaled.
  }
}

function killTree(child: ChildProcess, done: () => void): void {
  let called = false;
  const finishKill = () => {
    if (called) return;
    called = true;
    done();
  };
  const pid = child.pid;
  if (pid === undefined) {
    finishKill();
    return;
  }
  if (WINDOWS) {
    // taskkill runs asynchronously. The tree is gone only once it exits.
    try {
      const taskkill = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      taskkill.once('error', () => {
        safeKillChild(child);
        finishKill();
      });
      taskkill.once('close', finishKill);
    } catch {
      safeKillChild(child);
      finishKill();
    }
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    safeKillChild(child);
  }
  finishKill();
}
