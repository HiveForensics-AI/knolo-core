import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal: 'mcp:reader',
    kind: 'chunk',
  })),
};
const caller = { agentId: 'mcp', runId: 'run-1' };

async function withService(texts, run) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-unspaced-'));
  try {
    const image = createKnowledgeImageV5({
      actor: 'tools-unspaced-test',
      policy,
      objects: texts.map((text, index) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: `notes/${index}.md` },
      })),
    });
    const imagePath = path.join(root, 'notes.v5');
    const policyPath = path.join(root, 'policy.json');
    const auditDir = path.join(root, 'audit');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));
    const service = await KnoloOpenClawService.create({
      auditDir,
      mounts: [
        {
          id: 'notes',
          path: imagePath,
          sha256: createHash('sha256').update(image.bytes).digest('hex'),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
        },
      ],
    });
    await run({
      service,
      async search(query) {
        const result = await service.search({ query }, caller);
        assert.equal(result.receipts.length, 1);
        const [{ receiptId, match }] = result.receipts;
        await service.verifyReceipt(receiptId);
        return { match, texts: result.hits.map((hit) => hit.excerpt) };
      },
      async terms(query) {
        const result = await service.search({ query }, caller);
        const [{ receiptId }] = result.receipts;
        for (const name of await readdir(auditDir, { recursive: true })) {
          if (!name.includes(receiptId)) continue;
          const receipt = JSON.parse(
            await readFile(path.join(auditDir, name), 'utf8')
          );
          return receipt.queryResult.plan.textQuery.terms;
        }
        throw new Error('The receipt is missing.');
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const pair = (text) => ({ text, phrase: false, substring: true });

test('search finds words in scripts without spaces and in Korean', async () => {
  const texts = [
    '返品は商品の到着から30日以内に受け付けます。',
    '送料は全国一律500円です。',
    '영수증은 주문 내역에서 발급할 수 있습니다.',
    '환불은 30일 이내에 됩니다.',
    '忘记密码时，请从登录页面重新设置。',
    '运费全国统一10元。',
    'คืนสินค้าได้ภายใน 30 วัน',
    'ค่าจัดส่ง 50 บาท',
    'ห้ามใช้น้ำร้อน',
  ];
  await withService(texts, async ({ search }) => {
    for (const [query, match, expected] of [
      ['返品', 'all', 0],
      ['返品はいつまでできますか', 'partial', 0],
      ['送料はいくらですか', 'partial', 1],
      ['영수증', 'all', 2],
      ['환불', 'all', 3],
      ['환불 언제까지 되나요?', 'partial', 3],
      ['密码', 'all', 4],
      ['我忘记了密码', 'partial', 4],
      ['运费多少钱', 'partial', 5],
      ['คืนสินค้า', 'all', 6],
      ['ค่าจัดส่งเท่าไหร่', 'partial', 7],
      ['30일', 'all', 3],
      // U+0E33 is one character here and two characters after NFKC.
      ['น้ำร้อน', 'all', 8],
    ]) {
      const result = await search(query);
      assert.equal(result.match, match, query);
      assert.equal(result.texts[0], texts[expected], query);
    }
    assert.deepEqual(await search('保証'), { match: 'none', texts: [] });
  });
});

test('a number is not left out and not found in a longer number', async () => {
  const texts = [
    '1분기 매출 보고서',
    '2분기 매출 보고서',
    '11월 휴가 계획',
    '1월 휴가 계획',
    '第100条 解約の手続き',
    '料金は1000円です',
  ];
  await withService(texts, async ({ search }) => {
    for (const [query, expected] of [
      ['1분기 매출', 0],
      ['2분기 매출', 1],
      ['1월', 3],
      ['第100条', 4],
    ])
      assert.deepEqual(
        await search(query),
        { match: 'all', texts: [texts[expected]] },
        query
      );
  });
});

test('a quoted phrase in these scripts is one contiguous text', async () => {
  const texts = [
    '返金の期限は30日です。',
    '期限内の返金',
    '영수증 발급은 무료',
  ];
  await withService(texts, async ({ search }) => {
    assert.deepEqual((await search('"返金の期限"')).texts, [texts[0]]);
    assert.deepEqual((await search('"영수증 발급"')).texts, [texts[2]]);
    assert.deepEqual((await search('"期限の返金"')).texts, []);
  });
});

test('the plan holds pairs of neighbouring characters', async () => {
  await withService(['alpha'], async ({ terms }) => {
    assert.deepEqual(await terms('영수증'), [pair('영수'), pair('수증')]);
    assert.deepEqual(await terms('返金、送料？'), [pair('返金'), pair('送料')]);
    assert.deepEqual(await terms('「茶」 책 ・'), [pair('茶'), pair('책')]);
    // A vowel sign or tone mark stays with its letter.
    assert.deepEqual(await terms('น้ำ'), [pair('น้ำ')]);
    // A spaced word that touches unspaced text is also looked for inside words.
    assert.deepEqual(await terms('JavaScriptの設定'), [
      pair('javascript'),
      pair('の設'),
      pair('設定'),
    ]);
    // A single Latin letter is dropped. A number stays with its counter.
    assert.deepEqual(await terms('Bの設定'), [pair('の設'), pair('設定')]);
    assert.deepEqual(await terms('30日以内'), [
      pair('30日'),
      pair('日以'),
      pair('以内'),
    ]);
    assert.deepEqual(await terms('第100条'), [pair('第100'), pair('100条')]);
    assert.deepEqual(await terms('「React」の違い'), [
      pair('react'),
      pair('の違'),
      pair('違い'),
    ]);
    // A word with only short parts stays whole.
    for (const word of ['30일', 'B형'])
      assert.deepEqual(await terms(word), [pair(word.toLowerCase())]);
    for (const query of ['返金 OR 送料', '返金or送料'])
      assert.deepEqual(await terms(query), [pair('返金'), pair('送料')]);
    assert.deepEqual(await terms('"返金の期限"'), [
      { text: '返金の期限', phrase: true, substring: true },
    ]);
  });
});

test('queries in other scripts keep the same plan', async () => {
  await withService(['alpha'], async ({ terms }) => {
    assert.deepEqual(await terms('What is the ledger? node.js, c++ (naïve)'), [
      { text: 'ledger', phrase: false },
      { text: 'node.js', phrase: false },
      { text: 'c++', phrase: false },
      { text: 'naïve', phrase: false },
    ]);
    assert.deepEqual(await terms('"annual refunds" возврат हिन्दी'), [
      { text: 'annual refunds', phrase: true },
      { text: 'возврат', phrase: false },
      { text: 'हिन्दी', phrase: false },
    ]);
  });
});
