import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  namedRetrieval,
} from '../dist/kite/index.js';
import { mountKiteImage } from '../dist/kite/discover.js';

test('mountKiteImage rejects V4 packs and non-binary inputs, and namedRetrieval validates arguments', async () => {
  const v4Pack = await buildPack([
    { id: 'doc-1', text: 'Approval policy document.' },
  ]);

  // V4 pack must be rejected eagerly by mountKiteImage and createKiteSession with KITE_IMAGE_INVALID.
  assert.throws(
    () => mountKiteImage(v4Pack),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );
  assert.throws(
    () =>
      createKiteSession({
        image: v4Pack,
        contract: {
          format: 'knolo-kite-contract-1',
          question: 'Approved?',
          obligations: [{ id: 'p', kind: 'authority', term: 'approval' }],
        },
        rules: {
          format: 'knolo-kite-rules-1',
          proposition: 'approved',
          support: ['p'],
          oppose: [],
          require: [],
          conflicts: [],
          completeness: [],
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  // Plain JS array must be rejected as non-binary.
  assert.throws(
    () => mountKiteImage(Array.from(v4Pack)),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  // namedRetrieval rejects blank obligationId/query/normalizedQuery and non-array/sparse/non-string hitIds.
  for (const args of [
    ['   ', 'q', 'q', []],
    ['p', '   ', 'q', []],
    ['p', 'q', '', []],
    ['p', 'q', 'q', null],
    ['p', 'q', 'q', ['h1', , 'h2']],
    ['p', 'q', 'q', [123]],
    ['p', 'q', 'q', ['']],
  ]) {
    assert.throws(
      () => namedRetrieval(...args),
      (err) =>
        err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
    );
  }

  // Valid namedRetrieval still succeeds.
  assert.deepEqual(namedRetrieval('p', 'approval', 'approval', ['h1']), {
    obligationId: 'p',
    query: 'approval',
    normalizedQuery: 'approval',
    hitIds: ['h1'],
  });
});
