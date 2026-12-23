import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultDistDir, selfTestGeneralization } from '../src/selftest.mjs';

function makeTokenize(text) {
  return text.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean).map((term) => ({ term }));
}

test('selfTestGeneralization runs cleanly with a valid tokenizer and rejects invalid tokenizers', () => {
  assert.doesNotThrow(() => selfTestGeneralization(makeTokenize));
  assert.throws(() => selfTestGeneralization(null), TypeError);
  assert.throws(() => selfTestGeneralization('not-a-fn'), TypeError);
  assert.throws(() => selfTestGeneralization(() => 'not-an-array'), TypeError);
  assert.throws(() => selfTestGeneralization(() => [{ term: 123 }]), TypeError);
  const sparse = new Array(2);
  sparse[0] = { term: 'lantern' };
  assert.throws(() => selfTestGeneralization(() => sparse), TypeError);
});

test('defaultDistDir uses os.tmpdir() instead of hardcoded /tmp and honors KNOLO_DIST', () => {
  assert.equal(defaultDistDir({}), path.resolve(path.join(tmpdir(), 'knolo-kar-dist')));
  assert.equal(defaultDistDir({ KNOLO_DIST: '   ' }), path.resolve(path.join(tmpdir(), 'knolo-kar-dist')));
  const custom = path.join(tmpdir(), 'custom-knolo-dist');
  assert.equal(defaultDistDir({ KNOLO_DIST: custom }), path.resolve(custom));
});
