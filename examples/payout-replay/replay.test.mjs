import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyKnoloReceiptBundleV1 } from '../../packages/core/dist/index.js';
import { payout, plan, schedule } from './replay.mjs';

const load = (name) => readFileSync(new URL(name, import.meta.url));
const bytes = load('files.v5');
const receipt = JSON.parse(load('cedarshop.json'));
const example = JSON.parse(load('example.json'));
const card = schedule(bytes, receipt, example.shop);
const [A, B, C, D] = example.available;

test('a genuine receipt for another shop passes integrity but cannot supply the fee', () => {
  const other = JSON.parse(load('birchshop.json'));
  assert.equal(verifyKnoloReceiptBundleV1(other, bytes).ok, true);
  assert.equal(schedule(bytes, other, 'birchshop').feeFen, 9);
  assert.throws(() => schedule(bytes, other, example.shop), /different shop/);
  assert.equal(card.feeFen, 7);
});

test('changing one image byte or the returned object breaks the evidence', () => {
  const copy = Buffer.from(bytes);
  copy[copy.length - 1] ^= 1;
  assert.throws(() => schedule(copy, receipt, example.shop), /digest/i);
  const swapped = structuredClone(receipt);
  swapped.receipt.returned = JSON.parse(
    load('birchshop.json')
  ).receipt.returned;
  assert.throws(() => verifyKnoloReceiptBundleV1(swapped, bytes));
});

test('ties round away from zero, even on refunds, without float multiplication', () => {
  const rule = { originalQuote: true, roundRows: true, returnFee: false };
  const one = (rows) => payout(card, { quote: 725, rows }, rule);
  assert.equal(one([[2]]), 15n - 7n);
  assert.equal(one([[-2, 725]]), -15n);
  assert.equal(one([[9007199254740990]]), 65302194596872171n);
});

test('invalid or ambiguous inputs do not become evidence', () => {
  assert.throws(
    () => plan(card, { ...example, available: [A, A] }),
    /duplicate/
  );
  assert.throws(
    () => plan(card, { ...example, available: [{ ...A, observedFen: 7652 }] }),
    /history/
  );
  for (const rows of [
    [[-1]],
    [[0]],
    [[0.1]],
    [[5, 700]],
    [[-5, 0]],
    [[2 ** 53]],
  ]) {
    assert.throws(() => plan(card, { ...example, pending: { ...A, rows } }));
  }
});

test('two cheap totals suffice, even when a single expensive total could work', () => {
  const request = plan(card, example);
  assert.deepEqual(request.ids, ['A', 'B']);
  assert.equal(request.cost, '2');
  assert.equal(request.amounts.length, 8);
  const history = [
    ...example.history,
    { ...A, observedFen: 7652 },
    { ...B, observedFen: 5394 },
  ];
  const after = plan(card, {
    history,
    available: [C, D],
    pending: example.pending,
  });
  assert.deepEqual(after, {
    status: 'determined',
    fen: '6707',
    candidates: [{ originalQuote: true, roundRows: true, returnFee: false }],
  });
  const conflict = plan(card, {
    ...example,
    history: [{ ...A, observedFen: 7653 }],
  });
  assert.deepEqual(conflict, { status: 'conflict' });
  assert.equal(
    plan(card, { ...example, available: [B, C] }).status,
    'ambiguous'
  );
});

test('request nothing when the pending net is certain but the rule is not', () => {
  const answer = plan(card, {
    ...example,
    pending: { quote: 720, rows: [[200]] },
  });
  assert.equal(answer.fen, '1433');
  assert.equal(answer.candidates.length, 8);
});

// Independent oracle: enumerate every subset. A set suffices iff its observed
// tuple maps to one pending value, even if the tuple admits multiple rules.
// Rows are (payout/original) x (batch/line) x (keep/return fee).
const totals = [
  // A     B    C    D    pending
  [7651, 5391, 689, 926, 6710],
  [7651, 5398, 696, 933, 6717],
  [7652, 5391, 689, 925, 6709],
  [7652, 5398, 696, 932, 6716],
  [7651, 5394, 689, 924, 6708],
  [7651, 5401, 696, 931, 6715],
  [7652, 5394, 689, 923, 6707],
  [7652, 5401, 696, 930, 6714],
];
function subsets(items) {
  return items.reduce(
    (sets, x) => [...sets, ...sets.map((s) => [...s, x])],
    [[]]
  );
}

test('all 320 combinations of available reports, pending batches and disclosure costs', () => {
  const columns = [...example.available, example.pending];
  for (const [index, row] of totals.entries()) {
    const rule = {
      originalQuote: index >= 4,
      roundRows: index % 4 >= 2,
      returnFee: index % 2 === 1,
    };
    assert.deepEqual(
      columns.map((b) => Number(payout(card, b, rule))),
      row
    );
  }
  let checks = 0;
  for (const cost of [1, 2, 3, 4]) {
    const reports = [A, B, C, { ...D, cost }];
    for (const available of subsets(reports)) {
      for (const [column, pending] of columns.entries()) {
        const choices = subsets(available).filter((set) => {
          const byTuple = new Map();
          for (const row of totals) {
            const key = set.map((b) => row[reports.indexOf(b)]).join(',');
            if (byTuple.has(key) && byTuple.get(key) !== row[column])
              return false;
            byTuple.set(key, row[column]);
          }
          return true;
        });
        const price = (set) => set.reduce((sum, b) => sum + b.cost, 0);
        const [best] = choices.sort(
          (a, b) =>
            price(a) - price(b) ||
            a.length - b.length ||
            a
              .map((x) => x.id)
              .join('')
              .localeCompare(b.map((x) => x.id).join(''))
        );
        const result = plan(card, { history: [], available, pending });
        if (best) {
          assert.deepEqual(
            result.ids,
            best.map((b) => b.id)
          );
          assert.equal(result.cost, String(price(best)));
        } else assert.equal(result.status, 'ambiguous');
        checks++;
      }
    }
  }
  assert.equal(checks, 320);
});
