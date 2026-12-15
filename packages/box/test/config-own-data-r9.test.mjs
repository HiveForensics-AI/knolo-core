import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { loadBoxConfig } from '../dist/config.js';

// Round 9: loadBoxConfig reads only the file's own data properties, so an
// optional key on a polluted Object.prototype never becomes a setting.
test('r9: loadBoxConfig never takes grokHome, output, scopes or autoRebuild from a polluted Object.prototype', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-own-data-r9-'));
  const file = path.join(home, 'box.json');
  const polluted = {
    grokHome: '/polluted-grok-home',
    output: '/polluted-output',
    scopes: { files: { roots: ['/polluted-root'] } },
    autoRebuild: true,
  };
  try {
    await writeFile(file, '{}');
    const base = await loadBoxConfig(file, {}, home);
    for (const [key, value] of Object.entries(polluted))
      Object.defineProperty(Object.prototype, key, {
        configurable: true,
        writable: true,
        value,
      });
    let config;
    try {
      config = await loadBoxConfig(file, {}, home);
    } finally {
      for (const key of Object.keys(polluted)) delete Object.prototype[key];
    }
    assert.equal(config.grokHome, base.grokHome);
    assert.equal(config.output, base.output);
    assert.deepEqual(config.scopes.files.roots, base.scopes.files.roots);
    assert.equal(config.autoRebuild, base.autoRebuild);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
