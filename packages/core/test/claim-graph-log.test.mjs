import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyClaimGraphLog,
  deserializeClaimGraphLog,
  mergeClaimGraphLogs,
  serializeClaimGraphLog,
} from '../dist/index.js';

test('deserializeClaimGraphLog rejects invalid UTF-8 bytes and mergeClaimGraphLogs uses locale-independent code-unit order', () => {
  const logA = {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: 'e1', ts: 1, actor: 'a' }],
  };
  const logB = {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: 'e1', ts: 1, actor: 'B' }],
  };
  const merged = mergeClaimGraphLogs(logA, logB);
  assert.deepEqual(
    merged.ops.map((op) => op.actor),
    ['B', 'a']
  );

  // Valid serialization round-trips cleanly.
  const encoded = serializeClaimGraphLog(merged);
  assert.deepEqual(deserializeClaimGraphLog(encoded), merged);

  // Invalid UTF-8 byte inside a JSON string fails closed.
  const idx = Buffer.from(encoded).indexOf(Buffer.from('"B"'));
  assert.ok(idx >= 0);
  const corrupt = encoded.slice();
  corrupt[idx + 1] = 0xff;
  assert.throws(() => deserializeClaimGraphLog(corrupt), /invalid claimgraphlog payload/i);

  // Non-Uint8Array input fails closed.
  assert.throws(
    () => deserializeClaimGraphLog('{"version":1,"ops":[]}'),
    /invalid claimgraphlog payload/i
  );

  // Conflict resolution via compareStamp uses code-unit order ('a' > 'B' at same ts).
  const applied = applyClaimGraphLog(
    { version: 1, nodes: [], edges: [] },
    {
      version: 1,
      ops: [
        { op: 'upsert_node', id: 'n1', label: 'from-B', ts: 5, actor: 'B' },
        { op: 'upsert_node', id: 'n1', label: 'from-a', ts: 5, actor: 'a' },
      ],
    }
  );
  assert.equal(applied.nodes[0].label, 'from-a');
});
