import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  deserializeMemoryLog,
  serializeMemoryLog,
} from '../dist/index.js';

const encoder = new TextEncoder();

function encodeLog(ops) {
  return encoder.encode(JSON.stringify({ version: 1, ops }));
}

function assertRejectsBoth(ops, pattern) {
  assert.throws(() => deserializeMemoryLog(encodeLog(ops)), pattern);
  assert.throws(() => serializeMemoryLog({ version: 1, ops }), pattern);
}

test('forget and label ops reject missing or non-string id and blank or missing actor', () => {
  for (const badId of [undefined, null, 123, {}, []]) {
    assertRejectsBoth(
      [{ op: 'forget', ts: 1, actor: 'alice', id: badId }],
      /Memory id must be a string/
    );
    assertRejectsBoth(
      [{ op: 'label', ts: 1, actor: 'alice', id: badId, labels: ['ops'] }],
      /Memory id must be a string/
    );
  }

  for (const badActor of [undefined, null, '', '   ']) {
    assertRejectsBoth(
      [{ op: 'forget', ts: 1, actor: badActor, id: 'mem_1' }],
      /Memory actor must be a non-empty string/
    );
    assertRejectsBoth(
      [{ op: 'label', ts: 1, actor: badActor, id: 'mem_1', labels: ['ops'] }],
      /Memory actor must be a non-empty string/
    );
  }
});

test('link ops reject non-string endpoints, blank actor, blank relation, and non-numeric or non-finite confidence', () => {
  for (const badEndpoint of [undefined, null, 42, {}, []]) {
    assertRejectsBoth(
      [
        {
          op: 'link',
          ts: 1,
          actor: 'alice',
          from: badEndpoint,
          to: 'mem_2',
          relation: 'supports',
        },
      ],
      /Memory link endpoints must be strings/
    );
    assertRejectsBoth(
      [
        {
          op: 'link',
          ts: 1,
          actor: 'alice',
          from: 'mem_1',
          to: badEndpoint,
          relation: 'supports',
        },
      ],
      /Memory link endpoints must be strings/
    );
  }

  for (const badActor of [undefined, null, '', '   ']) {
    assertRejectsBoth(
      [
        {
          op: 'link',
          ts: 1,
          actor: badActor,
          from: 'mem_1',
          to: 'mem_2',
          relation: 'supports',
        },
      ],
      /Memory actor must be a non-empty string/
    );
  }

  for (const badRelation of [undefined, null, '', '   ', '!!!']) {
    assertRejectsBoth(
      [
        {
          op: 'link',
          ts: 1,
          actor: 'alice',
          from: 'mem_1',
          to: 'mem_2',
          relation: badRelation,
        },
      ],
      /Memory link relation must be a non-empty string/
    );
  }

  for (const badConfidence of ['0.5', null, true, {}, []]) {
    assertRejectsBoth(
      [
        {
          op: 'link',
          ts: 1,
          actor: 'alice',
          from: 'mem_1',
          to: 'mem_2',
          relation: 'supports',
          confidence: badConfidence,
        },
      ],
      /Memory link confidence must be a finite number/
    );
  }

  for (const nonFinite of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    assert.throws(
      () =>
        serializeMemoryLog({
          version: 1,
          ops: [
            {
              op: 'link',
              ts: 1,
              actor: 'alice',
              from: 'mem_1',
              to: 'mem_2',
              relation: 'supports',
              confidence: nonFinite,
            },
          ],
        }),
      /Memory link confidence must be a finite number/
    );
  }
});

test('valid link edge cases preserve empty-string to and finite confidence clamping including -0', () => {
  const negZeroLog = deserializeMemoryLog(
    encoder.encode(
      '{"version":1,"ops":[{"op":"link","ts":1,"actor":"alice","from":"mem_1","to":"","relation":"Supports","confidence":-0}]}'
    )
  );
  assert.equal(negZeroLog.ops[0].to, '');
  assert.equal(negZeroLog.ops[0].relation, 'supports');
  assert.equal(Object.is(negZeroLog.ops[0].confidence, 0), true);

  const clampedHigh = deserializeMemoryLog(
    encodeLog([
      {
        op: 'link',
        ts: 2,
        actor: 'alice',
        from: 'mem_1',
        to: 'mem_2',
        relation: 'supports',
        confidence: 2,
      },
      {
        op: 'link',
        ts: 3,
        actor: 'alice',
        from: 'mem_1',
        to: 'mem_3',
        relation: 'supports',
        confidence: -2,
      },
      {
        op: 'link',
        ts: 4,
        actor: 'alice',
        from: 'mem_1',
        to: 'mem_4',
        relation: 'supports',
      },
    ])
  );
  assert.equal(clampedHigh.ops[0].confidence, 1);
  assert.equal(clampedHigh.ops[1].confidence, 0);
  assert.equal(clampedHigh.ops[2].confidence, undefined);

  // Valid deserialized link ops must replay cleanly through applyMemoryLog.
  assert.doesNotThrow(() => applyMemoryLog(negZeroLog));
  assert.doesNotThrow(() => applyMemoryLog(clampedHigh));
});
