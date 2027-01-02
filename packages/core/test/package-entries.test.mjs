import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const manifest = require('../package.json');

test(
  'every entry point loads with require() and is the same module as import',
  // Node 20.19, 22.12 and newer can require() an ES module.
  { skip: !process.features.require_module },
  async () => {
    const entries = Object.keys(manifest.exports).filter(
      (entry) => entry !== './package.json'
    );
    assert.ok(entries.includes('.') && entries.includes('./node'));
    for (const entry of entries) {
      const name = manifest.name + entry.slice(1);
      assert.equal(require(name), await import(name), name);
    }
  }
);
