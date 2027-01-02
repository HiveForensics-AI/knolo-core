import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONCEPTS,
  CUE_PHRASES,
  NEGATION_PREFIXES,
  RELATIONS,
  buildLexiconIndex,
} from './lexicon.mjs';

test('kar-semantics lexicon tables are frozen and buildLexiconIndex is deterministic', () => {
  assert.equal(Object.isFrozen(CONCEPTS), true);
  assert.equal(Object.isFrozen(RELATIONS), true);
  assert.equal(Object.isFrozen(CUE_PHRASES), true);
  assert.equal(Object.isFrozen(NEGATION_PREFIXES), true);
  assert.throws(() => {
    RELATIONS.push('injected');
  }, TypeError);

  const a = buildLexiconIndex();
  const b = buildLexiconIndex();
  assert.deepEqual([...a.tokenToConcept.entries()], [...b.tokenToConcept.entries()]);
  assert.deepEqual(a.phrases, b.phrases);
});
