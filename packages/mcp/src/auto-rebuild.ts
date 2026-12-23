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

// Resolves on exit, on a spawn error, and on timeout. It never rejects, so
// the caller always refreshes from whatever files are installed and the pin
// checks decide what is served. A command that runs past its timeout is
// killed, so a hung hook cannot block every later tool call.
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let childDone = false;
    let killDone = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    // On POSIX the hook leads its own process group, so a timeout also kills
    // the processes it started (npm run, npx) and none of them can write the
    // image after the call has moved on.
    const child = spawn(spec.command, [...spec.args], {
      stdio: 'ignore',
      detached: !WINDOWS,
      windowsHide: true,
    });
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
    }, spec.timeoutMs ?? DEFAULT_REBUILD_TIMEOUT_MS);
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
