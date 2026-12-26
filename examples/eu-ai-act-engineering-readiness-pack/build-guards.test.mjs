import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'build.mjs');

test('eu-ai-act build.mjs checks spawnSync errors and validates report image scope', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /if \(result\.error\)/);
  assert.match(src, /\^\[a-zA-Z0-9\._-\]\+\$/);
});
