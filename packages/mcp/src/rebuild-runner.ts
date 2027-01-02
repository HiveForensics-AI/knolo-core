import { MAX_REBUILD_TIMEOUT_MS, runConfiguredRebuild } from './auto-rebuild.js';

type RebuildSpec = Parameters<typeof runConfiguredRebuild>[0];

function snapshotSpec(spec: RebuildSpec): RebuildSpec {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new TypeError('Rebuild spec must be an object.');
  }
  const command = Object.prototype.hasOwnProperty.call(spec, 'command') ? spec.command : undefined;
  if (typeof command !== 'string' || !command.trim() || command.includes('\0')) {
    throw new TypeError('Rebuild command must be a non-empty string.');
  }
  const rawArgs = Object.prototype.hasOwnProperty.call(spec, 'args') ? spec.args : undefined;
  if (!Array.isArray(rawArgs)) {
    throw new TypeError('Rebuild args must be an array of strings.');
  }
  const args: string[] = [];
  for (let i = 0; i < rawArgs.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawArgs, i)) {
      throw new TypeError('Rebuild args must not be sparse.');
    }
    const arg = rawArgs[i];
    if (typeof arg !== 'string' || arg.includes('\0')) {
      throw new TypeError('Rebuild args must contain valid strings.');
    }
    args.push(arg);
  }
  const timeoutMs = Object.prototype.hasOwnProperty.call(spec, 'timeoutMs') ? spec.timeoutMs : undefined;
  if (timeoutMs !== undefined && (typeof timeoutMs !== 'number' || !Number.isSafeInteger(timeoutMs) || Object.is(timeoutMs, -0) || timeoutMs < 1 || timeoutMs > MAX_REBUILD_TIMEOUT_MS)) {
    throw new RangeError('Rebuild timeoutMs must be a positive safe integer within limits.');
  }
  return timeoutMs === undefined ? { command, args } : { command, args, timeoutMs };
}

// Tool calls that arrive while a rebuild is running wait for that run
// instead of starting another process that writes the same image.
export function createRebuildRunner(): (spec: RebuildSpec) => Promise<void> {
  let running: Promise<void> | undefined;
  return (spec) => {
    const cleanSpec = snapshotSpec(spec);
    if (!running) {
      running = runConfiguredRebuild(cleanSpec).finally(() => {
        running = undefined;
      });
    }
    return running;
  };
}
