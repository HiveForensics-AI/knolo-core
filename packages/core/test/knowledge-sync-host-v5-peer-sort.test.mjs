import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('knowledge_sync_host_v5 selectPeer sorts peerIds by deterministic code units instead of localeCompare', () => {
  const src = readFileSync(
    new URL('../src/knowledge_sync_host_v5.ts', import.meta.url),
    'utf8',
  );
  assert.equal(
    src.includes('localeCompare'),
    false,
    'knowledge_sync_host_v5.ts should not use locale-dependent localeCompare',
  );
});
