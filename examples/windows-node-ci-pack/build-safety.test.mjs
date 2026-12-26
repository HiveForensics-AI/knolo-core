import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'build.mjs');

test('windows-node-ci-pack build.mjs uses isolated mkdtempSync home and never deletes caller .knolo', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /mkdtempSync\(/);
  assert.equal(src.includes('KNOLO_PACK_PUBLISHER'), false);
  assert.equal(src.includes("rmSync(path.join(publisher, '.knolo')"), false);
});
