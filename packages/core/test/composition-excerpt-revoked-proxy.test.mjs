import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExcerpt } from '../dist/composition/excerpt.js';

test('parseExcerpt fails closed on revoked Proxy objects', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => parseExcerpt({ objects: proxy }), /EXCERPT|excerpt/i);
});
