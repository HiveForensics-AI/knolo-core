import assert from 'node:assert/strict';
import test from 'node:test';
import { activate } from '../src/activate.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-semantics activate validates arguments, rejects non-boolean/inherited flags, and sorts by code unit', () => {
  assert.throws(() => activate(null, {}, tokenize), TypeError);
  assert.throws(() => activate('q', {}, null), TypeError);
  assert.throws(() => activate('q', {}, tokenize, null), TypeError);
  assert.throws(() => activate('q', {}, tokenize, { aliases: 'yes' }), TypeError);
  assert.throws(() => activate('q', {}, tokenize, Object.create({ typed: false })), TypeError);

  const artifact = {
    claims: [
      null,
      { id: 'b-claim', aliases: ['cancel', 42], evidenceIds: ['b-doc'] },
      { id: 'A-claim', aliases: ['cancel'], evidenceIds: ['A-doc'] },
    ],
    edges: [
      null,
      { from: 'b-claim', to: 'concept:terminate', relation: 'prohibits' },
      { from: 'A-claim', to: 'concept:terminate', relation: 'prohibits' },
    ],
  };

  const out = activate('cancel', artifact, tokenize);
  assert.deepEqual(out.seeds, ['A-claim', 'b-claim']);
  assert.deepEqual(out.frontiers.opposition, ['A-doc', 'b-doc']);
});
