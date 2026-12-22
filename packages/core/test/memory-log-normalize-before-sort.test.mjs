import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deserializeMemoryLog,
  serializeMemoryLog,
} from '../dist/memory/index.js';

const encoder = new TextEncoder();

function encodeLog(ops) {
  return encoder.encode(JSON.stringify({ version: 1, ops }));
}

test('deserializeMemoryLog and serializeMemoryLog handle tied remember ops with omitted or string labels', () => {
  const ops = [
    {
      op: 'remember',
      ts: 10,
      actor: 'alice',
      memory: { kind: 'fact', text: 'Beta' },
    },
    {
      op: 'remember',
      ts: 10,
      actor: 'alice',
      memory: { kind: 'fact', text: 'Alpha', labels: 'ops' },
    },
  ];

  const deserialized = deserializeMemoryLog(encodeLog(ops));
  assert.deepEqual(
    deserialized.ops.map((op) => op.memory.text),
    ['Alpha', 'Beta']
  );
  assert.deepEqual(
    deserialized.ops.map((op) => op.memory.labels),
    [['ops'], []]
  );

  const reserialized = serializeMemoryLog({ version: 1, ops });
  const roundTrip = deserializeMemoryLog(reserialized);
  assert.deepEqual(roundTrip, deserialized);
  assert.deepEqual(serializeMemoryLog(roundTrip), reserialized);
});

test('normalizeMemoryLog sorts by normalized op fields so round-trip order is idempotent', () => {
  const ops = [
    {
      op: 'remember',
      ts: 5,
      actor: ' sam ',
      memory: { kind: 'fact', text: 'same text', labels: ['z'] },
    },
    {
      op: 'remember',
      ts: 5,
      actor: 'sam',
      memory: { kind: 'fact', text: 'same text', labels: ['a'] },
    },
  ];

  const first = deserializeMemoryLog(encodeLog(ops));
  const second = deserializeMemoryLog(serializeMemoryLog(first));
  const reversed = deserializeMemoryLog(encodeLog([ops[1], ops[0]]));

  assert.equal(first.ops[0].memory.id, first.ops[1].memory.id);
  assert.deepEqual(
    first.ops.map((op) => [op.actor, op.memory.labels]),
    [
      ['sam', ['a']],
      ['sam', ['z']],
    ]
  );
  assert.deepEqual(second, first);
  assert.deepEqual(reversed, first);
});

test('deserializeMemoryLog and serializeMemoryLog reject unknown op kinds, non-objects, inherited ops, and sparse holes', () => {
  assert.throws(
    () =>
      deserializeMemoryLog(
        encodeLog([
          {
            op: 'delete',
            ts: 1,
            actor: 'a',
            from: 'm1',
            to: 'm2',
            relation: 'rel',
          },
        ])
      ),
    /^Error: Invalid MemoryOp payload$/
  );

  assert.throws(
    () => deserializeMemoryLog(encodeLog([null])),
    /^Error: Invalid MemoryOp payload$/
  );

  const inheritedOp = Object.create({
    op: 'forget',
    ts: 1,
    actor: 'a',
    id: 'mem_1',
  });
  assert.throws(
    () => serializeMemoryLog({ version: 1, ops: [inheritedOp] }),
    /^Error: Invalid MemoryOp payload$/
  );

  const sparseOps = new Array(2);
  sparseOps[1] = { op: 'forget', ts: 1, actor: 'a', id: 'mem_1' };
  assert.throws(
    () => serializeMemoryLog({ version: 1, ops: sparseOps }),
    /^Error: Invalid MemoryOp payload$/
  );
});
