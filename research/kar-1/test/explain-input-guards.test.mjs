import assert from 'node:assert/strict';
import test from 'node:test';

import { explainKarResult } from '../integration/explain.mjs';

test('explainKarResult validates envelope and context objects', () => {
  assert.throws(
    () => explainKarResult(null, {}),
    /envelope must be an object/i
  );
  assert.throws(() => explainKarResult([], {}), /envelope must be an object/i);
  assert.throws(() => explainKarResult({}, null), /context must be an object/i);
  assert.throws(() => explainKarResult({}, []), /context must be an object/i);
});
