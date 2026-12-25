import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  analyzerProfileDigest,
  buildPack,
  createLivePack,
  mountPack,
  query,
  queryWithReceipt,
  resolveAnalyzerProfile,
  verifyReceipt,
} from '../dist/index.js';
import { textAnalysis } from '../dist/text_analysis.js';

const V1 = 'knolo-analyzer/multilingual-general-v1';
const V2 = 'knolo-analyzer/multilingual-general-v2';

async function packOf(texts, analyzer = V2, options = {}) {
  const docs = Object.entries(texts).map(([id, text]) => ({ id, text }));
  return mountPack({ src: await buildPack(docs, { analyzer, ...options }) });
}

const sources = (pack, question, options) =>
  query(pack, question, options).map((hit) => hit.source);

const LANGUAGES = {
  Japanese: {
    texts: {
      refund: '返金は14日以内に行います。領収書が必要です。',
      shipping: '送料は無料です。配送には三日かかります。',
      glass: 'ガラスの棚は割れやすい。',
      crow: 'カラスの鳴き声は大きい。',
    },
    questions: {
      返金: 'refund',
      領収書: 'refund',
      '返金には領収書が必要ですか？': 'refund',
      配送: 'shipping',
      ガラス: 'glass',
      ｶﾞﾗｽ: 'glass',
      カラス: 'crow',
      棚: 'glass',
    },
  },
  Chinese: {
    texts: {
      refund: '退款将在十四天内完成。需要收据。',
      shipping: '运费全免。配送需要三天。',
    },
    questions: { 退款: 'refund', 收据: 'refund', 配送要几天: 'shipping' },
  },
  Korean: {
    texts: {
      refund: '환불은 14일 이내에 처리합니다. 영수증이 필요합니다.',
      shipping: '배송비는 무료입니다.',
    },
    questions: { 환불: 'refund', 영수증: 'refund', 배송비: 'shipping' },
  },
  Thai: {
    texts: {
      refund: 'การคืนเงินใช้เวลา 14 วัน ต้องมีใบเสร็จ',
      shipping: 'ค่าจัดส่งฟรี ใช้เวลาสามวัน',
    },
    questions: { คืนเงิน: 'refund', ใบเสร็จ: 'refund', จัดส่ง: 'shipping' },
  },
  Hindi: {
    texts: {
      time: 'काल का नियम यह है',
      nail: 'कील का नियम यह है',
      banana: 'केला फल है',
    },
    questions: { काल: 'time', कील: 'nail', केला: 'banana' },
  },
};

test('the v2 profile splits text as its fixture says', async () => {
  const fixture = JSON.parse(
    await readFile(
      new URL(
        'fixtures/analyzer-multilingual-general-v2.json',
        import.meta.url
      ),
      'utf8'
    )
  );
  assert.equal(fixture.id, V2);
  assert.equal(
    analyzerProfileDigest(resolveAnalyzerProfile(V2)),
    fixture.digest
  );
  const analysis = textAnalysis(V2);
  for (const { name, text, index, query: terms } of fixture.cases) {
    const stored = analysis.tokenize(text).map((t) => `${t.pos}:${t.term}`);
    assert.equal(stored.join(' '), index, name);
    assert.equal(analysis.queryTerms(text).join(' '), terms, name);
  }
});

for (const [language, { texts, questions }] of Object.entries(LANGUAGES)) {
  test(`a short ${language} question finds its document`, async () => {
    const pack = await packOf(texts);
    for (const [question, source] of Object.entries(questions)) {
      assert.equal(sources(pack, question)[0], source, question);
    }
  });
}

test('a word that no document has finds nothing', async () => {
  const pack = await packOf(LANGUAGES.Japanese.texts);
  // 税 and 料金 are not in the texts, 金 and 料 are.
  for (const question of ['税金', '料金', '"返品"', '猫']) {
    assert.deepEqual(sources(pack, question), [], question);
  }
});

test('a required phrase matches inside unspaced text and only as a whole', async () => {
  const pack = await packOf(LANGUAGES.Japanese.texts);
  assert.deepEqual(sources(pack, '"領収書が必要"'), ['refund']);
  assert.deepEqual(sources(pack, '配送', { requirePhrases: ['送料'] }), [
    'shipping',
  ]);
  assert.deepEqual(sources(pack, 'zzz', { requirePhrases: ['棚'] }), ['glass']);
  assert.deepEqual(sources(pack, '"返金が必要"'), []);
});

test('a question finds a word that only the heading has', async () => {
  const docs = [
    { id: 'refund', heading: '返金ポリシー', text: '14日以内に連絡します。' },
    { id: 'shipping', heading: '配送', text: '三日かかります。' },
  ];
  const pack = await mountPack({
    src: await buildPack(docs, { analyzer: V2 }),
  });
  assert.deepEqual(sources(pack, '返金'), ['refund']);
});

test('texts that differ in a vowel sign are not duplicates', async () => {
  const { time, nail } = LANGUAGES.Hindi.texts;
  assert.equal(sources(await packOf({ time, nail }), 'नियम').length, 2);
});

test('English text gives the same hits and scores as the v1 profile', async () => {
  const texts = {
    refund: 'Refunds take 14 days. A receipt is required - see node.js docs.',
    shipping:
      'Shipping is free. Delivery takes three days, well-known carriers.',
    returns: 'Returns: send the item back within 14 days of delivery.',
    cafe: 'The café in Zürich gives refunds, too.',
  };
  const [before, after] = await Promise.all([
    packOf(texts, V1),
    packOf(texts, V2),
  ]);
  assert.deepEqual(after.lexicon, before.lexicon);
  assert.deepEqual(after.postings, before.postings);
  for (const question of [
    'refunds',
    'How many days does delivery take?',
    '"14 days" receipt',
    'well-known cafe',
    'node.js',
    'nothing-here',
  ]) {
    const plain = (pack) =>
      query(pack, question).map(({ source, score }) => [source, score]);
    assert.deepEqual(plain(after), plain(before), question);
  }
});

test('a receipt cites the word and verifies', async () => {
  const pack = await packOf(LANGUAGES.Japanese.texts);
  const { receipt } = queryWithReceipt(pack, 'ガラス');
  verifyReceipt(receipt, pack);
  assert.equal(receipt.analyzer.id, V2);
  assert.equal(receipt.normalizedQuery, 'ガラス');
  assert.equal(receipt.plan.normalize, 'unicode-nfkc-optional-mark-fold-v2');
  assert.equal(receipt.hits[0].spans[0].text, 'ガラ');
});

test('a live pack keeps the profile for new documents', async () => {
  const live = await createLivePack(await packOf(LANGUAGES.Chinese.texts));
  await live.addDocument({ id: 'invoice', text: '发票会通过电子邮件发送。' });
  const pack = await mountPack({ src: await live.serialize() });
  assert.equal(pack.meta.analyzer.id, V2);
  for (const target of [live, pack]) {
    const hits =
      target === live ? live.query('发票') : query(pack, '发票', { topK: 1 });
    assert.equal(hits[0].source, 'invoice');
  }
});
