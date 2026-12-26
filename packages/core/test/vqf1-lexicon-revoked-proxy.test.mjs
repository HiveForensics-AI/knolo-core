import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVqfLexicon } from '../dist/compression/vqf1/lexicon.js';

test('encodeVqfLexicon fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => encodeVqfLexicon(proxy), /VQF/);
});
