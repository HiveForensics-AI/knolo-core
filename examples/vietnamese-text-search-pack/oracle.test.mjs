// Every claim in skills/ is checked here against Node and the local @knolo/core build.
// Usage: node --test examples/vietnamese-text-search-pack/oracle.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../../packages/core/dist/index.js';
import { foldVietnamese } from './fold.mjs';

const nfc = 'Đà Nẵng'.normalize('NFC');
const nfd = 'Đà Nẵng'.normalize('NFD');

function v5Hits(text, query) {
  const image = core.createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
  const expression = `FROM chunk SEARCH ${JSON.stringify(query)} LIMIT 5`;
  return core.queryKnowledgeImageV5(image, expression).hits.length;
}

test('NFC and NFD are different strings and V5 SEARCH keeps them apart', () => {
  assert.notEqual(nfc, nfd);
  assert.equal(v5Hits(nfc, nfc.toLowerCase()), 1);
  assert.equal(v5Hits(nfc, nfd), 0);
  assert.equal(v5Hits(nfd, nfc), 0);
  assert.equal(v5Hits(nfd.normalize('NFC'), nfd.normalize('NFC')), 1);
});

test('đ does not decompose, so the V4 tokenizer keeps it', async () => {
  for (const letter of ['đ', 'Đ']) {
    assert.equal(letter.normalize('NFKD'), letter);
  }
  const pack = await core.mountPack({
    src: await core.buildPack([{ id: 'city', text: nfc }]),
  });
  assert.equal(core.query(pack, 'da').length, 0);
  assert.equal(core.query(pack, 'đa').length, 1);
});

test('foldVietnamese matches queries typed without Vietnamese marks', () => {
  assert.equal(foldVietnamese(nfc), 'da nang');
  assert.equal(foldVietnamese(nfd), 'da nang');
  assert.equal(v5Hits(foldVietnamese(nfc), foldVietnamese('Da Nang')), 1);
});

test('normalization does not unify old and new tone placement', () => {
  for (const form of ['NFC', 'NFD', 'NFKC', 'NFKD']) {
    assert.notEqual('hòa'.normalize(form), 'hoà'.normalize(form));
  }
  assert.equal(v5Hits('hoà bình', 'hòa bình'), 0);
  assert.equal(foldVietnamese('hoà'), foldVietnamese('hòa'));
  assert.equal(
    new Set([...'ma má mà mả mã mạ'.split(' ')].map(foldVietnamese)).size,
    1
  );
});

test('the Vietnamese collator orders words that code units misorder', () => {
  const words = ['e', 'đa', 'da', 'á', 'a'];
  assert.deepEqual([...words].sort(), ['a', 'da', 'e', 'á', 'đa']);
  assert.deepEqual([...words].sort(new Intl.Collator('vi').compare), [
    'a',
    'á',
    'da',
    'đa',
    'e',
  ]);
});
