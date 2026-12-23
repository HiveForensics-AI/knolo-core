import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { BoxError } from '../dist/errors.js';
import { watchBox, watchRoots } from '../dist/watch.js';

function makeConfig(output, memoryRoots) {
  return {
    output,
    grokHome: path.dirname(output),
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [] },
      memory: { roots: memoryRoots },
      transcripts: { roots: [] },
    },
  };
}

test(
  'watchBox ignores symlinked output writes inside a watched root so rebuilds do not loop forever',
  { skip: process.platform === 'win32' },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-watch-sym-'));
    t.after(() => rm(root, { recursive: true, force: true }));

    const memoryDir = path.join(root, 'memory');
    const memoryAlias = path.join(root, 'memory-link');
    await mkdir(memoryDir, { recursive: true });
    await writeFile(path.join(memoryDir, 'note.md'), 'initial note\n', 'utf8');
    await symlink(memoryDir, memoryAlias);

    const realMemory = await realpath(memoryDir);
    const config = makeConfig(path.join(memoryAlias, '.box-out'), [realMemory]);

    let checks = 0;
    const controller = new AbortController();
    const watching = watchBox(config, {
      debounceMs: 40,
      intervalMs: 0,
      signal: controller.signal,
      now: () => {
        checks += 1;
        return new Date(1700000000000 + checks * 1000);
      },
    });

    await delay(260);
    const afterInitial = checks;
    await delay(220);
    const afterQuiet = checks;
    controller.abort();
    await watching;

    assert.ok(afterInitial >= 1, 'initial check should run');
    assert.equal(
      afterQuiet,
      afterInitial,
      `expected checks to settle without looping (${afterInitial} -> ${afterQuiet})`
    );
  }
);

test('watchBox isolates throwing onLog and onRebuild callbacks without unhandled rejections', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-watch-log-'));
  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  t.after(async () => {
    process.off('unhandledRejection', onUnhandled);
    await rm(root, { recursive: true, force: true });
  });

  const memoryDir = path.join(root, 'memory');
  const outDir = path.join(root, 'out');
  await mkdir(memoryDir, { recursive: true });
  await writeFile(path.join(memoryDir, 'note.md'), 'hello watch\n', 'utf8');

  let rebuildCalls = 0;
  const controller = new AbortController();
  const watching = watchBox(makeConfig(outDir, [memoryDir]), {
    debounceMs: 30,
    intervalMs: 0,
    signal: controller.signal,
    onLog: () => {
      throw new Error('log sink crashed');
    },
    onRebuild: () => {
      rebuildCalls += 1;
      controller.abort();
      throw new Error('rebuild listener crashed');
    },
  });

  await watching;
  await delay(50);
  assert.equal(rebuildCalls, 1);
  assert.deepEqual(unhandled, []);
});

test('watchRoots and watchBox validate config, options, -0 durations, and snapshot options once', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-watch-val-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const validMemory = path.join(root, 'memory');
  const validOut = path.join(root, 'out');
  const validConfig = makeConfig(validOut, [validMemory]);

  // watchRoots rejects malformed configs, revoked Proxy, inherited scopes, sparse/blank/NUL roots.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const sparse = new Array(1);
  for (const badConfig of [
    null,
    revoked,
    {},
    Object.create({ scopes: validConfig.scopes }),
    makeConfig(validOut, ['']),
    makeConfig(validOut, ['   ']),
    makeConfig(validOut, [path.join(root, 'a\0b')]),
    makeConfig(validOut, sparse),
    makeConfig(validOut, revoked),
  ]) {
    assert.throws(
      () => watchRoots(badConfig),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }

  // watchBox rejects blank output, null/array/revoked-Proxy options, -0 ms, and invalid callbacks even with aborted signal.
  const aborted = AbortSignal.abort();
  await assert.rejects(
    () => watchBox(revoked, { signal: aborted }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, revoked),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, { signal: revoked }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(makeConfig('   ', [validMemory]), { signal: aborted }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, null),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, { debounceMs: -0, signal: aborted }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, { onLog: 'not-a-fn', signal: aborted }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(validConfig, { signal: 'not-a-signal' }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );

  // Inherited prototype options are ignored cleanly.
  const inheritedOpts = Object.assign(
    Object.create({ debounceMs: -1, intervalMs: -1 }),
    { signal: aborted }
  );
  await watchBox(validConfig, inheritedOpts);

  // Getter TOCTOU on options.onRebuild reads only once.
  let onRebuildReads = 0;
  const toctouOpts = { signal: aborted };
  Object.defineProperty(toctouOpts, 'onRebuild', {
    enumerable: true,
    get() {
      onRebuildReads += 1;
      return () => undefined;
    },
  });
  await watchBox(validConfig, toctouOpts);
  assert.equal(onRebuildReads, 1);
});
