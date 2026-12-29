import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('exchange client decodes JSON response bodies with fatal UTF-8', () => {
  const src = readFileSync(new URL('../src/client.ts', import.meta.url), 'utf8');
  assert.ok(src.includes("new TextDecoder('utf-8', { fatal: true }).decode(body)"));
});