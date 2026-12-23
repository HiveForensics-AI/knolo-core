import assert from 'node:assert/strict';
import test from 'node:test';
import { activate } from '../src/activate.mjs';

const simpleTokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('activate validates inputs, rejects invalid modes/inherited flags, and sorts deterministically by code unit', () => {
  assert.throws(() => activate(null, {}, simpleTokenize), TypeError);
  assert.throws(() => activate('q', {}, null), TypeError);
  assert.throws(() => activate('q', {}, simpleTokenize, null), TypeError);
  assert.throws(() => activate('q', {}, simpleTokenize, { mode: 'bogus' }), /Invalid activate mode/);
  assert.throws(() => activate('q', {}, simpleTokenize, { paraphrases: 'yes' }), TypeError);

  const inheritedFlags = Object.create({ mode: 'action-only' });
  assert.throws(() => activate('q', {}, simpleTokenize, inheritedFlags), TypeError);

  const artifact = {
    claims: [
      null,
      {
        id: 'c2',
        relation: 'prohibits',
        entityAliases: ['room', 123],
        actionAliases: ['cancel'],
        evidenceIds: ['b-doc'],
      },
      {
        id: 'c1',
        relation: 'prohibits',
        entityAliases: ['room'],
        actionAliases: ['cancel'],
        evidenceIds: ['A-doc'],
      },
    ],
  };
  const out = activate('cancel room', artifact, simpleTokenize);
  // Code-unit order places uppercase 'A' (65) before lowercase 'b' (98) deterministically across locales.
  assert.deepEqual(out.frontiers.opposition, ['A-doc', 'b-doc']);
});
