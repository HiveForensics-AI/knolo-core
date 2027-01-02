import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('openai-agents graphs.ts decodes pinned KAR graph JSON with fatal UTF-8', () => {
  const src = readFileSync(
    new URL('../src/graphs.ts', import.meta.url),
    'utf8'
  );
  assert.ok(
    src.includes("new TextDecoder('utf-8', { fatal: true }).decode(bytes)")
  );
});
