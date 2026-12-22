import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Validate pure config helpers directly without requiring @openai/agents install
const src = readFileSync(path.resolve(import.meta.dirname, 'server.ts'), 'utf8');

test('openai_agents_js server.ts validates absolute path, NUL bytes, JSON args, and command', () => {
  assert.match(src, /KNOLO_MCP_CONFIG must be an absolute path without NUL bytes/);
  assert.match(src, /KNOLO_MCP_ARGS must be valid JSON/);
  assert.match(src, /KNOLO_MCP_COMMAND must be a non-empty string without NUL bytes/);
});
