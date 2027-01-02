import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('compose.mjs decodes bundle record and excerpt JSON with fatal UTF-8', () => {
  const src = readFileSync(new URL('../bin/compose.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readBundleFile("));
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from([0xff, 0xfe])), TypeError);
});