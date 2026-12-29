import {
  DEFAULT_REBUILD_TIMEOUT_MS,
  runConfiguredRebuild,
  type RebuildSpec,
} from './auto-rebuild.js';

function sameHook(a: RebuildSpec, b: RebuildSpec): boolean {
  return (
    a.command === b.command &&
    (a.timeoutMs ?? DEFAULT_REBUILD_TIMEOUT_MS) ===
      (b.timeoutMs ?? DEFAULT_REBUILD_TIMEOUT_MS) &&
    a.args.length === b.args.length &&
    a.args.every((arg, i) => arg === b.args[i])
  );
}

export function createRebuildRunner(
  loadSpec: () => Promise<RebuildSpec | undefined>
): () => Promise<void> {
  let running: { spec: RebuildSpec; done: Promise<void> } | undefined;
  return async () => {
    // The active hook can finish while the config is being read.
    const onArrival = running;
    const spec = await loadSpec();
    if (!spec) return;
    if (onArrival && sameHook(onArrival.spec, spec)) return onArrival.done;
    if (!running) {
      const done = runConfiguredRebuild(spec).finally(() => {
        running = undefined;
      });
      running = { spec, done };
    }
    return running.done;
  };
}
