import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query } from '../dist/index.js';

const MALFORMED =
  /query\(\.\.\.\): semantic\.sidecarPath must hold a JSON sidecar object\./;

async function fixture() {
  return mountPack({
    src: await buildPack([{ id: 'a', text: 'alpha beta' }]),
  });
}

test('a semantic sidecar that is not JSON is reported by option name', async () => {
  const pack = await fixture();
  for (const sidecarPath of [
    '{not json',
    '{"vectors": [1,',
    'data:application/json;base64,' +
      Buffer.from('{not json').toString('base64'),
    'data:application/json,%7Bnot%20json',
  ]) {
    assert.throws(
      () => query(pack, 'alpha', { semantic: { enabled: true, sidecarPath } }),
      MALFORMED,
      sidecarPath.slice(0, 40)
    );
  }
});

test('a sidecar that is valid JSON but the wrong shape keeps its typed error', async () => {
  const pack = await fixture();
  assert.throws(
    () =>
      query(pack, 'alpha', {
        semantic: { enabled: true, sidecarPath: '{"vectors": "nope"}' },
      }),
    /Unsupported semantic sidecar version: undefined/
  );
});

test('an undecodable or missing sidecar is still ignored', async () => {
  const pack = await fixture();
  for (const sidecarPath of [
    'data:text/plain,%E0%A4%A',
    'data:application/json;base64,%%%%',
    'data:application/json;base64,' + Buffer.from('   ').toString('base64'),
  ]) {
    const hits = query(pack, 'alpha', {
      semantic: { enabled: true, sidecarPath },
    });
    assert.equal(hits.length, 1, sidecarPath.slice(0, 40));
  }
});
