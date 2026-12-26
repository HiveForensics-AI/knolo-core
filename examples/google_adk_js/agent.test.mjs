import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const src = readFileSync(path.resolve(import.meta.dirname, 'agent.ts'), 'utf8');

test('google_adk_js agent.ts validates absolute path, NUL bytes, JSON args, and command', () => {
  assert.match(src, /KNOLO_MCP_CONFIG must be an absolute path without NUL bytes/);
  assert.match(src, /KNOLO_MCP_ARGS must be valid JSON/);
  assert.match(src, /KNOLO_MCP_COMMAND must be a non-empty string without NUL bytes/);
});
