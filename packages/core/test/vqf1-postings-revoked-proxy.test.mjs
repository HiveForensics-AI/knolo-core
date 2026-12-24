import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVqfLexicalIndex } from '../dist/compression/vqf1/postings.js';

test('encodeVqfLexicalIndex fails closed on revoked Proxy streams', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => encodeVqfLexicalIndex(proxy), /VQF/);
});
