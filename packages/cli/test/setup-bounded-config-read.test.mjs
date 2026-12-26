import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runKnoloSetup } from '../bin/setup.mjs';

test('runKnoloSetup handles oversized or invalid-UTF-8 box.config.json safely without OOM', async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-setup-bounded-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const cfgDir = path.join(home, '.knolo', 'box');
  await mkdir(cfgDir, { recursive: true });
  // Write >1 MiB invalid config; setup without knolo-box on PATH should not crash
  await writeFile(path.join(cfgDir, 'box.config.json'), Buffer.alloc(1024 * 1024 + 64, 0x20));
  const errs = [];
  const res = await runKnoloSetup([], {
    env: { PATH: '' },
    homeDir: home,
    print: () => {},
    printError: (m) => errs.push(m),
  });
  assert.equal(res.built, false);
});
