import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';

// Intercept only filesystem boundaries; image construction and publication run
// through the real package in a separate process. IPC controls the overlap.
const spec = JSON.parse(process.argv[2]);
const rename = fs.rename;
const mkdir = fs.mkdir;
const writeFile = fs.writeFile;
const rmdir = fs.rmdir;
let paused = false;
let contended = false;
let failed = false;
let releasePause;
const controller = new AbortController();
process.on('message', (message) => {
  if (message === 'release') releasePause?.();
  if (message === 'stop') controller.abort();
});
fs.rmdir = async (...args) => {
  if (spec.cleanupFail && path.basename(String(args[0])) === '.build.lock') {
    throw Object.assign(new Error('injected lock cleanup failure'), {
      code: 'EBUSY',
    });
  }
  const result = await rmdir(...args);
  if (spec.traceLock && path.basename(String(args[0])) === '.build.lock')
    process.send({ event: 'released' });
  return result;
};
async function pause() {
  paused = true;
  await new Promise((resolve) => {
    releasePause = resolve;
    process.send({ event: 'paused' });
  });
}
fs.writeFile = async (...args) => {
  if (
    spec.pauseStage &&
    !paused &&
    String(args[0]) === path.join(spec.config.output, spec.pauseStage)
  )
    await pause();
  return writeFile(...args);
};
fs.mkdir = async (...args) => {
  try {
    const result = await mkdir(...args);
    if (spec.traceLock && path.basename(String(args[0])) === '.build.lock')
      process.send({ event: 'acquired' });
    return result;
  } catch (error) {
    if (
      path.basename(String(args[0])) === '.build.lock' &&
      error.code === 'EEXIST' &&
      !contended
    ) {
      contended = true;
      process.send({ event: 'contended' });
    }
    throw error;
  }
};
fs.rename = async (...args) => {
  if (
    spec.pause &&
    !paused &&
    String(args[0]) ===
      path.join(spec.config.output, spec.pauseAt ?? 'policy.json')
  ) {
    await pause();
  }
  if (
    spec.fail &&
    !failed &&
    String(args[1]) === path.join(spec.config.output, 'pins.json')
  ) {
    failed = true;
    throw Object.assign(new Error('injected publication failure'), {
      code: 'EIO',
    });
  }
  return rename(...args);
};
syncBuiltinESMExports();
const { buildBox, ensureFresh, rebuildChanged } =
  await import('../../dist/build.js');
const { watchBox } = await import('../../dist/watch.js');
try {
  let result;
  if (spec.operation === 'watch') {
    await watchBox(spec.config, {
      debounceMs: 20,
      intervalMs: spec.intervalMs ?? 0,
      signal: controller.signal,
      now: () => new Date(spec.now ?? '2026-11-04T04:00:05.000Z'),
      onRebuild: (value) => process.send({ event: 'rebuilt', result: value }),
      onLog: (line) => {
        if (line.startsWith('watching')) process.send({ event: 'watching' });
        if (line.includes('Another build holds .build.lock')) {
          contended = false;
          process.send({ event: 'busy' });
        }
      },
    });
  } else {
    const operation =
      spec.operation === 'fresh'
        ? ensureFresh
        : spec.operation === 'changed'
          ? rebuildChanged
          : buildBox;
    result = await operation(
      spec.config,
      new Date(spec.now ?? '2026-11-04T04:00:05.000Z')
    );
  }
  process.send({ event: 'result', result });
} catch (error) {
  process.send({
    event: 'result',
    error: {
      message: error.message,
      code: error.code,
      cause: error.cause?.code,
      errors: error.errors?.map((item) => item.code),
    },
  });
} finally {
  process.disconnect();
}
