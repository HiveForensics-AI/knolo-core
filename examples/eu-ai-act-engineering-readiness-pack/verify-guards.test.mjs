import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'verify.mjs'), 'utf8');

test('eu-ai-act verify.mjs guards null/array tool payloads and early child exit', () => {
  assert.match(SRC, /payload !== null && typeof payload === 'object' && !Array\.isArray\(payload\)/);
  assert.match(SRC, /MCP server exited early/);
});
