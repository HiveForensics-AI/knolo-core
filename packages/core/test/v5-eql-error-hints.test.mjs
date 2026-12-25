import assert from 'node:assert/strict';
import test from 'node:test';
import { parseKnowledgeQueryV5 } from '../dist/index.js';

const quotes =
  'Write text in double quotes, for example "refund policy", and names without quotes.';
const literal =
  'Use "text" in double quotes, a whole number, true, false or null.';
const order =
  'Write the clauses in this order: FROM, JOIN, WHERE, SEARCH, ORDER BY, LIMIT.';
const equality = 'V5 EQL compares only with "=".';

test('a V5 EQL error says how to write what it refuses', () => {
  const cases = [
    ["SEARCH 'refunds'", `Invalid V5 EQL token: 'refunds'. ${quotes}`],
    [
      'SEARCH \u201crefunds\u201d',
      `Invalid V5 EQL token: \u201crefunds\u201d. ${quotes}`,
    ],
    ['WHERE meta.source = faq', `Invalid V5 EQL literal: faq. ${literal}`],
    ['WHERE meta.page = 1.5', `Invalid V5 EQL literal: 1.5. ${literal}`],
    ['WHERE meta.draft = TRUE', `Invalid V5 EQL literal: TRUE. ${literal}`],
    ['WHERE meta.page > 1', `Invalid V5 EQL token: >. ${equality}`],
    ['WHERE meta.page != 1', `Invalid V5 EQL token: !. ${equality}`],
    [
      'WHERE meta.page == 1',
      'V5 EQL WHERE requires a scalar literal. Write one "=" and no "==".',
    ],
    [
      'WHERE meta.page = 1 OR meta.page = 2',
      'Unexpected V5 EQL token: OR. V5 EQL has no OR: run one query for each alternative.',
    ],
    [
      'SEARCH "refunds" OR "returns"',
      'Unexpected V5 EQL token: OR. V5 EQL has no OR: run one query for each alternative.',
    ],
    [
      'WHERE "meta.page" = 1',
      'Unsupported V5 EQL field: meta.page. Write the field without quotes.',
    ],
    [
      'WHERE NOT meta.page = 1',
      'Unsupported V5 EQL field: NOT. Use id, kind or meta.<name>.',
    ],
    [
      'WHERE page = 1',
      'Unsupported V5 EQL field: page. Use id, kind or meta.page.',
    ],
    [
      'WHERE meta.a.b = 1',
      'Unsupported V5 EQL field: meta.a.b. Use id, kind or meta.<name>.',
    ],
    [
      'ORDER BY page',
      'Unsupported V5 EQL order field: page. Use id, kind or meta.page.',
    ],
    [
      'JOIN source ON docId = id',
      'Unsupported V5 EQL join field: docId. Use id, kind or meta.docId.',
    ],
    ['LIMIT 5 SEARCH "refunds"', `Unexpected V5 EQL token: SEARCH. ${order}`],
    [
      'SEARCH "refunds" where meta.page = 1',
      `Unexpected V5 EQL token: where. ${order}`,
    ],
    ['LIMIT 5;', 'Invalid V5 EQL token: 5;. Leave out the semicolon.'],
    ['OFFSET 5', 'Unexpected V5 EQL token: OFFSET.'],
  ];
  for (const [rest, message] of cases)
    assert.throws(() => parseKnowledgeQueryV5(`FROM chunk ${rest}`), {
      message,
    });
});

test('the clauses in the order that the message gives are accepted', () => {
  const plan = parseKnowledgeQueryV5(
    'FROM chunk JOIN source ON meta.source = id WHERE meta.page = 1 ' +
      'SEARCH "refunds" ORDER BY meta.page DESC LIMIT 5'
  );
  assert.equal(plan.joins.length, 1);
  assert.equal(plan.filters.length, 1);
  assert.equal(plan.search, 'refunds');
  assert.deepEqual(plan.orderBy, { field: 'meta.page', direction: 'desc' });
  assert.equal(plan.limit, 5);
});
