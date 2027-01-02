import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const box = await import('../dist/index.js');
const { main } = await import('../dist/cli.js');
const { mountKnowledgeImageV5 } = await import('@knolo/core');
const { boxStatus, buildBox, loadBoxConfig, watchBox, watchRoots } = box;

const binPath = fileURLToPath(new URL('../bin/knolo-box.mjs', import.meta.url));

async function tempHome() {
  return mkdtemp(path.join(os.tmpdir(), 'knolo-box-watch-'));
}

async function memoryBox(home, extra = {}) {
  const grok = path.join(home, 'grok');
  const memory = path.join(grok, 'memory-v2');
  const topic = path.join(memory, 'topics', 'note.md');
  await mkdir(path.dirname(topic), { recursive: true });
  await writeFile(topic, 'WATCH_PHRASE original line.\n');
  const configPath = path.join(home, 'box.json');
  await writeFile(
    configPath,
    `${JSON.stringify({
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [memory] },
        transcripts: { roots: [] },
      },
      ...extra,
    })}\n`
  );
  const config = await loadBoxConfig(configPath, {}, home);
  return { grok, memory, topic, configPath, config };
}

async function imageText(output, scope) {
  const image = mountKnowledgeImageV5(
    await readFile(path.join(output, `${scope}.v5`))
  );
  return image.objects
    .map((object) => Buffer.from(object.bytes).toString('utf8'))
    .join('\n');
}

async function waitFor(predicate, label, timeoutMs = 8_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await predicate()) return;
    } catch (error) {
      // Rebuild swaps the live image through a brief missing-file window.
      if (!isEnoent(error)) throw error;
    }
    await delay(25);
  }
  assert.fail(`timed out waiting for ${label}`);
}

function isEnoent(error) {
  return Boolean(error) && typeof error === 'object' && error.code === 'ENOENT';
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startWatch(config, options = {}) {
  const controller = new AbortController();
  const events = [];
  const logs = [];
  const done = watchBox(config, {
    debounceMs: 100,
    intervalMs: 0,
    ...options,
    signal: controller.signal,
    onRebuild: (event) => events.push(event),
    onLog: (line) => logs.push(line),
  });
  return {
    events,
    logs,
    async stop() {
      controller.abort();
      await done;
    },
  };
}

test('watch rebuilds a changed scope once after a burst of writes', async () => {
  const home = await tempHome();
  const { topic, config } = await memoryBox(home);
  await buildBox(config, new Date('2026-12-01T00:00:00.000Z'));
  const before = JSON.parse(
    await readFile(path.join(config.output, 'pins.json'), 'utf8')
  );
  // The burst has to finish inside one quiet period. A 20ms gap between
  // writes was enough, on a slow runner, for the 300ms debounce to fire
  // twice and rebuild the scope twice.
  const debounceMs = 500;
  const watcher = startWatch(config, { debounceMs });
  try {
    await waitFor(
      () => watcher.logs.some((line) => line.startsWith('watching 1 of 1')),
      'watch start'
    );
    // Unchanged sources at start: the first check does not rebuild.
    await delay(150);
    assert.equal(watcher.events.length, 0);

    for (let index = 0; index < 5; index += 1) {
      await writeFile(topic, `WATCH_PHRASE edit number ${index}.\n`);
    }
    await waitFor(() => watcher.events.length >= 1, 'rebuild');
    await delay(debounceMs + 400);
    assert.equal(watcher.events.length, 1, 'one rebuild for the burst');
    const [event] = watcher.events;
    assert.equal(event.ok, true);
    assert.deepEqual(event.scopes, ['memory']);

    assert.match(await imageText(config.output, 'memory'), /edit number 4/);
    const after = JSON.parse(
      await readFile(path.join(config.output, 'pins.json'), 'utf8')
    );
    assert.notEqual(after.scopes.memory.sha256, before.scopes.memory.sha256);
    const status = await boxStatus(config);
    assert.equal(status[0].stale, false);
    assert.equal(status[0].pinMatches, true);
    const record = JSON.parse(
      await readFile(path.join(config.output, 'auto-rebuild.json'), 'utf8')
    );
    assert.equal(record.ok, true);
    assert.equal(record.at, event.at);
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('watch builds a stale scope at start', async () => {
  const home = await tempHome();
  const { topic, config } = await memoryBox(home);
  await buildBox(config);
  await writeFile(topic, 'WATCH_PHRASE changed while nothing watched.\n');
  const watcher = startWatch(config);
  try {
    await waitFor(() => watcher.events.length >= 1, 'start rebuild');
    assert.equal(watcher.events[0].ok, true);
    assert.match(
      await imageText(config.output, 'memory'),
      /changed while nothing watched/
    );
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('a secret keeps the previous image, and the next clean edit recovers', async () => {
  const home = await tempHome();
  const { topic, config } = await memoryBox(home);
  await buildBox(config);
  const watcher = startWatch(config);
  try {
    await waitFor(() => watcher.logs.length >= 1, 'watch start');
    const beforeImage = await readFile(path.join(config.output, 'memory.v5'));
    const beforePins = await readFile(
      path.join(config.output, 'pins.json'),
      'utf8'
    );
    await writeFile(
      topic,
      '-----BEGIN PRIVATE KEY-----\nWATCH_PHRASE secret\n'
    );
    await waitFor(() => watcher.events.length >= 1, 'failed rebuild');
    const failed = watcher.events[0];
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.scopes, ['memory']);
    assert.equal(failed.reason.includes('PRIVATE KEY'), false);
    assert.deepEqual(
      await readFile(path.join(config.output, 'memory.v5')),
      beforeImage
    );
    assert.equal(
      await readFile(path.join(config.output, 'pins.json'), 'utf8'),
      beforePins
    );
    assert.ok(
      watcher.logs.some((line) => line.startsWith('rebuild of memory failed'))
    );

    await writeFile(topic, 'WATCH_PHRASE recovered line.\n');
    await waitFor(() => watcher.events.length >= 2, 'recovery');
    assert.equal(watcher.events[1].ok, true);
    assert.match(await imageText(config.output, 'memory'), /recovered line/);
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('the interval picks up a root created after the watch started', async () => {
  const home = await tempHome();
  const { config } = await memoryBox(home);
  const notes = path.join(home, 'notes');
  config.scopes.files.roots = [notes];
  await buildBox(config);
  const watcher = startWatch(config, { intervalMs: 200 });
  try {
    await waitFor(
      () => watcher.logs.some((line) => line.startsWith('watching 1 of 2')),
      'watch start'
    );
    await mkdir(notes, { recursive: true });
    await writeFile(path.join(notes, 'plan.md'), 'LATE_ROOT first note.\n');
    await waitFor(
      () => watcher.events.some((event) => event.scopes.includes('files')),
      'files rebuild'
    );
    assert.match(await imageText(config.output, 'files'), /LATE_ROOT first/);

    // The root now has a watcher, so an edit rebuilds without the interval.
    const count = watcher.events.length;
    await writeFile(path.join(notes, 'plan.md'), 'LATE_ROOT second note.\n');
    await waitFor(() => watcher.events.length > count, 'second rebuild');
    assert.match(await imageText(config.output, 'files'), /LATE_ROOT second/);
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('writes to an output inside a watched root do not loop', async () => {
  const home = await tempHome();
  const { memory, topic, config } = await memoryBox(home);
  config.output = path.join(memory, '.box-out');
  await buildBox(config);
  const watcher = startWatch(config);
  try {
    await waitFor(() => watcher.logs.length >= 1, 'watch start');
    await writeFile(topic, 'WATCH_PHRASE inside output test.\n');
    await waitFor(() => watcher.events.length >= 1, 'rebuild');
    await delay(800);
    assert.equal(watcher.events.length, 1);
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('watch follows a replacement root and later edits without polling', async () => {
  const home = await tempHome();
  const { memory, topic, config } = await memoryBox(home);
  await buildBox(config);
  let checks = 0;
  const watcher = startWatch(config, {
    now() {
      checks += 1;
      return new Date();
    },
  });
  try {
    await waitFor(() => watcher.logs.length >= 1, 'watch start');
    await delay(150);
    await rename(memory, path.join(home, 'detached-memory'));
    await mkdir(path.dirname(topic), { recursive: true });
    await writeFile(topic, 'WATCH_PHRASE replacement root.\n');
    await waitFor(() => watcher.events.length >= 1, 'replacement rebuild');
    assert.match(await imageText(config.output, 'memory'), /replacement root/);

    await writeFile(topic, 'WATCH_PHRASE edited replacement.\n');
    await waitFor(() => watcher.events.length >= 2, 'replacement edit');
    assert.match(
      await imageText(config.output, 'memory'),
      /edited replacement/
    );
    await delay(200);
    const before = checks;
    await writeFile(
      path.join(home, 'detached-memory', 'topics', 'note.md'),
      'WATCH_PHRASE detached edit.\n'
    );
    await writeFile(
      path.join(path.dirname(memory), 'sibling.md'),
      'unrelated sibling'
    );
    await delay(300);
    assert.equal(
      checks,
      before,
      'detached and sibling trees do not trigger checks'
    );
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('watch follows a removed root that returns after a quiet period without polling', async () => {
  const home = await tempHome();
  const { memory, topic, config } = await memoryBox(home);
  await buildBox(config);
  const watcher = startWatch(config);
  try {
    await waitFor(() => watcher.logs.length >= 1, 'watch start');
    await delay(150);
    await rm(memory, { recursive: true });
    // Let the removal check finish while the configured root is absent.
    await delay(400);
    await mkdir(path.dirname(topic), { recursive: true });
    await writeFile(topic, 'WATCH_PHRASE returned root.\n');
    await waitFor(
      async () =>
        (await imageText(config.output, 'memory')).includes('returned root'),
      'returned root rebuild'
    );
    assert.match(await imageText(config.output, 'memory'), /returned root/);

    await writeFile(topic, 'WATCH_PHRASE edited returned root.\n');
    await waitFor(
      async () =>
        (await imageText(config.output, 'memory')).includes(
          'edited returned root'
        ),
      'returned root edit'
    );
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test('watch limits do not turn zero debounce into a scan loop, and retries catch missed edits', async (t) => {
  const home = await tempHome();
  const { topic, config } = await memoryBox(home);
  await buildBox(config);
  let limited = true;
  let checks = 0;
  const attempts = { parent: 0, root: 0 };
  const handles = new Set();
  const stub = t.mock.method(fs, 'watch', (_dir, { recursive }) => {
    attempts[recursive ? 'root' : 'parent']++;
    // Linux can throw at registration. macOS can return a handle first,
    // then report the limit before any change event.
    if (limited && !recursive) {
      throw Object.assign(new Error('watch limit'), { code: 'ENOSPC' });
    }
    const handle = new EventEmitter();
    handles.add(handle);
    handle.close = () => handles.delete(handle);
    if (limited) {
      queueMicrotask(() =>
        handle.emit(
          'error',
          Object.assign(new Error('files'), { code: 'EMFILE' })
        )
      );
    }
    return handle;
  });
  syncBuiltinESMExports();
  const watcher = startWatch(config, {
    debounceMs: 0,
    now() {
      checks++;
      return new Date();
    },
  });
  try {
    await waitFor(() => checks > 0, 'initial check');
    await delay(200);
    assert.equal(checks, 1);
    assert.deepEqual(attempts, { parent: 1, root: 1 });
    assert.equal(handles.size, 0);
    assert.equal(
      watcher.logs.filter((line) => /retrying/.test(line)).length,
      1
    );

    await writeFile(topic, 'WATCH_PHRASE edit during outage.\n');
    limited = false;
    await waitFor(() => watcher.events.length > 0, 'recovery without polling');
    assert.deepEqual(attempts, { parent: 2, root: 2 });
    assert.equal(handles.size, 2);
    assert.match(
      await imageText(config.output, 'memory'),
      /edit during outage/
    );
  } finally {
    await watcher.stop();
    stub.mock.restore();
    syncBuiltinESMExports();
    await rm(home, { recursive: true, force: true });
  }
  assert.equal(handles.size, 0);
});

test('a limit retry during startup cannot double-attach a slow root', async (t) => {
  const home = await tempHome();
  const { grok, memory, config } = await memoryBox(home);
  const controller = new AbortController();
  const handles = new Set();
  let firstParent = true;
  let roots = 0;
  const watchStub = t.mock.method(fs, 'watch', (_dir, { recursive }) => {
    if (!recursive && firstParent) {
      firstParent = false;
      throw Object.assign(new Error('watch limit'), { code: 'ENOSPC' });
    }
    if (recursive) roots++;
    const handle = new EventEmitter();
    handles.add(handle);
    handle.close = () => handles.delete(handle);
    return handle;
  });
  const stat = fs.promises.stat;
  let slow = true;
  const statStub = t.mock.method(fs.promises, 'stat', async (dir, ...args) => {
    if (dir !== memory && dir !== grok) return stat(dir, ...args);
    if (dir === memory && slow) {
      slow = false;
      // Let the retry expire and any competing attachment finish before
      // the first root stat returns, without a five-second wall-clock wait.
      t.mock.timers.tick(5_000);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return fs.statSync(dir, ...args);
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  syncBuiltinESMExports();
  try {
    await watchBox(config, {
      intervalMs: 0,
      signal: controller.signal,
      onLog(line) {
        if (line.startsWith('watching ')) controller.abort();
      },
    });
    assert.deepEqual({ roots, open: handles.size }, { roots: 1, open: 0 });
  } finally {
    watchStub.mock.restore();
    statStub.mock.restore();
    t.mock.timers.reset();
    syncBuiltinESMExports();
    await rm(home, { recursive: true, force: true });
  }
});

test('watch roots are resolved, sorted, and listed once', () => {
  const config = {
    output: '/tmp/out',
    grokHome: '/tmp/grok',
    agents: ['box'],
    scopes: {
      files: { roots: ['/tmp/b', '/tmp/a'] },
      skills: { roots: ['/tmp/a/'] },
      memory: { roots: [] },
      transcripts: { roots: ['/tmp/c/../b'] },
    },
  };
  // Box stores paths with forward slashes on every system.
  const stored = (value) => path.resolve(value).split(path.sep).join('/');
  assert.deepEqual(watchRoots(config), [stored('/tmp/a'), stored('/tmp/b')]);
});

test('watch rejects a bad debounce or interval', async () => {
  const home = await tempHome();
  const { configPath, config } = await memoryBox(home);
  const errors = [];
  const original = console.error;
  console.error = (line) => errors.push(String(line));
  try {
    assert.equal(
      await main(
        ['watch', '--config', configPath, '--debounce', 'soon'],
        {},
        home
      ),
      1
    );
    assert.equal(
      await main(['watch', '--config', configPath, '--interval'], {}, home),
      1
    );
    assert.equal(
      await main(
        ['watch', '--config', configPath, '--interval', '1', '--interval', '2'],
        {},
        home
      ),
      1
    );
  } finally {
    console.error = original;
  }
  assert.match(errors[0], /BOX_CONFIG: --debounce needs a whole number/);
  assert.match(errors[1], /BOX_CONFIG: --interval needs a whole number/);
  assert.match(errors[2], /BOX_CONFIG: --interval accepts one value/);
  await assert.rejects(
    watchBox(config, { debounceMs: -1 }),
    /--debounce must be a whole number/
  );
  await rm(home, { recursive: true, force: true });
});

test('the CLI prints one JSON line per rebuild and exits 0 on SIGTERM', async () => {
  const home = await tempHome();
  const { topic, configPath, config } = await memoryBox(home);
  await buildBox(config);
  const child = spawn(
    process.execPath,
    [binPath, 'watch', '--config', configPath, '--debounce', '100'],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    await waitFor(() => stderr.includes('knolo-box watch: watching'), 'start');
    assert.equal(stdout, '');
    await writeFile(topic, 'WATCH_PHRASE edited from the CLI test.\n');
    await waitFor(() => stdout.includes('\n'), 'rebuild line');
    const event = JSON.parse(stdout.trim().split('\n')[0]);
    assert.equal(event.ok, true);
    assert.deepEqual(event.scopes, ['memory']);
    assert.match(stderr, /knolo-box watch: rebuilt memory/);
    child.kill('SIGTERM');
    // Windows turns SIGTERM into an unconditional termination, so the
    // graceful exit only exists on POSIX platforms.
    assert.equal(await exited, process.platform === 'win32' ? null : 0);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    await rm(home, { recursive: true, force: true });
  }
});

test('watch returns immediately without watching or rebuilding when signal is pre-aborted', async () => {
  const home = await tempHome();
  const { config } = await memoryBox(home);
  const controller = new AbortController();
  controller.abort();
  const events = [];
  const logs = [];
  try {
    await watchBox(config, {
      debounceMs: 100,
      intervalMs: 50,
      signal: controller.signal,
      onRebuild: (event) => events.push(event),
      onLog: (line) => logs.push(line),
    });
    assert.deepEqual(logs, []);
    assert.deepEqual(events, []);
    await assert.rejects(readFile(path.join(config.output, 'pins.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('aborting watch while attach is awaiting stat does not leak persistent watchers', async () => {
  const home = await tempHome();
  const { configPath } = await memoryBox(home);
  const lateRoot = path.join(home, 'memory-late');
  const script = [
    "import { mkdirSync } from 'node:fs';",
    "import { loadBoxConfig, watchBox } from './packages/box/dist/index.js';",
    'const config = await loadBoxConfig(process.argv[1], {}, process.argv[2]);',
    'const lateRoot = process.argv[3];',
    'for (const scope of Object.values(config.scopes)) scope.roots = [];',
    'config.scopes.memory.roots = [lateRoot];',
    'const controller = new AbortController();',
    'let armed = false;',
    'await watchBox(config, {',
    '  debounceMs: 50,',
    '  intervalMs: 0,',
    '  signal: controller.signal,',
    '  onLog(line) {',
    '    if (!armed && line.startsWith("watching ")) {',
    '      armed = true;',
    '      mkdirSync(lateRoot, { recursive: true });',
    '      process.nextTick(() => controller.abort());',
    '    }',
    '  },',
    '});',
  ].join(' ');
  const child = spawn(
    process.execPath,
    ['--input-type=module', '-e', script, configPath, home, lateRoot],
    { cwd: path.resolve(path.dirname(binPath), '../../..'), stdio: 'pipe' }
  );
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    const code = await Promise.race([
      exited,
      delay(4_000).then(() => 'TIMEOUT'),
    ]);
    assert.equal(code, 0, `child did not exit cleanly: ${stderr}`);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
    await rm(home, { recursive: true, force: true });
  }
});

test('watch stops cleanly when a watched parent directory is removed', async () => {
  const home = await tempHome();
  const { grok, config } = await memoryBox(home);
  await buildBox(config);
  const watcher = startWatch(config);
  try {
    await waitFor(() => watcher.logs.length >= 1, 'watch start');
    await delay(150);
    await rm(grok, { recursive: true, force: true });
    await delay(250);
  } finally {
    await watcher.stop();
    await rm(home, { recursive: true, force: true });
  }
});

test(
  'watch follows replaced root when configured basename casing differs on case-insensitive hosts',
  { skip: process.platform !== 'win32' && process.platform !== 'darwin' },
  async () => {
    const home = await tempHome();
    const { grok, memory, topic, config } = await memoryBox(home);
    config.scopes.memory.roots = [path.join(grok, 'Memory-V2')];
    await buildBox(config);
    const watcher = startWatch(config);
    try {
      await waitFor(() => watcher.logs.length >= 1, 'watch start');
      await delay(150);
      await rm(memory, { recursive: true });
      await delay(400);
      await mkdir(path.dirname(topic), { recursive: true });
      await writeFile(topic, 'WATCH_PHRASE case mismatch returned.\n');
      await waitFor(
        async () =>
          (await imageText(config.output, 'memory')).includes(
            'case mismatch returned'
          ),
        'case-mismatched returned root rebuild'
      );
    } finally {
      await watcher.stop();
      await rm(home, { recursive: true, force: true });
    }
  }
);
