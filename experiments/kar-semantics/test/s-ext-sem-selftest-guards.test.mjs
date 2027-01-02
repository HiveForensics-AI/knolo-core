import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultDistDir, selfTestSemantics } from '../src/selftest.mjs';

function makeTokenize(text) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));
}

test('selfTestSemantics runs cleanly with a valid tokenizer and rejects invalid tokenizers', async () => {
  await assert.doesNotReject(() => selfTestSemantics(makeTokenize));
  await assert.rejects(() => selfTestSemantics(null), TypeError);
  await assert.rejects(() => selfTestSemantics('not-a-fn'), TypeError);
  await assert.rejects(
    () => selfTestSemantics(() => 'not-an-array'),
    TypeError
  );
  await assert.rejects(
    () => selfTestSemantics(() => [{ term: 42 }]),
    TypeError
  );

  const inheritedToken = Object.create({ term: 'cancel' });
  await assert.rejects(
    () => selfTestSemantics(() => [inheritedToken]),
    TypeError
  );

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { term: 'cancel' }
  );
  await assert.rejects(() => selfTestSemantics(() => [strippedErr]), TypeError);

  const sparse = new Array(2);
  sparse[0] = { term: 'cancel' };
  await assert.rejects(() => selfTestSemantics(() => sparse), TypeError);

  const hugeSparse = [];
  hugeSparse[10_000_000] = { term: 'cancel' };
  const t0 = Date.now();
  await assert.rejects(() => selfTestSemantics(() => hugeSparse), TypeError);
  assert.ok(
    Date.now() - t0 < 500,
    'huge sparse tokenizer output must fail in O(1)'
  );

  const mutating = [{ term: 'cancel' }];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push({ term: 'license' });
      return { term: 'cancel' };
    },
  });
  await assert.rejects(() => selfTestSemantics(() => mutating), TypeError);

  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  await assert.rejects(() => selfTestSemantics(() => revoked.proxy), TypeError);
});

test('defaultDistDir uses os.tmpdir(), honors own KNOLO_DIST, and rejects invalid env', () => {
  const fallback = path.resolve(path.join(tmpdir(), 'knolo-kar-dist'));
  assert.equal(defaultDistDir({}), fallback);
  assert.equal(defaultDistDir({ KNOLO_DIST: ' ' }), fallback);
  assert.equal(
    defaultDistDir(Object.create({ KNOLO_DIST: '/inherited' })),
    fallback
  );

  const custom = path.join(tmpdir(), 'knolo-sem-dist');
  assert.equal(defaultDistDir({ KNOLO_DIST: custom }), path.resolve(custom));

  assert.throws(() => defaultDistDir('bad-env'), TypeError);
  assert.throws(() => defaultDistDir({ KNOLO_DIST: 42 }), TypeError);
  assert.throws(() => defaultDistDir({ KNOLO_DIST: 'bad\0path' }), RangeError);
  const revokedEnv = Proxy.revocable({}, {});
  revokedEnv.revoke();
  assert.throws(() => defaultDistDir(revokedEnv.proxy), TypeError);
});
