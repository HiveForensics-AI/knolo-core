import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'smoke.ts'), 'utf8');

test('openai_agents_js smoke.ts catches JSON.parse errors in toolBody', () => {
  assert.match(SRC, /try \{\s*parsed = JSON\.parse\(text\);\s*\} catch/);
});
