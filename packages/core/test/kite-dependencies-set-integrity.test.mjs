import assert from 'node:assert/strict';
import test from 'node:test';
import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';
import { KiteError } from '../dist/kite/errors.js';

const BASE = {
  obligationIds: ['ob-1', 'ob-2'],
  sourcePartitions: ['docs/a.md', 'docs/b.md'],
  negativeCollections: ['approvals'],
};

test('dependenciesFromDerivation rejects empty and whitespace-only entries in all dependency lists', () => {
  for (const field of [
    'obligationIds',
    'sourcePartitions',
    'negativeCollections',
  ]) {
    for (const blank of ['', '   ', '\t\n']) {
      assert.throws(
        () => dependenciesFromDerivation({ ...BASE, [field]: ['ok', blank] }),
        (err) =>
          err instanceof KiteError &&
          err.code === 'KITE_GRAPH_INVALID' &&
          err.path === `derivation.${field}.1`
      );
    }
  }
});

test('dependenciesFromDerivation rejects duplicate entries in all dependency lists', () => {
  for (const field of [
    'obligationIds',
    'sourcePartitions',
    'negativeCollections',
  ]) {
    assert.throws(
      () =>
        dependenciesFromDerivation({ ...BASE, [field]: ['dup-id', 'dup-id'] }),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_GRAPH_INVALID' &&
        err.path === `derivation.${field}.1`
    );
  }
});

test('dependenciesFromDerivation preserves empty arrays, unique entries, and valid astral Unicode', () => {
  assert.deepEqual(
    dependenciesFromDerivation({
      obligationIds: [],
      sourcePartitions: [],
      negativeCollections: [],
    }),
    {
      obligationIds: [],
      sourcePartitions: [],
      negativeCollections: [],
    }
  );

  const valid = {
    obligationIds: ['ob-1', 'ob-2'],
    sourcePartitions: ['docs/note-\uD83D\uDE80.md'],
    negativeCollections: ['col-1'],
  };
  assert.deepEqual(dependenciesFromDerivation(valid), valid);
});
