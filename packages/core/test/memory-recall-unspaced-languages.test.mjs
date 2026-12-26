import assert from 'node:assert/strict';
import test from 'node:test';
import { createCortex, recall, remember } from '../dist/index.js';

function memoriesOf(texts, fields = {}) {
  let cortex = createCortex({ actor: 'app', now: () => 1 });
  for (const text of texts) {
    ({ cortex } = remember(cortex, { kind: 'note', text, ...fields }));
  }
  return cortex;
}

test('recall finds memories in Korean, Japanese, Chinese and Thai', () => {
  const texts = [
    '환불은 30일 이내에 됩니다',
    '영수증은 마이페이지에서 받아요',
    '返品は30日以内です',
    '領収書はマイページから',
    '忘记密码时请重新设置',
    '运费全国统一10元',
    'คืนสินค้าได้ภายใน 30 วัน',
    'ค่าจัดส่ง 50 บาท',
  ];
  const cortex = memoriesOf(texts);
  for (const [query, expected] of [
    ['환불', 0],
    ['환불 언제까지 되나요?', 0],
    ['영수증', 1],
    ['영수증을 받고 싶어요', 1],
    ['返品はいつまでできますか', 2],
    ['領収書', 3],
    ['我忘记了密码', 4],
    ['运费多少钱', 5],
    ['คืนสินค้า', 6],
    ['ค่าจัดส่งเท่าไหร่', 7],
  ]) {
    assert.equal(recall(cortex, query)[0]?.text, texts[expected], query);
  }
  assert.deepEqual(recall(cortex, '보증'), []);
});

test('recall finds a single character and a Latin word inside the text', () => {
  const cortex = memoriesOf(['お茶を飲む', 'JavaScriptの設定', '책을 읽었다']);
  const found = (query) => recall(cortex, query).map((hit) => hit.text);
  assert.deepEqual(found('茶'), ['お茶を飲む']);
  assert.deepEqual(found('책'), ['책을 읽었다']);
  assert.deepEqual(found('javascript'), ['JavaScriptの設定']);
  assert.deepEqual(found('java'), []);
});

test('the score is the share of the pairs that a memory has', () => {
  const [hit] = recall(memoriesOf(['영수증은 발급됩니다']), '영수증 재발급');
  // 영수, 수증, 발급 are in the text, 재발 is not.
  assert.equal(hit.lexicalScore, 3 / 4);
});

test('recall matches labels, namespaces and sources in these languages', () => {
  const cortex = memoriesOf(['memo'], {
    labels: ['배송안내'],
    namespace: '고객지원',
    source: '返品規約',
  });
  for (const query of ['배송', '고객', '返品']) {
    assert.equal(recall(cortex, query).length, 1, query);
  }
});

test('scores of texts in other scripts do not change', () => {
  const cortex = memoriesOf([
    'refunds take 30 days',
    'возврат за 30 дней',
    'रिफंड तीस दिन में',
  ]);
  for (const [query, lexicalScore] of [
    ['refunds after 30 days', 3 / 4],
    ['refund', undefined],
    ['возврат', 1],
    ['रिफंड', 1],
  ]) {
    assert.equal(recall(cortex, query)[0]?.lexicalScore, lexicalScore, query);
  }
});
