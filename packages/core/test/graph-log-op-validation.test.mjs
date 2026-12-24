import assert from 'node:assert/strict';
import test from 'node:test';
import { deserializeClaimGraphLog } from '../dist/index.js';

test('deserializeClaimGraphLog rejects malformed op entries', () => {
  const badPayloads = [
    { version: 1, ops: [null] },
    { version: 1, ops: [{ op: 'unknown', ts: 1, actor: 'a' }] },
    { version: 1, ops: [{ op: 'upsert_node', label: 'x', ts: '1', actor: 'a' }] },
    { version: 1, ops: [{ op: 'upsert_node', label: 'x', props: { k: 42 }, ts: 1, actor: 'a' }] },
    { version: 1, ops: [{ op: 'add_edge', from: 'a', p: 'r', to: 'b', ts: 1, actor: 123 }] },
    { version: 1, ops: [{ op: 'add_edge', from: 'a', p: 'r', to: 'b', evidence: 'bad', ts: 1, actor: 'a' }] },
    { version: 1, ops: [{ op: 'tombstone_edge', ts: 1, actor: 'a' }] },
  ];
  for (const payload of badPayloads) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    assert.throws(
      () => deserializeClaimGraphLog(bytes),
      /Invalid ClaimGraphLog payload/
    );
  }
});

test('deserializeClaimGraphLog accepts valid ClaimOp entries', () => {
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      version: 1,
      ops: [
        { op: 'upsert_node', label: 'Alpha', props: { role: 'src' }, ts: 2, actor: 'a' },
        { op: 'add_edge', from: 'n1', p: 'links', to: 'n2', evidence: [1, 2], ts: 3, actor: 'a' },
        { op: 'tombstone_edge', edgeId: 'e1', ts: 4, actor: 'a' },
      ],
    })
  );
  const log = deserializeClaimGraphLog(bytes);
  assert.equal(log.ops.length, 3);
});
