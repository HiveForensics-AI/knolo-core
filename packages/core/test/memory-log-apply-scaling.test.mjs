import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  mergeMemoryLogs,
  normalizeMemoryInput,
  serializeMemoryLog,
  deserializeMemoryLog,
} from '../dist/memory/index.js';

test('applyMemoryLog handles thousands of labels and links with exact code-unit order and deduplication', () => {
  const base = normalizeMemoryInput({
    kind: 'fact',
    text: 'Primary architecture specification for deterministic memory replay.',
    labels: ['core.arch', 'zeta'],
    ts: 1000,
    actor: 'agent-1',
  });
  const ops = [{ op: 'remember', ts: 1000, actor: 'agent-1', memory: base }];
  const count = 2000;
  for (let i = 0; i < count; i += 1) {
    ops.push({
      op: 'link',
      ts: 2000 + i,
      actor: 'agent-1',
      from: base.id,
      to: `mem-target-${i}`,
      relation: 'supports',
      confidence: 0.9,
    });
    ops.push({
      op: 'label',
      ts: 2000 + i,
      actor: 'agent-1',
      id: base.id,
      labels: [`Topic/T${i}`, 'core.arch'],
    });
  }
  // Add a duplicate link op to verify deduplication stays exact
  ops.push({ ...ops[1] });

  const applied = applyMemoryLog({ version: 1, ops });
  assert.equal(applied.length, 1);
  assert.equal(applied[0].links.length, count);
  assert.equal(applied[0].labels.length, count + 2);
  assert.equal(applied[0].labels[0], 'core.arch');
  assert.equal(applied[0].labels.at(-1), 'zeta');
  for (let i = 1; i < applied[0].labels.length; i += 1) {
    assert.ok(applied[0].labels[i - 1] < applied[0].labels[i]);
  }
  for (let i = 1; i < applied[0].links.length; i += 1) {
    assert.ok(applied[0].links[i - 1].id < applied[0].links[i].id);
  }
});

test('applyMemoryLog preserves repeated remember, pre-remember labels/links, and forget tombstones', () => {
  const first = normalizeMemoryInput({
    kind: 'fact',
    text: 'Version one',
    labels: ['only.v1'],
    ts: 100,
    actor: 'alice',
  });
  const updated = {
    ...first,
    labels: ['only.v2'],
  };
  const forgotten = normalizeMemoryInput({
    kind: 'fact',
    text: 'To be forgotten',
    labels: ['temp'],
    ts: 100,
    actor: 'alice',
  });
  const ops = [
    // Label and link arriving before remember
    {
      op: 'label',
      ts: 50,
      actor: 'alice',
      id: first.id,
      labels: ['early.tag'],
    },
    {
      op: 'link',
      ts: 50,
      actor: 'alice',
      from: first.id,
      to: 'peer-0',
      relation: 'supports',
    },
    { op: 'remember', ts: 100, actor: 'alice', memory: first },
    { op: 'label', ts: 150, actor: 'alice', id: first.id, labels: ['mid.tag'] },
    {
      op: 'link',
      ts: 150,
      actor: 'alice',
      from: first.id,
      to: 'peer-1',
      relation: 'refines',
    },
    // Repeated remember replaces base memory labels but retains standalone label/link ops
    { op: 'remember', ts: 200, actor: 'alice', memory: updated },
    // Forgotten memory drops earlier labels/links and ignores later ops
    { op: 'remember', ts: 100, actor: 'alice', memory: forgotten },
    {
      op: 'label',
      ts: 120,
      actor: 'alice',
      id: forgotten.id,
      labels: ['before.forget'],
    },
    { op: 'forget', ts: 150, actor: 'alice', id: forgotten.id },
    {
      op: 'label',
      ts: 160,
      actor: 'alice',
      id: forgotten.id,
      labels: ['after.forget'],
    },
    {
      op: 'link',
      ts: 170,
      actor: 'alice',
      from: forgotten.id,
      to: 'peer-x',
      relation: 'supports',
    },
    { op: 'remember', ts: 180, actor: 'alice', memory: forgotten },
  ];

  const applied = applyMemoryLog({ version: 1, ops });
  assert.equal(applied.length, 1);
  assert.equal(applied[0].id, first.id);
  assert.deepEqual(applied[0].labels, ['early.tag', 'mid.tag', 'only.v2']);
  assert.equal(applied[0].links.length, 2);
});

test('mergeMemoryLogs and serialize/deserialize keep deterministic order for large same-timestamp batches', () => {
  const opsA = [];
  const opsB = [];
  for (let i = 0; i < 120; i += 1) {
    const m = normalizeMemoryInput({
      kind: 'fact',
      text: `Batch note ${i} ${'x'.repeat(64)}`,
      labels: [`b.${i % 13}`, `a.${i % 7}`, `c.${i}`],
      ts: 5000,
      actor: 'batch-importer',
    });
    const op = { op: 'remember', ts: 5000, actor: 'batch-importer', memory: m };
    if (i % 2 === 0) opsA.push(op);
    else opsB.push(op);
  }
  const mergedAB = mergeMemoryLogs(
    { version: 1, ops: opsA },
    { version: 1, ops: opsB }
  );
  const mergedBA = mergeMemoryLogs(
    { version: 1, ops: opsB },
    { version: 1, ops: opsA }
  );
  assert.deepEqual(mergedAB, mergedBA);
  const roundTripped = deserializeMemoryLog(serializeMemoryLog(mergedAB));
  assert.deepEqual(applyMemoryLog(roundTripped), applyMemoryLog(mergedAB));
});

test('applyMemoryLog still rejects malformed label ops even when accumulated lazily', () => {
  const base = normalizeMemoryInput({
    kind: 'fact',
    text: 'Check validation',
    labels: ['ok'],
    ts: 1,
    actor: 'alice',
  });
  assert.throws(
    () =>
      applyMemoryLog({
        version: 1,
        ops: [
          { op: 'remember', ts: 1, actor: 'alice', memory: base },
          { op: 'label', ts: 2, actor: 'alice', id: base.id, labels: [123] },
        ],
      }),
    /Memory labels must be strings/
  );
});
