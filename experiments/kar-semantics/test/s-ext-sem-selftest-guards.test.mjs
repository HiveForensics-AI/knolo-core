import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultDistDir, selfTestSemantics } from '../src/selftest.mjs';

function makeTokenize(text) {
  return text.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean).map((term) => ({ term }));
}

test('selfTestSemantics runs cleanly with a valid tokenizer and rejects invalid tokenizers', async () => {
  await assert.doesNotReject(() => selfTestSemantics(makeTokenize));
  await assert.rejects(() => selfTestSemantics(null), TypeError);
  await assert.rejects(() => selfTestSemantics('not-a-fn'), TypeError);
  await assert.rejects(() => selfTestSemantics(() => 'not-an-array'), TypeError);
  await assert.rejects(() => selfTestSemantics(() => [{ term: 42 }]), TypeError);
  const sparse = new Array(2);
  sparse[0] = { term: 'cancel' };
  await assert.rejects(() => selfTestSemantics(() => sparse), TypeError);
});

test('defaultDistDir uses os.tmpdir() instead of hardcoded /tmp and honors KNOLO_DIST', () => {
  assert.equal(defaultDistDir({}), path.resolve(path.join(tmpdir(), 'knolo-kar-dist')));
  assert.equal(defaultDistDir({ KNOLO_DIST: ' ' }), path.resolve(path.join(tmpdir(), 'knolo-kar-dist')));
  const custom = path.join(tmpdir(), 'knolo-sem-dist');
  assert.equal(defaultDistDir({ KNOLO_DIST: custom }), path.resolve(custom));
});
