import assert from 'node:assert/strict';
import test from 'node:test';

import { alignRanking, prepareCorpus } from '../src/evaluate.mjs';

test('prepareCorpus and alignRanking validate required arguments', () => {
  assert.throws(
    () =>
      prepareCorpus(
        null,
        () => [],
        () => ({})
      ),
    TypeError
  );
  assert.throws(
    () => prepareCorpus({ passages: [] }, null, () => ({})),
    TypeError
  );
  assert.throws(() => alignRanking(null, [], []), TypeError);
});
