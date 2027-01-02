import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_REBUILD_TIMEOUT_MS,
  runConfiguredRebuild,
} from '../dist/auto-rebuild.js';

test('runConfiguredRebuild rejects malformed, non-plain, exotic, inherited, and bad timeoutMs specs', async () => {
  const reparent = (target, proto, source) => {
    Object.setPrototypeOf(target, proto);
    return Object.assign(target, source);
  };
  const base = { command: process.execPath, args: ['-e', 'process.exit(0)'] };

  for (const bad of [
    null,
    undefined,
    'node',
    123,
    [],
    reparent(new WeakRef({}), null, base),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, base),
    reparent(new Error('x'), null, base),
    reparent(new Date(), null, base),
    { ...base, [Symbol.toStringTag]: 'Object' },
    Object.create(base),
  ]) {
    await assert.rejects(() => runConfiguredRebuild(bad), TypeError);
  }

  // Command validation
  for (const command of ['', '   ', 'node\0evil', 42]) {
    await assert.rejects(
      () => runConfiguredRebuild({ command, args: [] }),
      TypeError
    );
  }

  // Args validation (sparse, non-array, Symbol.iterator string, NUL, non-string)
  const sparse = new Array(1);
  for (const args of [null, 'abc', sparse, ['ok', 'bad\0arg'], [123]]) {
    await assert.rejects(
      () => runConfiguredRebuild({ command: process.execPath, args }),
      TypeError
    );
  }

  // Timeout validation (-0, 0, negative, float, NaN, Infinity, > MAX_REBUILD_TIMEOUT_MS)
  for (const timeoutMs of [
    -0,
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    MAX_REBUILD_TIMEOUT_MS + 1,
    '1000',
  ]) {
    await assert.rejects(
      () => runConfiguredRebuild({ ...base, timeoutMs }),
      RangeError
    );
  }
});

test('runConfiguredRebuild snapshots spec fields once and ignores Symbol.iterator spoofing', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-rebuild-snap-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = path.join(root, 'ok.mjs');
  await writeFile(script, 'process.exit(0);\n');

  let cmdReads = 0;
  let argsReads = 0;
  let timeoutReads = 0;
  let iteratorCalled = false;

  const args = [script];
  Object.defineProperty(args, Symbol.iterator, {
    value() {
      iteratorCalled = true;
      return ['should-not-be-used'][Symbol.iterator]();
    },
  });

  const spec = {
    get command() {
      cmdReads += 1;
      return cmdReads === 1 ? process.execPath : '';
    },
    get args() {
      argsReads += 1;
      return argsReads === 1 ? args : ['bad'];
    },
    get timeoutMs() {
      timeoutReads += 1;
      return timeoutReads === 1 ? 5000 : -1;
    },
  };

  await runConfiguredRebuild(spec);
  assert.equal(cmdReads, 1);
  assert.equal(argsReads, 1);
  assert.equal(timeoutReads, 1);
  assert.equal(iteratorCalled, false);
});
