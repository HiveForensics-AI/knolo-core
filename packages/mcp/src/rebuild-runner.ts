import { runConfiguredRebuild } from './auto-rebuild.js';

type RebuildSpec = Parameters<typeof runConfiguredRebuild>[0];

type PendingRun = {
  spec: RebuildSpec;
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

function cloneSpec(spec: RebuildSpec): RebuildSpec {
  return {
    command: spec.command,
    args: [...spec.args],
    ...(spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}),
  };
}

function sameSpec(left: RebuildSpec, right: RebuildSpec): boolean {
  return (
    left.command === right.command &&
    left.timeoutMs === right.timeoutMs &&
    left.args.length === right.args.length &&
    left.args.every((arg, index) => arg === right.args[index])
  );
}

// Tool calls that arrive while a rebuild is running wait for that run
// instead of starting another process that writes the same image.
// If the configured rebuild spec changes while a run is in flight, the latest
// updated spec is queued to run sequentially once the active run settles.
export function createRebuildRunner(
  run: (spec: RebuildSpec) => Promise<void> = runConfiguredRebuild
): (spec: RebuildSpec) => Promise<void> {
  let activeSpec: RebuildSpec | undefined;
  let running: Promise<void> | undefined;
  let pending: PendingRun | undefined;

  function launch(spec: RebuildSpec): Promise<void> {
    activeSpec = spec;
    let current: Promise<void>;
    try {
      current = Promise.resolve(run(spec));
    } catch (error) {
      current = Promise.reject(error);
    }
    const tracked = current.finally(() => {
      if (running === current) {
        running = undefined;
        activeSpec = undefined;
      }
      if (pending) {
        const next = pending;
        pending = undefined;
        launch(next.spec).then(next.resolve, next.reject);
      }
    });
    // Prevent an unhandled rejection on the internal continuation when the
    // caller awaits `current` directly or when a queued spec follows a failure.
    tracked.catch(() => {});
    running = current;
    return current;
  }

  return (spec) => {
    const snapshot = cloneSpec(spec);
    if (!running) {
      return launch(snapshot);
    }
    if (!pending && activeSpec && sameSpec(activeSpec, snapshot)) {
      return running;
    }
    if (pending) {
      pending.spec = snapshot;
      return pending.promise;
    }
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    pending = { spec: snapshot, promise, resolve, reject };
    return promise;
  };
}
