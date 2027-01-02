import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  makeContextPatch,
  mountPack,
  query,
} from '../dist/index.js';

const filler = (count) =>
  Array.from(
    { length: count },
    (_, i) => `Note ${i} is about the weather.`
  ).join(' ');

function patch(text, question, budget = 'mini') {
  return makeContextPatch([{ blockId: 1, score: 1, text, source: 'notes' }], {
    budget,
    query: question,
  });
}

test('a snippet of a long block shows the part that answers the question', async () => {
  const text = `# Handbook\n${filler(60)}\nTo reset a badge, hold the blue button for ten seconds.\n${filler(60)}`;
  const pack = await mountPack({
    src: await buildPack([{ id: 'handbook', text }]),
  });
  const question = 'How do I reset my badge?';
  const hits = query(pack, question, { topK: 3 });

  for (const budget of ['mini', 'small', 'full']) {
    const [plain] = makeContextPatch(hits, { budget }).snippets;
    assert.ok(plain.text.startsWith('# Handbook\n'));
    assert.ok(!plain.text.includes('blue button'));

    const result = makeContextPatch(hits, { budget, query: question });
    assert.ok(
      result.snippets[0].text.startsWith(
        '…To reset a badge, hold the blue button'
      )
    );
    assert.equal(result.snippets[0].text.length, plain.text.length + 1);
    assert.equal(result.snippets[0].source, plain.source);
    assert.deepEqual(result.background, [
      'To reset a badge, hold the blue button for ten seconds.',
    ]);
  }
});

test('a patch stays the same without a question, without a match, and for a short text', () => {
  const long = filler(30);
  const expected = makeContextPatch(
    [{ blockId: 1, score: 1, text: long, source: 'notes' }],
    {
      budget: 'mini',
    }
  );
  for (const question of [undefined, '', '?!', 'zebra'])
    assert.deepEqual(patch(long, question), expected);
  const short = 'Hold the blue button to reset the badge.';
  assert.equal(patch(short, 'badge').snippets[0].text, short);
});

test('the passage has the most words of the question, not the first one', () => {
  const text = `The badge is blue. ${filler(20)} Reset the badge at the desk. ${filler(20)}`;
  assert.match(
    patch(text, 'reset the badge').snippets[0].text,
    /^…Reset the badge at the desk\./
  );
});

test('words match as in the search: whole, without case and accents', () => {
  const text = `Start the party. ${filler(20)} The ART café is open. ${filler(20)}`;
  assert.match(patch(text, 'art').snippets[0].text, /^…The ART café is open\./);
  assert.match(
    patch(text, 'CAFE').snippets[0].text,
    /^…The ART café is open\./
  );
  assert.match(
    patch(text, 'cafe\u0301').snippets[0].text,
    /^…The ART café is open\./
  );
});

test('the passage is found in languages without spaces between words', () => {
  const cases = [
    [
      '오늘은 날씨가 맑습니다. ',
      '환불은 7일 안에 신청합니다.',
      '환불 신청 방법',
    ],
    [
      '今日は天気がいいです。',
      '返金は七日以内に申請します。',
      '返金を申請したい',
    ],
    ['今天天气很好。', '退款需要在七天内申请。', '怎么申请退款'],
    [
      '今日は天気がいいです。',
      'JavaScriptの設定を開きます。',
      'open JavaScript',
    ],
    ['วันนี้อากาศดีมาก ', 'ขอคืนเงินได้ภายในเจ็ดวัน', 'คืนเงิน'],
  ];
  for (const [sentence, answer, question] of cases) {
    const text = sentence.repeat(60) + answer + sentence.repeat(60);
    assert.ok(!patch(text).snippets[0].text.includes(answer));
    assert.ok(
      patch(text, question).snippets[0].text.includes(answer),
      question
    );
  }
});

test('a match near the end still fills the snippet', () => {
  const { text } = patch(`${filler(40)} Reset the badge.`, 'badge').snippets[0];
  assert.ok(text.endsWith(' Reset the badge.'));
  assert.ok(text.length > 200 && text.length <= 242, String(text.length));
});

test('a passage begins at a whole character and a whole word', () => {
  const emoji = patch('🚀'.repeat(400) + ' badge ' + '🚀'.repeat(400), 'badge')
    .snippets[0].text;
  assert.ok(emoji.includes('badge'));
  assert.ok(emoji.isWellFormed?.() ?? true);
  const words = patch(
    'weather '.repeat(100) + 'badge ' + 'weather '.repeat(100),
    'badge'
  );
  assert.match(words.snippets[0].text, /^…(weather )+badge weather /);
});

test('a word longer than the snippet is cut', () => {
  const word = 'x'.repeat(500);
  const { text } = patch(`${filler(20)} ${word} ${filler(20)}`, word)
    .snippets[0];
  assert.equal(text, `…${'x'.repeat(240)}…`);
});

test('the query option is a string, is read once, and is not inherited', () => {
  const hits = [
    { blockId: 1, score: 1, text: `${filler(20)} Reset the badge.` },
  ];
  for (const value of [null, 1, ['badge'], new String('badge')])
    assert.throws(() => makeContextPatch(hits, { query: value }), {
      name: 'TypeError',
      message: 'Context patch query must be a string when provided.',
    });
  let reads = 0;
  const once = {
    budget: 'mini',
    get query() {
      return ++reads === 1 ? 'badge' : 7;
    },
  };
  assert.match(makeContextPatch(hits, once).snippets[0].text, /badge/);
  assert.equal(reads, 1);
});
