import assert from 'node:assert/strict';
import test from 'node:test';
import {
  artifactFromClaims,
  claimsFromModel,
  cleanAlias,
  relationCounts,
} from '../src/compile.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('claimsFromModel and cleanAlias guard non-array alias fields, negative indices, and non-string inputs', () => {
  assert.equal(cleanAlias(null, tokenize), null);
  assert.equal(cleanAlias(42, tokenize), null);
  assert.throws(() => cleanAlias('room', null), TypeError);

  assert.equal(claimsFromModel(null, tokenize), null);
  assert.throws(() => claimsFromModel('{}', null), TypeError);

  const parsed = claimsFromModel(
    JSON.stringify({
      claims: [
        { index: -1, entity: 'room', action: 'cancel', relation: 'prohibits' },
        {
          index: 0,
          entity: 'room',
          action: 'cancel',
          relation: 'prohibits',
          entityAliases: 123,
          actionAliases: 'not-an-array',
        },
      ],
    }),
    tokenize
  );
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].entityAliases, ['room']);
  assert.deepEqual(parsed[0].actionAliases, ['cancel']);
});

test('relationCounts avoids Object.prototype collisions and artifactFromClaims uses code-unit sort', () => {
  const counts = relationCounts({
    edges: [{ relation: 'toString' }, { relation: 'constructor' }, { relation: 'toString' }],
  });
  assert.equal(counts.toString, 2);
  assert.equal(counts.constructor, 1);

  const artifact = artifactFromClaims([
    {
      id: 'b',
      docId: 'd2',
      entity: 'room',
      action: 'cancel',
      relation: 'prohibits',
      entityAliases: ['room'],
      actionAliases: ['cancel'],
      surfaceEntity: ['room'],
      surfaceAction: ['cancel'],
    },
    {
      id: 'A',
      docId: 'd1',
      entity: 'room',
      action: 'cancel',
      relation: 'prohibits',
      entityAliases: ['room'],
      actionAliases: ['cancel'],
      surfaceEntity: ['room'],
      surfaceAction: ['cancel'],
    },
  ]);
  assert.deepEqual(
    artifact.claims.map((c) => c.id),
    ['A', 'b']
  );
});
