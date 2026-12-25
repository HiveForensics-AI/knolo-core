import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

function imageOf(...texts) {
  return createKnowledgeImageV5({
    objects: texts.map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
}

function planOf(terms, mode = 'all') {
  return {
    ...parseKnowledgeQueryV5('FROM chunk'),
    textQuery: { mode, rank: 'relevance', terms },
  };
}

function hitTexts(image, plan) {
  const result = queryKnowledgeImageV5(image, plan);
  verifyKnowledgeQueryResultV5(image, result);
  return result.hits.map((hit) =>
    new TextDecoder().decode(
      image.objects.find((object) => object.id === hit.objectId).bytes
    )
  );
}

test('a substring term also counts inside a longer word', () => {
  const image = imageOf('영수증은 발급됩니다', 'JavaScriptの設定', 'quota');
  const whole = { text: '영수증', phrase: false };
  assert.deepEqual(hitTexts(image, planOf([whole])), []);
  assert.deepEqual(hitTexts(image, planOf([{ ...whole, substring: true }])), [
    '영수증은 발급됩니다',
  ]);
  const script = { text: 'javascript', phrase: false };
  assert.deepEqual(hitTexts(image, planOf([script])), []);
  assert.deepEqual(hitTexts(image, planOf([{ ...script, substring: true }])), [
    'JavaScriptの設定',
  ]);
});

test('a substring term does not cut a number or a Latin word', () => {
  const image = imageOf(
    '1월 휴가',
    '11월 휴가',
    '料金は1000円です',
    'Rapid growth',
    'APIの設定',
    'ÉTÉの予定'
  );
  for (const [text, expected] of [
    ['1월', ['1월 휴가']],
    ['第100', []],
    ['100', []],
    ['1000円', ['料金は1000円です']],
    ['api', ['APIの設定']],
    ['t', []],
    ['été', ['ÉTÉの予定']],
  ])
    assert.deepEqual(
      hitTexts(image, planOf([{ text, phrase: false, substring: true }])),
      expected,
      text
    );
});

test('substring terms rank by the number of matches', () => {
  const image = imageOf(
    '送料は500円です',
    '返金の期限と返金の方法',
    '返金について'
  );
  assert.deepEqual(
    hitTexts(
      image,
      planOf(
        [
          { text: '返金', phrase: false, substring: true },
          { text: '期限', phrase: false, substring: true },
        ],
        'partial'
      )
    ),
    ['返金の期限と返金の方法', '返金について']
  );
});

test('a plan rejects a substring value other than true', () => {
  const image = imageOf('alpha');
  for (const substring of [false, null, 0, 1, 'true', {}]) {
    assert.throws(
      () =>
        queryKnowledgeImageV5(
          image,
          planOf([{ text: 'alpha', phrase: false, substring }])
        ),
      /Malformed V5 text query term/,
      String(substring)
    );
  }
});

test('query history keeps a substring term and rejects other values', () => {
  const image = imageOf('영수증은 발급됩니다');
  const result = queryKnowledgeImageV5(
    image,
    planOf([
      { text: '영수', phrase: false, substring: true },
      { text: '발급됩니다', phrase: false },
    ])
  );
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    4
  );
  const restored = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
  assert.deepEqual(restored.entries[0].plan, result.plan);
  assert.deepEqual(restored.entries[0].plan.textQuery.terms, [
    { text: '영수', phrase: false, substring: true },
    { text: '발급됩니다', phrase: false },
  ]);
  verifyKnowledgeQueryHistoryV5(restored);

  const broken = structuredClone(result);
  broken.plan.textQuery.terms[0].substring = false;
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), broken, 4),
    /Malformed V5 query history text query|plan root/i
  );
});
