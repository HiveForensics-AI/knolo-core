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

test('mergeClaimGraphLogs keeps one copy of the operations both logs hold', () => {
  const shared = {
    version: 1,
    ops: [
      {
        op: 'upsert_node',
        id: 'n1',
        label: 'Release',
        props: { owner: 'ops', stage: 'beta' },
        ts: 1,
        actor: 'a',
      },
      { op: 'add_edge', from: 'n1', p: 'needs', to: 'n2', evidence: [3], ts: 2, actor: 'a' },
      { op: 'tombstone_edge', edgeId: 'e1', ts: 3, actor: 'a' },
    ],
  };
  // The same node, written with its fields in another order, and one new edge.
  const other = {
    version: 1,
    ops: [
      {
        actor: 'a',
        ts: 1,
        props: { stage: 'beta', owner: 'ops' },
        label: 'Release',
        id: 'n1',
        op: 'upsert_node',
      },
      ...shared.ops.slice(1),
      { op: 'add_edge', from: 'n1', p: 'needs', to: 'n2', evidence: [4], ts: 2, actor: 'a' },
    ],
  };
  const merged = mergeClaimGraphLogs(shared, other);
  assert.equal(merged.ops.length, 4);
  assert.equal(mergeClaimGraphLogs(merged, other).ops.length, 4);
  assert.equal(mergeClaimGraphLogs(shared, merged).ops.length, 4);

  // Values that JSON cannot tell apart, or cannot write, do not make copies.
  const node = (value, ts) => ({ op: 'upsert_node', id: 'n1', label: 'x', props: { value }, ts, actor: 'a' });
  const looped = {};
  looped.self = looped;
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const odd = [
    ...[0, -0, null, NaN].map((value) => node(value, 4)),
    ...[1n, looped, proxy].map((value, index) => node(value, 5 + index)),
  ];
  const kept = mergeClaimGraphLogs({ version: 1, ops: odd }, { version: 1, ops: [] });
  assert.equal(kept.ops.length, odd.length);

  const empty = { version: 1, nodes: [], edges: [] };
  assert.deepEqual(
    applyClaimGraphLog(empty, merged),
    applyClaimGraphLog(empty, {
      version: 1,
      ops: [...shared.ops, ...other.ops],
    })
  );
});
