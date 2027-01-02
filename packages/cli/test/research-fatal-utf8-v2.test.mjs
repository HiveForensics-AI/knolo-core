import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('research.mjs decodes JSON bytes with fatal UTF-8', () => {
  const src = readFileSync(new URL('../bin/research.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));"));
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from([0xff, 0xfe])), TypeError);
});