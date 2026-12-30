import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultDistDir, selfTestGeneralization } from '../src/selftest.mjs';

function makeTokenize(text) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));
}

test('selfTestGeneralization runs cleanly with a valid tokenizer and rejects invalid tokenizers', () => {
  assert.doesNotThrow(() => selfTestGeneralization(makeTokenize));
  assert.throws(() => selfTestGeneralization(null), TypeError);
  assert.throws(() => selfTestGeneralization('not-a-fn'), TypeError);
  assert.throws(() => selfTestGeneralization(() => 'not-an-array'), TypeError);
  assert.throws(() => selfTestGeneralization(() => [{ term: 123 }]), TypeError);

  const inheritedToken = Object.create({ term: 'lantern' });
  assert.throws(
    () => selfTestGeneralization(() => [inheritedToken]),
    TypeError
  );

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { term: 'lantern' }
  );
  assert.throws(() => selfTestGeneralization(() => [strippedErr]), TypeError);

  const sparse = new Array(2);
  sparse[0] = { term: 'lantern' };
  assert.throws(() => selfTestGeneralization(() => sparse), TypeError);

  const hugeSparse = [];
  hugeSparse[10_000_000] = { term: 'lantern' };
  const t0 = Date.now();
  assert.throws(() => selfTestGeneralization(() => hugeSparse), TypeError);
  assert.ok(
    Date.now() - t0 < 500,
    'huge sparse tokenizer output must fail in O(1)'
  );

  const mutating = [{ term: 'lantern' }];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push({ term: 'watch' });
      return { term: 'lantern' };
    },
  });
  assert.throws(() => selfTestGeneralization(() => mutating), TypeError);

  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  assert.throws(() => selfTestGeneralization(() => revoked.proxy), TypeError);
});

test('defaultDistDir uses os.tmpdir(), honors own KNOLO_DIST, and rejects invalid env', () => {
  const fallback = path.resolve(path.join(tmpdir(), 'knolo-kar-dist'));
  assert.equal(defaultDistDir({}), fallback);
  assert.equal(defaultDistDir({ KNOLO_DIST: '   ' }), fallback);
  assert.equal(
    defaultDistDir(Object.create({ KNOLO_DIST: '/inherited' })),
    fallback
  );

  const custom = path.join(tmpdir(), 'custom-knolo-dist');
  assert.equal(defaultDistDir({ KNOLO_DIST: custom }), path.resolve(custom));

  assert.throws(() => defaultDistDir('bad-env'), TypeError);
  assert.throws(() => defaultDistDir({ KNOLO_DIST: 123 }), TypeError);
  assert.throws(() => defaultDistDir({ KNOLO_DIST: 'bad\0path' }), RangeError);
  const revokedEnv = Proxy.revocable({}, {});
  revokedEnv.revoke();
  assert.throws(() => defaultDistDir(revokedEnv.proxy), TypeError);
});
