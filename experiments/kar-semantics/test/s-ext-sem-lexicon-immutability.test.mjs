import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONCEPTS,
  CUE_PHRASES,
  NEGATION_PREFIXES,
  RELATIONS,
  SEED_STOP,
  buildLexiconIndex,
} from '../src/lexicon.mjs';

test('lexicon exports and buildLexiconIndex phrases are deeply frozen and deterministically ordered', () => {
  assert.equal(Object.isFrozen(CONCEPTS), true);
  assert.equal(Object.isFrozen(CONCEPTS.terminate), true);
  assert.equal(Object.isFrozen(CONCEPTS.terminate.aliases), true);
  assert.equal(Object.isFrozen(CONCEPTS.terminate.phrases), true);
  assert.equal(Object.isFrozen(CUE_PHRASES), true);
  assert.equal(Object.isFrozen(CUE_PHRASES[0]), true);
  assert.equal(Object.isFrozen(CUE_PHRASES[0].tokens), true);
  assert.equal(Object.isFrozen(NEGATION_PREFIXES), true);
  assert.equal(Object.isFrozen(NEGATION_PREFIXES[0]), true);
  assert.equal(Object.isFrozen(RELATIONS), true);
  assert.equal(Object.isFrozen(SEED_STOP), true);
  assert.equal(SEED_STOP instanceof Set, true);
  assert.equal(SEED_STOP.has('that'), true);

  assert.throws(() => {
    CONCEPTS.terminate.aliases.push('tampered');
  }, TypeError);
  assert.throws(() => {
    RELATIONS.push('tampered');
  }, TypeError);
  assert.throws(() => {
    SEED_STOP.add('tampered');
  }, TypeError);
  assert.throws(() => {
    SEED_STOP.delete('that');
  }, TypeError);
  assert.throws(() => {
    SEED_STOP.clear();
  }, TypeError);
  assert.equal(SEED_STOP.has('that'), true);
  assert.equal(SEED_STOP.has('tampered'), false);

  const index = buildLexiconIndex();
  assert.equal(Object.isFrozen(index), true);
  assert.equal(Object.isFrozen(index.phrases), true);
  assert.equal(Object.isFrozen(index.phrases[0]), true);
  assert.equal(Object.isFrozen(index.phrases[0].tokens), true);
  assert.equal(index.tokenToConcept.get('cancel'), 'terminate');
  for (let i = 1; i < index.phrases.length; i += 1) {
    const prev = index.phrases[i - 1];
    const curr = index.phrases[i];
    assert.ok(
      prev.tokens.length > curr.tokens.length ||
        (prev.tokens.length === curr.tokens.length &&
          prev.phrase <= curr.phrase)
    );
  }
});
