import assert from 'node:assert/strict';
import test from 'node:test';
import { excerptDigest, verifiedHits } from '../bin/registry/ask.mjs';

test('verifiedHits rejects exotic built-ins, prototype-inherited hit fields, and sparse holes', () => {
  const text = 'Verified excerpt text.';
  const sha = excerptDigest(text);
  const validHit = {
    publisher: 'knolo',
    slug: 'docs',
    version: '1.0.0',
    objectId: 'obj-1',
    excerpt: text,
    excerptSha256: sha,
  };

  const exotic = Object.setPrototypeOf(new Date(), Object.prototype);
  Object.assign(exotic, validHit);

  const inherited = Object.create(validHit);

  const sparse = new Array(3);
  sparse[0] = exotic;
  sparse[1] = inherited;
  sparse[2] = validHit;

  const out = verifiedHits(sparse);
  assert.equal(out.length, 1);
  assert.equal(out[0].objectId, 'obj-1');
  assert.throws(() => excerptDigest(null), TypeError);
});
