import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildBox } from '../dist/build.js';
import { withBuildLock } from '../dist/build-lock.js';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

const worker = new URL('./fixtures/build-worker.mjs', import.meta.url);
const fixtures = new WeakMap();

function trackChild(t, child) {
  child.stdout?.resume();
  const closed = new Promise((resolve) => child.once('close', resolve));
  fixtures.get(t).children.add({ child, closed });
  return closed;
}

async function cleanupFixture(t) {
  const { home, children } = fixtures.get(t);
  await Promise.all(
    [...children].map(async ({ child, closed }) => {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGKILL');
      let timer;
      try {
        await Promise.race([
          closed,
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('worker did not exit during cleanup')),
              5000
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    })
  );
  // Never delete output while a failed test still has a writer running.
  await rm(home, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 50,
  });
}

async function fixture(t) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-concurrency-'));
  fixtures.set(t, { home, children: new Set() });
  t.after(() => cleanupFixture(t));
  const config = {
    output: path.join(home, 'out'),
    grokHome: home,
    agents: ['box'],
    autoRebuild: true,
    scopes: {
      files: { roots: [path.join(home, 'notes')] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  await mkdir(config.scopes.files.roots[0]);
  const note = path.join(config.scopes.files.roots[0], 'note.md');
  await writeFile(note, 'Original synthetic knowledge.\n');
  await buildBox(config, new Date('2026-11-04T04:00:00.000Z'));
  return { home, config, note };
}

function start(t, spec) {
  const child = fork(worker, [JSON.stringify(spec)], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
  });
  const closed = trackChild(t, child);
  const messages = [];
  const waiters = new Set();
  let stderr = '';
  let ended = false;
  let spawnError;
  child.stderr.on('data', (data) => {
    stderr += data;
  });
  child.on('message', (message) => {
    messages.push(message);
    for (const check of waiters) check();
  });
  child.on('error', (error) => {
    spawnError = error;
    for (const check of waiters) check();
  });
  child.on('close', () => {
    ended = true;
    for (const check of waiters) check();
  });
  function until(events, after = 0) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(check);
        reject(new Error(`worker did not reach ${events}: ${stderr}`));
      }, 15000);
      function check() {
        const message = messages
          .slice(after)
          .find((item) => events.includes(item.event));
        if (!message && !spawnError && !ended) return;
        clearTimeout(timer);
        waiters.delete(check);
        if (message) resolve(message);
        else
          reject(
            spawnError ?? new Error(`worker exited before ${events}: ${stderr}`)
          );
      }
      waiters.add(check);
      check();
    });
  }
  return {
    child,
    until,
    checkpoint: () => messages.length,
    rebuilds: () =>
      messages
        .filter((item) => item.event === 'rebuilt')
        .map((item) => item.result),
    result: async () => {
      const message = await until(['result']);
      await closed;
      return message;
    },
  };
}

async function consistent(output) {
  const pins = JSON.parse(
    await readFile(path.join(output, 'pins.json'), 'utf8')
  );
  for (const [scope, pin] of Object.entries(pins.scopes)) {
    const bytes = await readFile(path.join(output, `${scope}.v5`));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256);
    assert.equal(mountKnowledgeImageV5(bytes).stateRoot, pin.stateRoot);
  }
  for (const name of ['knolo-mcp.json', 'knolo-mcp-shared.json']) {
    const mcp = JSON.parse(await readFile(path.join(output, name), 'utf8'));
    assert.deepEqual(
      mcp.mounts.map((mount) => mount.id).sort(),
      Object.keys(pins.scopes).sort()
    );
    for (const mount of mcp.mounts) {
      const pin = pins.scopes[mount.id];
      assert.equal(mount.sha256, pin.sha256);
      assert.equal(mount.stateRoot, pin.stateRoot);
      assert.equal(mount.sourceDigest, pin.sourceDigest);
      assert.equal(mount.builtAt, pin.builtAt);
    }
  }
  assert.deepEqual(
    (await readdir(output)).filter((name) =>
      /\.(next|prev)$|^\.build.lock$/.test(name)
    ),
    []
  );
  return pins;
}

for (const [name, first, second] of [
  ['simultaneous manual builds', 'build', 'build'],
  ['concurrent ensure-fresh operations', 'fresh', 'fresh'],
  ['manual build overlapping automatic rebuild', 'build', 'fresh'],
  ['automatic rebuild overlapping manual build', 'fresh', 'build'],
]) {
  test(name, { timeout: 20000 }, async (t) => {
    const { config, note } = await fixture(t);
    await writeFile(note, 'Changed synthetic knowledge.\n');
    const a = start(t, { config, operation: first, pause: true });
    await a.until(['paused']);
    const b = start(t, { config, operation: second });
    // On upstream B finishes while A is paused. With exclusion B observes
    // contention, then waits until A is explicitly released.
    await b.until(['contended', 'result']);
    a.child.send('release');
    const results = await Promise.all([a.result(), b.result()]);
    for (const result of results) {
      assert.equal(result.error, undefined, JSON.stringify(result));
      if (result.result && 'ok' in result.result)
        assert.equal(result.result.ok, true);
    }
    const pins = await consistent(config.output);
    if (first === 'fresh' || second === 'fresh') {
      const record = JSON.parse(
        await readFile(
          path.join(config.output, 'auto-rebuild.json'),
          'utf8'
        ).catch(() => 'null')
      );
      // A manual winner can make the automatic operation a no-op.
      if (record) assert.equal(record.ok, true);
    }
    assert.deepEqual(await buildBox(config), pins);
    await consistent(config.output);
  });
}

test(
  'different output directories build independently',
  { timeout: 20000 },
  async (t) => {
    const { config, note, home } = await fixture(t);
    await writeFile(note, 'Independent synthetic knowledge.\n');
    const a = start(t, { config, pause: true });
    await a.until(['paused']);
    const other = { ...config, output: path.join(home, 'other') };
    const b = start(t, { config: other });
    assert.equal((await b.result()).error, undefined);
    await consistent(other.output);
    a.child.send('release');
    assert.equal((await a.result()).error, undefined);
    await consistent(config.output);
  }
);

test('publication refuses pre-existing staging files and aliases without changing their contents', async (t) => {
  const { home, config, note } = await fixture(t);
  const victim = path.join(home, 'unrelated.txt');
  const original = 'Unrelated user data.\n';
  await writeFile(victim, original);
  const liveFiles = [
    'policy.json',
    'files.v5',
    'pins.json',
    'knolo-mcp.json',
    'knolo-mcp-shared.json',
  ];
  const before = await Promise.all(
    liveFiles.map((name) => readFile(path.join(config.output, name)))
  );
  const stage = path.join(config.output, 'pins.json.next');
  await writeFile(note, 'Updated synthetic knowledge.\n');

  for (const kind of ['hardlink', 'symlink', 'regular']) {
    try {
      if (kind === 'hardlink') await link(victim, stage);
      else if (kind === 'symlink') await symlink(victim, stage, 'file');
      else await writeFile(stage, original);
    } catch (error) {
      if (
        kind === 'symlink' &&
        process.platform === 'win32' &&
        ['EPERM', 'EACCES'].includes(error.code)
      ) {
        t.diagnostic(
          'file symlink privilege unavailable; hardlink case still tested'
        );
        continue;
      }
      throw error;
    }
    const result = await buildBox(config).then(
      () => null,
      (error) => error
    );
    assert.equal(await readFile(victim, 'utf8'), original, kind);
    assert.equal(result?.code, 'EEXIST', kind);
    assert.equal(await readFile(stage, 'utf8'), original, kind);
    assert.deepEqual(
      await Promise.all(
        liveFiles.map((name) => readFile(path.join(config.output, name)))
      ),
      before
    );
    assert.equal((await lstat(stage)).isSymbolicLink(), kind === 'symlink');
    assert.deepEqual(
      (await readdir(config.output)).filter((name) =>
        /\.(next|prev)$|^\.build.lock$/.test(name)
      ),
      ['pins.json.next']
    );
    // Simulate manual recovery with the writer stopped after rejection.
    await rm(stage);
  }

  await buildBox(config);
  await consistent(config.output);
});

test('a write failure cleans only staging files created by this build', async (t) => {
  const { config, note } = await fixture(t);
  const before = await consistent(config.output);
  await writeFile(note, 'Updated synthetic knowledge.\n');
  const failed = await start(t, {
    config,
    failStageWrite: 'pins.json.next',
  }).result();
  assert.equal(failed.error.code, 'ENOSPC');
  assert.deepEqual(await consistent(config.output), before);
  await buildBox(config);
  const after = await consistent(config.output);
  assert.notEqual(after.scopes.files.sha256, before.scopes.files.sha256);
});

test('publication failure restores the previous generation and releases exclusion', async (t) => {
  const { config, note } = await fixture(t);
  const names = [
    'policy.json',
    'files.v5',
    'pins.json',
    'knolo-mcp.json',
    'knolo-mcp-shared.json',
  ];
  const before = await Promise.all(
    names.map((name) => readFile(path.join(config.output, name)))
  );
  await writeFile(note, 'Failure synthetic knowledge.\n');
  const failing = start(t, { config, fail: true, operation: 'fresh' });
  assert.equal((await failing.result()).result.ok, false);
  assert.deepEqual(
    await Promise.all(
      names.map((name) => readFile(path.join(config.output, name)))
    ),
    before
  );
  await consistent(config.output);
  const retry = start(t, { config });
  assert.equal((await retry.result()).error, undefined);
  await consistent(config.output);
});

test('failed first publication removes the new policy and image before retry', async (t) => {
  const { config, home } = await fixture(t);
  config.output = path.join(home, 'first-build');
  const failed = await start(t, { config, fail: true }).result();
  assert.equal(failed.error.code, 'EIO');
  assert.deepEqual(await readdir(config.output), ['audit']);
  await buildBox(config);
  await consistent(config.output);
});

test('failed publication rolls back a new scope alongside an existing one', async (t) => {
  const { config, home, note } = await fixture(t);
  const before = await consistent(config.output);
  const skills = path.join(home, 'skills');
  config.scopes.skills.roots = [skills];
  await mkdir(skills);
  await writeFile(path.join(skills, 'SKILL.md'), 'New skill.\n');
  await writeFile(note, 'Changed note.\n');

  const failed = await start(t, { config, fail: true }).result();
  assert.equal(failed.error.code, 'EIO');
  assert.deepEqual(await consistent(config.output), before);
  assert.ok(!(await readdir(config.output)).includes('skills.v5'));

  await buildBox(config);
  const after = await consistent(config.output);
  assert.ok(after.scopes.skills);
  assert.notEqual(after.scopes.files.sha256, before.scopes.files.sha256);
});

for (const [first, second] of [
  ['build', 'watch'],
  ['fresh', 'watch'],
  ['watch', 'build'],
  ['watch', 'fresh'],
  ['watch', 'watch'],
]) {
  test(
    `watcher transaction overlap: ${first} versus ${second}`,
    { timeout: 25000 },
    async (t) => {
      const { config, note } = await fixture(t);
      await writeFile(note, 'Synthetic watcher overlap.\n');
      const a = start(t, {
        config,
        operation: first,
        pause: true,
        traceLock: true,
      });
      await a.until(['paused']);
      const b = start(t, { config, operation: second, traceLock: true });
      await b.until(['contended', 'rebuilt', 'result']);
      a.child.send('release');
      if (first === 'watch') {
        await a.until(['rebuilt']);
        a.child.send('stop');
      }
      const aResult = await a.result();
      if (second === 'watch') {
        await b.until(['released', 'rebuilt']);
        b.child.send('stop');
      }
      const bResult = await b.result();
      for (const result of [aResult, bResult]) {
        assert.equal(result.error, undefined);
        if (result.result && 'ok' in result.result)
          assert.equal(result.result.ok, true);
      }
      for (const result of [...a.rebuilds(), ...b.rebuilds()])
        assert.equal(result.ok, true);
      await consistent(config.output);
      const record = JSON.parse(
        await readFile(
          path.join(config.output, 'auto-rebuild.json'),
          'utf8'
        ).catch(() => 'null')
      );
      if (record) assert.equal(record.ok, true);
    }
  );
}

test(
  'public rebuildChanged waits and rechecks freshness after another build',
  { timeout: 20000 },
  async (t) => {
    const { config, note } = await fixture(t);
    await writeFile(note, 'Synthetic direct rebuild.\n');
    const a = start(t, { config, pause: true });
    await a.until(['paused']);
    const b = start(t, { config, operation: 'changed' });
    await b.until(['contended', 'result']);
    a.child.send('release');
    const [ar, br] = await Promise.all([a.result(), b.result()]);
    await consistent(config.output);
    assert.equal(ar.error, undefined);
    assert.equal(br.error, undefined);
    assert.equal(br.result, null);
    await assert.rejects(
      () => readFile(path.join(config.output, 'auto-rebuild.json')),
      (error) => error.code === 'ENOENT'
    );
  }
);

test('queued rebuildChanged sees source edits after it starts waiting', async (t) => {
  const { config, note } = await fixture(t);
  const a = start(t, { config, pause: true });
  await a.until(['paused']);
  const b = start(t, { config, operation: 'changed' });
  await b.until(['contended']);
  await writeFile(note, 'Edited during the direct rebuild wait.\n');
  a.child.send('release');
  assert.equal((await a.result()).error, undefined);
  const result = (await b.result()).result;
  assert.equal(result.ok, true);
  assert.deepEqual(result.scopes, ['files']);
  const pins = await consistent(config.output);
  assert.deepEqual(await buildBox(config), pins);
});

test(
  'watcher retries BOX_BUSY with its interval disabled',
  { timeout: 30000 },
  async (t) => {
    const { config, note, home } = await fixture(t);
    await writeFile(note, 'Synthetic lock holder corpus.\n');
    const otherRoot = path.join(home, 'watch-notes');
    await mkdir(otherRoot);
    await writeFile(
      path.join(otherRoot, 'note.md'),
      'Synthetic pending watcher corpus.\n'
    );
    const other = {
      ...config,
      scopes: { ...config.scopes, files: { roots: [otherRoot] } },
    };
    const a = start(t, { config, pause: true });
    await a.until(['paused']);
    const watcher = start(t, {
      config: other,
      operation: 'watch',
      traceLock: true,
    });
    await watcher.until(['contended']);
    await watcher.until(['busy']);
    a.child.send('release');
    assert.equal((await a.result()).error, undefined);
    assert.equal((await watcher.until(['rebuilt'])).result.ok, true);
    watcher.child.send('stop');
    assert.equal((await watcher.result()).error, undefined);
    await consistent(config.output);
  }
);

test(
  'watcher shutdown during contention reaps the child and leaves its owner alone',
  { timeout: 25000 },
  async (t) => {
    const { config, note } = await fixture(t);
    await writeFile(note, 'Synthetic shutdown corpus.\n');
    const a = start(t, { config, pause: true });
    await a.until(['paused']);
    const watcher = start(t, { config, operation: 'watch', traceLock: true });
    await watcher.until(['contended']);
    watcher.child.send('stop');
    assert.equal((await watcher.result()).error, undefined);
    assert.equal(watcher.child.exitCode, 0);
    assert.deepEqual(watcher.rebuilds(), []);
    assert.ok((await readdir(config.output)).includes('.build.lock'));
    a.child.send('release');
    assert.equal((await a.result()).error, undefined);
    await consistent(config.output);
  }
);

test('failed watcher publication preserves the generation and recovers on a later edit', async (t) => {
  const { config, note } = await fixture(t);
  const names = [
    'policy.json',
    'files.v5',
    'pins.json',
    'knolo-mcp.json',
    'knolo-mcp-shared.json',
  ];
  const before = await Promise.all(
    names.map((name) => readFile(path.join(config.output, name)))
  );
  await writeFile(note, 'Synthetic failing watcher publication.\n');
  const watcher = start(t, {
    config,
    operation: 'watch',
    fail: true,
  });
  assert.equal((await watcher.until(['rebuilt'])).result.ok, false);
  assert.deepEqual(
    await Promise.all(
      names.map((name) => readFile(path.join(config.output, name)))
    ),
    before
  );
  await consistent(config.output);
  const cursor = watcher.checkpoint();
  await writeFile(note, 'Synthetic clean watcher recovery.\n');
  assert.equal((await watcher.until(['rebuilt'], cursor)).result.ok, true);
  watcher.child.send('stop');
  assert.equal((await watcher.result()).error, undefined);
  await consistent(config.output);
});

test('lock cleanup preserves the build exception when both operations fail', async (t) => {
  const { config, note } = await fixture(t);
  await writeFile(note, 'Synthetic cleanup failure.\n');
  const failing = start(t, { config, fail: true, cleanupFail: true });
  const { error } = await failing.result();
  assert.equal(error.cause, 'EIO');
  assert.deepEqual(error.errors, ['EIO', 'EBUSY']);
  assert.ok((await readdir(config.output)).includes('.build.lock'));
});

test('lock cleanup errors after successful publication are reported', async (t) => {
  const { config, note } = await fixture(t);
  await writeFile(note, 'Synthetic successful publication.\n');
  const failing = start(t, { config, cleanupFail: true });
  assert.equal((await failing.result()).error.code, 'EBUSY');
  await rm(path.join(config.output, '.build.lock'), { recursive: true });
  await consistent(config.output);
});

test('fixture cleanup stops paused children before removing their output', async (t) => {
  const { config, home } = await fixture(t);
  const writer = start(t, { config, pause: true });
  await writer.until(['paused']);
  await cleanupFixture(t);
  assert.notEqual(writer.child.signalCode, null);
  await assert.rejects(
    () => readdir(home),
    (error) => error.code === 'ENOENT'
  );
});

test('queued freshness checks observe changed sources and retain the cooldown', async (t) => {
  const { config, note } = await fixture(t);
  const a = start(t, { config, pause: true });
  await a.until(['paused']);
  const b = start(t, { config, operation: 'fresh' });
  await b.until(['contended']);
  // B must collect the changed source after obtaining exclusion, even though
  // it was unchanged when B started waiting.
  await writeFile(note, 'Changed while waiting for the writer.\n');
  a.child.send('release');
  assert.equal((await a.result()).error, undefined);
  assert.equal((await b.result()).result.ok, true);
  const first = await consistent(config.output);
  await writeFile(note, 'Changed again during the cooldown.\n');
  const held = start(t, {
    config,
    operation: 'fresh',
    now: '2026-11-04T04:00:06.000Z',
  });
  assert.equal((await held.result()).result.ok, true);
  assert.deepEqual(await consistent(config.output), first);
  const later = start(t, {
    config,
    operation: 'fresh',
    now: '2026-11-04T04:00:07.000Z',
  });
  assert.equal((await later.result()).result.ok, true);
  assert.notEqual(
    (await consistent(config.output)).scopes.files.sha256,
    first.scopes.files.sha256
  );
});

test('output aliases share the same exclusion', async (t) => {
  const { config, home } = await fixture(t);
  const alias = path.join(home, 'alias');
  await symlink(
    config.output,
    alias,
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  const a = start(t, { config, pause: true });
  await a.until(['paused']);
  const b = start(t, { config: { ...config, output: alias } });
  await b.until(['contended']);
  a.child.send('release');
  for (const result of await Promise.all([a.result(), b.result()]))
    assert.equal(result.error, undefined);
  await consistent(config.output);
});

test(
  'aged active and abandoned locks fail closed with bounded waiting',
  { timeout: 30000 },
  async (t) => {
    const { config, note } = await fixture(t);
    const a = start(t, { config, pause: true });
    await a.until(['paused']);
    const lock = path.join(config.output, '.build.lock');
    const old = new Date('2000-01-01T00:00:00Z');
    await utimes(lock, old, old);
    const pins = await readFile(path.join(config.output, 'pins.json'));
    const live = start(t, { config });
    await live.until(['contended']);
    assert.equal((await live.result()).error.code, 'BOX_BUSY');
    // Even an ancient lock cannot be stolen from a paused, active process.
    a.child.send('release');
    assert.equal((await a.result()).error, undefined);
    await consistent(config.output);

    await writeFile(note, 'Abandoned writer source.\n');
    const abandoned = start(t, { config, pause: true, pauseAt: 'pins.json' });
    await abandoned.until(['paused']);
    const closed = once(abandoned.child, 'close');
    abandoned.child.kill('SIGKILL');
    await closed;
    const names = await readdir(config.output);
    const next = start(t, { config, operation: 'fresh' });
    assert.equal((await next.result()).error.code, 'BOX_BUSY');
    assert.deepEqual(await readdir(config.output), names);
    assert.deepEqual(
      await readFile(path.join(config.output, 'pins.json')),
      pins
    );
    const { agentId: _agentId, ...plugin } = JSON.parse(
      await readFile(path.join(config.output, 'knolo-mcp.json'), 'utf8')
    );
    await assert.rejects(
      () => KnoloOpenClawService.create(plugin),
      (error) => error.code === 'IMAGE_INVALID'
    );
    // Operator recovery is explicit and happens only after all writers stop.
    for (const name of names.filter((name) => name.endsWith('.prev'))) {
      const live = path.join(config.output, name.slice(0, -5));
      await rm(live, { force: true });
      await rename(path.join(config.output, name), live);
    }
    for (const name of names.filter((name) => name.endsWith('.next')))
      await rm(path.join(config.output, name));
    await rm(lock, { recursive: true });
    await consistent(config.output);
    const recovered = start(t, { config });
    assert.equal((await recovered.result()).error, undefined);
    await consistent(config.output);
  }
);

test(
  'repeated child-process writers publish consistent pins with different corpora',
  { timeout: 30000 },
  async (t) => {
    const { config, home } = await fixture(t);
    const roots = await Promise.all(
      ['one', 'two', 'three'].map(async (name) => {
        const root = path.join(home, name);
        await mkdir(root);
        await writeFile(
          path.join(root, 'note.md'),
          `Synthetic corpus ${name}.\n`
        );
        return root;
      })
    );
    for (let round = 0; round < 5; round += 1) {
      const writers = roots.map((root) =>
        start(t, {
          config: {
            ...config,
            scopes: { ...config.scopes, files: { roots: [root] } },
          },
        })
      );
      for (const result of await Promise.all(
        writers.map((writer) => writer.result())
      ))
        assert.equal(result.error, undefined);
      await consistent(config.output);
    }
  }
);

test('interleaved staging cannot publish one corpus with another corpus pin', async (t) => {
  const { config, note, home } = await fixture(t);
  await writeFile(note, 'Synthetic corpus A.\n');
  const otherRoot = path.join(home, 'other-notes');
  await mkdir(otherRoot);
  await writeFile(path.join(otherRoot, 'note.md'), 'Synthetic corpus B.\n');
  const other = {
    ...config,
    scopes: { ...config.scopes, files: { roots: [otherRoot] } },
  };
  const a = start(t, { config, pauseStage: 'pins.json.next' });
  await a.until(['paused']);
  const b = start(t, { config: other, pause: true });
  const overlap = await b.until(['contended', 'paused']);
  a.child.send('release');
  const aResult = await a.result();
  if (overlap.event === 'contended') await b.until(['paused']);
  b.child.send('release');
  const bResult = await b.result();
  // On upstream A installs B's image with A's pins and B then fails. Check
  // integrity first, so the regression demonstrates actual final corruption.
  await consistent(config.output);
  assert.equal(aResult.error, undefined);
  assert.equal(bResult.error, undefined);
});

test('CLI builds and ensure-fresh processes share writer exclusion', async (t) => {
  const { config, note, home } = await fixture(t);
  const configPath = path.join(home, 'box.json');
  await writeFile(configPath, JSON.stringify(config));
  const bin = new URL('../bin/knolo-box.mjs', import.meta.url);
  for (let round = 0; round < 3; round += 1) {
    await writeFile(note, `Synthetic CLI corpus ${round}.\n`);
    const runs = ['build', 'ensure-fresh', 'build'].map(
      (command) =>
        new Promise((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [fileURLToPath(bin), command, '--config', configPath],
            { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
          );
          trackChild(t, child);
          let stderr = '';
          child.stdout.resume();
          child.stderr.on('data', (data) => {
            stderr += data;
          });
          child.once('error', reject);
          child.once('close', (code) =>
            code === 0
              ? resolve()
              : reject(new Error(`CLI exited ${code}: ${stderr}`))
          );
        })
    );
    await Promise.all(runs);
    await consistent(config.output);
  }
});

test('withBuildLock retries transient Windows EPERM during lock handoff', async (t) => {
  const { config } = await fixture(t);
  const workerRun = start(t, {
    config,
    operation: 'lock',
    mkdirLockErrors: ['EPERM', 'EPERM'],
    lockOptions: {
      platform: 'win32',
      waitMs: 2000,
      retryMs: 10,
      windowsEpermWaitMs: 1000,
    },
  });
  const outcome = await workerRun.result();
  assert.equal(outcome.error, undefined, JSON.stringify(outcome));
  assert.equal(outcome.result, 'locked');
  assert.equal(outcome.mkdirAttempts, 3);
  assert.ok(!(await readdir(config.output)).includes('.build.lock'));
});

test('withBuildLock retries transient Windows EPERM interleaved with EEXIST contention', async (t) => {
  const { config } = await fixture(t);
  const workerRun = start(t, {
    config,
    operation: 'lock',
    mkdirLockErrors: ['EEXIST', 'EPERM', 'EEXIST', 'EPERM'],
    lockOptions: {
      platform: 'win32',
      waitMs: 2000,
      retryMs: 10,
      windowsEpermWaitMs: 1000,
    },
  });
  const outcome = await workerRun.result();
  assert.equal(outcome.error, undefined, JSON.stringify(outcome));
  assert.equal(outcome.result, 'locked');
  assert.equal(outcome.mkdirAttempts, 5);
  assert.ok(!(await readdir(config.output)).includes('.build.lock'));
});

test('withBuildLock rethrows persistent Windows EPERM instead of reporting BOX_BUSY', async (t) => {
  const { config } = await fixture(t);
  const workerRun = start(t, {
    config,
    operation: 'lock',
    mkdirLockAlways: 'EPERM',
    lockOptions: {
      platform: 'win32',
      waitMs: 5000,
      retryMs: 10,
      windowsEpermWaitMs: 60,
    },
  });
  const outcome = await workerRun.result();
  assert.equal(outcome.error?.code, 'EPERM');
  assert.ok(outcome.mkdirAttempts >= 2, JSON.stringify(outcome));
  assert.ok(
    outcome.elapsedMs < 2500,
    `expected bounded EPERM failure, took ${outcome.elapsedMs}ms`
  );

  // Persistent EPERM without prior EEXIST still rethrows EPERM even when waitMs < windowsEpermWaitMs.
  const shortWaitEperm = start(t, {
    config,
    operation: 'lock',
    mkdirLockAlways: 'EPERM',
    lockOptions: {
      platform: 'win32',
      waitMs: 60,
      retryMs: 10,
      windowsEpermWaitMs: 500,
    },
  });
  const shortWaitOutcome = await shortWaitEperm.result();
  assert.equal(shortWaitOutcome.error?.code, 'EPERM');
  assert.ok(
    shortWaitOutcome.mkdirAttempts >= 2,
    JSON.stringify(shortWaitOutcome)
  );

  // Sustained EPERM after prior EEXIST still rethrows EPERM once windowsEpermWaitMs expires.
  const epermAfterEexist = start(t, {
    config,
    operation: 'lock',
    mkdirLockErrors: ['EEXIST'],
    mkdirLockAlways: 'EPERM',
    lockOptions: {
      platform: 'win32',
      waitMs: 5000,
      retryMs: 10,
      windowsEpermWaitMs: 60,
    },
  });
  const epermAfterEexistOutcome = await epermAfterEexist.result();
  assert.equal(epermAfterEexistOutcome.error?.code, 'EPERM');
  assert.ok(
    epermAfterEexistOutcome.mkdirAttempts >= 3,
    JSON.stringify(epermAfterEexistOutcome)
  );
  assert.ok(
    epermAfterEexistOutcome.elapsedMs < 2500,
    `expected bounded post-EEXIST EPERM failure, took ${epermAfterEexistOutcome.elapsedMs}ms`
  );

  // When EEXIST contention exhausts waitMs during a transient Windows handoff EPERM,
  // report BOX_BUSY so retryable callers (such as watchBox) reschedule instead of dropping work.
  const busyAtHandoff = start(t, {
    config,
    operation: 'lock',
    mkdirLockErrors: ['EEXIST', 'EEXIST'],
    mkdirLockAlways: 'EPERM',
    lockOptions: {
      platform: 'win32',
      waitMs: 120,
      retryMs: 10,
      windowsEpermWaitMs: 2000,
    },
  });
  const busyAtHandoffOutcome = await busyAtHandoff.result();
  assert.equal(busyAtHandoffOutcome.error?.code, 'BOX_BUSY');
  assert.ok(
    busyAtHandoffOutcome.mkdirAttempts >= 3,
    JSON.stringify(busyAtHandoffOutcome)
  );

  // Sustained EEXIST after a transient EPERM still fails closed with BOX_BUSY.
  const lockPath = path.join(config.output, '.build.lock');
  await mkdir(lockPath);
  try {
    const busyRun = start(t, {
      config,
      operation: 'lock',
      mkdirLockErrors: ['EPERM'],
      lockOptions: {
        platform: 'win32',
        waitMs: 250,
        retryMs: 10,
        windowsEpermWaitMs: 150,
      },
    });
    const busyOutcome = await busyRun.result();
    assert.equal(busyOutcome.error?.code, 'BOX_BUSY');
    assert.ok(busyOutcome.mkdirAttempts >= 2, JSON.stringify(busyOutcome));
  } finally {
    await rm(lockPath, { recursive: true, force: true });
  }
});

test('withBuildLock fails immediately on POSIX EPERM without retrying', async (t) => {
  const { config } = await fixture(t);
  for (const platform of ['linux', 'darwin']) {
    const workerRun = start(t, {
      config,
      operation: 'lock',
      mkdirLockErrors: ['EPERM'],
      lockOptions: {
        platform,
        waitMs: 2000,
        retryMs: 10,
        windowsEpermWaitMs: 1000,
      },
    });
    const outcome = await workerRun.result();
    assert.equal(outcome.error?.code, 'EPERM');
    assert.equal(outcome.mkdirAttempts, 1);
  }
});

test('withBuildLock retries transient Windows lock cleanup EBUSY and EPERM', async (t) => {
  const { config } = await fixture(t);
  const released = start(t, {
    config,
    operation: 'lock',
    rmdirLockErrors: ['EBUSY', 'EPERM'],
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 1000,
    },
  });
  const releasedOutcome = await released.result();
  assert.equal(
    releasedOutcome.error,
    undefined,
    JSON.stringify(releasedOutcome)
  );
  assert.equal(releasedOutcome.result, 'locked');
  assert.equal(releasedOutcome.rmdirAttempts, 3);
  assert.ok(!(await readdir(config.output)).includes('.build.lock'));

  // Transient cleanup EBUSY after an action error still cleans up the lock and
  // surfaces the original action error without wrapping into AggregateError.
  const actionFailed = start(t, {
    config,
    operation: 'lock',
    lockActionFail: 'EIO',
    rmdirLockErrors: ['EBUSY'],
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 1000,
    },
  });
  const actionOutcome = await actionFailed.result();
  assert.equal(actionOutcome.error?.code, 'EIO');
  assert.equal(actionOutcome.error?.errors, undefined);
  assert.equal(actionOutcome.rmdirAttempts, 2);
  assert.ok(!(await readdir(config.output)).includes('.build.lock'));

  // POSIX and non-transient Windows cleanup errors fail immediately.
  const posixCleanup = start(t, {
    config,
    operation: 'lock',
    rmdirLockErrors: ['EBUSY'],
    lockOptions: {
      platform: 'linux',
      retryMs: 10,
      windowsCleanupWaitMs: 250,
    },
  });
  const posixOutcome = await posixCleanup.result();
  assert.equal(posixOutcome.error?.code, 'EBUSY');
  assert.equal(posixOutcome.rmdirAttempts, 1);
  await rm(path.join(config.output, '.build.lock'), {
    recursive: true,
    force: true,
  });

  const nonEmptyCleanup = start(t, {
    config,
    operation: 'lock',
    rmdirLockErrors: ['ENOTEMPTY'],
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 250,
    },
  });
  const nonEmptyOutcome = await nonEmptyCleanup.result();
  assert.equal(nonEmptyOutcome.error?.code, 'ENOTEMPTY');
  assert.equal(nonEmptyOutcome.rmdirAttempts, 1);
  await rm(path.join(config.output, '.build.lock'), {
    recursive: true,
    force: true,
  });

  // Persistent Windows cleanup EBUSY retries until windowsCleanupWaitMs expires,
  // then rethrows EBUSY on success and AggregateError on action failure.
  const persistentCleanup = start(t, {
    config,
    operation: 'lock',
    rmdirLockAlways: 'EBUSY',
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 60,
    },
  });
  const persistentCleanupOutcome = await persistentCleanup.result();
  assert.equal(persistentCleanupOutcome.error?.code, 'EBUSY');
  assert.ok(
    persistentCleanupOutcome.rmdirAttempts >= 2,
    JSON.stringify(persistentCleanupOutcome)
  );
  assert.ok((await readdir(config.output)).includes('.build.lock'));
  await rm(path.join(config.output, '.build.lock'), {
    recursive: true,
    force: true,
  });

  const persistentActionCleanup = start(t, {
    config,
    operation: 'lock',
    lockActionFail: 'EIO',
    rmdirLockAlways: 'EBUSY',
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 60,
    },
  });
  const persistentActionOutcome = await persistentActionCleanup.result();
  assert.equal(persistentActionOutcome.error?.cause, 'EIO');
  assert.deepEqual(persistentActionOutcome.error?.errors, ['EIO', 'EBUSY']);
  assert.ok(
    persistentActionOutcome.rmdirAttempts >= 2,
    JSON.stringify(persistentActionOutcome)
  );
  assert.ok((await readdir(config.output)).includes('.build.lock'));
  await rm(path.join(config.output, '.build.lock'), {
    recursive: true,
    force: true,
  });

  // Zero Windows retry windows fail immediately after one attempt.
  const zeroCleanup = start(t, {
    config,
    operation: 'lock',
    rmdirLockErrors: ['EBUSY'],
    lockOptions: {
      platform: 'win32',
      retryMs: 10,
      windowsCleanupWaitMs: 0,
    },
  });
  const zeroCleanupOutcome = await zeroCleanup.result();
  assert.equal(zeroCleanupOutcome.error?.code, 'EBUSY');
  assert.equal(zeroCleanupOutcome.rmdirAttempts, 1);
  await rm(path.join(config.output, '.build.lock'), {
    recursive: true,
    force: true,
  });

  const zeroEperm = start(t, {
    config,
    operation: 'lock',
    mkdirLockErrors: ['EPERM'],
    lockOptions: {
      platform: 'win32',
      waitMs: 500,
      retryMs: 10,
      windowsEpermWaitMs: 0,
    },
  });
  const zeroEpermOutcome = await zeroEperm.result();
  assert.equal(zeroEpermOutcome.error?.code, 'EPERM');
  assert.equal(zeroEpermOutcome.mkdirAttempts, 1);
});

test('withBuildLock rejects non-finite or out-of-range timing options fail-closed', async (t) => {
  const { config } = await fixture(t);
  for (const options of [
    { waitMs: Number.NaN },
    { waitMs: Number.POSITIVE_INFINITY },
    { waitMs: -1 },
    { retryMs: Number.NaN },
    { retryMs: 0 },
    { retryMs: -5 },
    { windowsEpermWaitMs: Number.NaN },
    { windowsEpermWaitMs: Number.POSITIVE_INFINITY },
    { windowsEpermWaitMs: -1 },
    { windowsCleanupWaitMs: Number.NaN },
    { windowsCleanupWaitMs: Number.POSITIVE_INFINITY },
    { windowsCleanupWaitMs: -1 },
  ]) {
    let called = false;
    await assert.rejects(
      () =>
        withBuildLock(
          config.output,
          async () => {
            called = true;
            return 'unexpected';
          },
          options
        ),
      { name: 'RangeError' }
    );
    assert.equal(called, false);
    assert.ok(!(await readdir(config.output)).includes('.build.lock'));
  }
});

if (process.platform === 'win32') {
  test('buildBox recovers from transient Windows lock EPERM and EBUSY with default options', async (t) => {
    const { config, note } = await fixture(t);
    await writeFile(note, 'Recovered Windows lock handoff.\n');
    const workerRun = start(t, {
      config,
      mkdirLockErrors: ['EPERM', 'EPERM'],
      rmdirLockErrors: ['EBUSY'],
    });
    const outcome = await workerRun.result();
    assert.equal(outcome.error, undefined, JSON.stringify(outcome));
    assert.equal(outcome.mkdirAttempts, 3);
    assert.equal(outcome.rmdirAttempts, 2);
    await consistent(config.output);
  });
}

test('mcpBinPath resolves canonical realpath, skips directories, and launch.ts enforces shell:false and listener cleanup', async () => {
  const {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    realpathSync,
    rmSync,
    symlinkSync,
    writeFileSync,
  } = await import('node:fs');
  const { mcpBinPath } = await import('../dist/launch.js');

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-launch-test-'));
  try {
    const badBinDir = path.join(
      dir,
      'child',
      'node_modules',
      '@knolo',
      'mcp',
      'bin',
      'knolo-mcp.mjs'
    );
    mkdirSync(badBinDir, { recursive: true });
    const goodBinDir = path.join(dir, 'node_modules', '@knolo', 'mcp', 'bin');
    mkdirSync(goodBinDir, { recursive: true });
    const goodBin = path.join(goodBinDir, 'knolo-mcp.mjs');
    writeFileSync(goodBin, '#!/usr/bin/env node\n', 'utf8');

    const resolved = mcpBinPath(path.join(dir, 'child'));
    assert.equal(resolved, realpathSync(goodBin));

    const symDir = path.join(dir, 'sym-root');
    const symBinDir = path.join(symDir, 'node_modules', '@knolo', 'mcp', 'bin');
    mkdirSync(symBinDir, { recursive: true });
    const symBin = path.join(symBinDir, 'knolo-mcp.mjs');
    try {
      symlinkSync(goodBin, symBin, 'file');
      assert.equal(mcpBinPath(symDir), realpathSync(goodBin));
    } catch (error) {
      if (
        !error ||
        typeof error !== 'object' ||
        !['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)
      ) {
        throw error;
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const source = readFileSync(
    new URL('../src/launch.ts', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('shell: false'), true);
  assert.equal(source.includes('MAX_ASCENT_HOPS'), true);
  assert.equal(source.includes("child.off('exit', onExit)"), true);
});
