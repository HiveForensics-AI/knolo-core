import assert from 'node:assert/strict';
import test from 'node:test';
import { artifactFromClaims, claimsFromModel, cleanAlias } from './compile.mjs';

const simpleTokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('claimsFromModel tolerates non-array alias fields and filters negative indices', () => {
  const payload = JSON.stringify({
    claims: [
      { index: -1, entity: 'lantern', action: 'end', relation: 'prohibits' },
      {
        index: 0,
        entity: 'lantern',
        entityAliases: 'not-an-array',
        action: 'extinguish',
        actionAliases: { bad: true },
        relation: 'prohibits',
      },
    ],
  });
  const claims = claimsFromModel(payload, simpleTokenize);
  assert.equal(claims.length, 1);
  assert.equal(claims[0].index, 0);
  assert.deepEqual(claims[0].entityAliases, ['lantern']);
  assert.throws(() => cleanAlias('lantern', null), TypeError);
  assert.throws(() => artifactFromClaims(null), TypeError);
});
