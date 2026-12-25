import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  createMemoryLog,
  deserializeMemoryLog,
  normalizeMemoryInput,
  serializeMemoryLog,
} from '../dist/memory/index.js';

test('applyMemoryLog does not resurrect a forgotten memory when a later remember op has an empty or stale id', () => {
  const original = normalizeMemoryInput(
    {
      kind: 'fact',
      text: 'API key rotation is every 30 days.',
      ts: 1000,
      actor: 'agent-a',
    },
    { actor: 'agent-a', ts: 1000 }
  );

  const log = {
    version: 1,
    ops: [
      { op: 'remember', ts: 1000, actor: 'agent-a', memory: original },
      { op: 'forget', ts: 1100, actor: 'agent-a', id: original.id },
      {
        op: 'remember',
        ts: 1200,
        actor: 'agent-b',
        memory: {
          ...original,
          // Empty id forces normalizeMemoryInput() to recompute original.id
          id: '',
        },
      },
    ],
  };

  const active = applyMemoryLog(log);
  assert.equal(active.length, 0);
});

test('applyMemoryLog normalizes link relation and confidence identically to serialized round-trip', () => {
  const engramA = normalizeMemoryInput(
    {
      kind: 'fact',
      text: 'Service A calls Service B.',
      ts: 1000,
      actor: 'agent-a',
    },
    { actor: 'agent-a', ts: 1000 }
  );
  const engramB = normalizeMemoryInput(
    {
      kind: 'fact',
      text: 'Service B owns billing.',
      ts: 1001,
      actor: 'agent-a',
    },
    { actor: 'agent-a', ts: 1001 }
  );

  const log = {
    version: 1,
    ops: [
      { op: 'remember', ts: 1000, actor: 'agent-a', memory: engramA },
      { op: 'remember', ts: 1001, actor: 'agent-a', memory: engramB },
      {
        op: 'link',
        ts: 1002,
        actor: 'agent-a',
        from: engramA.id,
        to: engramB.id,
        relation: '  Supports  ',
        confidence: 1.5,
      },
      {
        op: 'link',
        ts: 1003,
        actor: 'agent-a',
        from: engramA.id,
        to: engramB.id,
        relation: 'Related_To',
        confidence: -0,
      },
    ],
  };

  const direct = applyMemoryLog(log);
  const roundTripped = applyMemoryLog(
    deserializeMemoryLog(serializeMemoryLog(log))
  );

  assert.deepEqual(direct, roundTripped);
  const links = direct.find((m) => m.id === engramA.id)?.links ?? [];
  assert.equal(links.length, 2);
  const byRel = new Map(links.map((l) => [l.relation, l]));
  assert.equal(byRel.get('supports')?.confidence, 1);
  assert.equal(Object.is(byRel.get('related to')?.confidence, 0), true);
});
