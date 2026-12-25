import test from 'node:test';
import assert from 'node:assert/strict';
import { EXCERPT_FORMAT } from '../dist/composition/constants.js';
import { parseExcerpt } from '../dist/composition/excerpt.js';

test('parseExcerpt fails closed on revoked Proxy objects', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  const digest = `sha256-${'0'.repeat(64)}`;
  assert.throws(
    () =>
      parseExcerpt({
        format: EXCERPT_FORMAT,
        version: 1,
        excerptRoot: digest,
        parent: {
          stateRoot: digest,
          objectRoot: digest,
          commitDigest: digest,
        },
        inclusion: 'included',
        objects: proxy,
      }),
    (err) =>
      err?.code === 'EXCERPT_INVALID' &&
      err?.path === 'objects' &&
      /1–64 objects/.test(err?.message ?? ''),
  );
});
