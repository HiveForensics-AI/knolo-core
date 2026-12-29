import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  openKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';

const sha256 =
  '193ededc48ee6d63cc6f42479e4ff38e9d05b48c7ec5a43aac25e5f30faf9823';
const stateRoot =
  'sha256-92b9bf427e32eaa1c883b509287d5879ae6fcd42d19ac1d10970724c3d0400aa';

export function schedule(bytes, bundle, shop) {
  const check = verifyKnoloReceiptBundleV1(bundle, bytes);
  assert.equal(check.ok, true);
  assert.equal(check.byteSha256, sha256);
  assert.equal(check.stateRoot, stateRoot);
  assert.equal(check.integrity, 'record-and-replay');
  assert.equal(check.decision, 'allow');
  // A valid query against this very image can still return the other shop.
  const hits = bundle.receipt.returned;
  assert.equal(hits.length, 1);
  const [{ objectId, start, end }] = hits;
  const object = openKnowledgeImageV5(bytes).getObject(objectId);
  assert.equal(object.kind, 'chunk');
  assert.equal(start, 0);
  assert.equal(end, object.bytes.length);
  const text = new TextDecoder().decode(object.bytes);
  const card = JSON.parse(text.match(/^Schedule (.+)$/m)[1]);
  assert.equal(card.shop, shop, 'receipt is for a different shop');
  return card;
}

function positive(value) {
  assert.ok(
    Number.isSafeInteger(value) && value > 0,
    'expected a positive safe integer'
  );
  return BigInt(value);
}

// BigInt division truncates toward zero. Add half a unit with the same sign.
function round(n, divisor) {
  return (n + (n < 0n ? -1n : 1n) * (divisor / 2n)) / divisor;
}

export function payout(card, batch, rule) {
  const scale = positive(card.centsPerDollar);
  const fee = positive(card.feeFen);
  const spot = positive(batch.quote);
  assert.ok(Array.isArray(batch.rows) && batch.rows.length > 0, 'empty batch');
  let total = 0n;
  let fees = 0n;
  for (const row of batch.rows) {
    assert.ok(Array.isArray(row));
    const [cents, original] = row;
    assert.ok(Number.isSafeInteger(cents) && cents !== 0, 'invalid cents');
    const refund = cents < 0;
    assert.equal(row.length, refund ? 2 : 1, 'unexpected row shape');
    const booked = refund ? positive(original) : spot;
    const amount = BigInt(cents) * (rule.originalQuote ? booked : spot);
    total += rule.roundRows ? round(amount, scale) : amount;
    fees += refund ? (rule.returnFee ? -fee : 0n) : fee;
  }
  return (rule.roundRows ? total : round(total, scale)) - fees;
}

const rules = Array.from({ length: 8 }, (_, i) => ({
  originalQuote: Boolean(i & 4),
  roundRows: Boolean(i & 2),
  returnFee: Boolean(i & 1),
}));

export function plan(card, { history, available, pending }) {
  assert.ok(Array.isArray(history) && Array.isArray(available));
  const candidates = rules.filter((rule) =>
    history.every((batch) => {
      assert.ok(Number.isSafeInteger(batch.observedFen), 'invalid observation');
      return payout(card, batch, rule) === BigInt(batch.observedFen);
    })
  );
  if (!candidates.length) return { status: 'conflict' };
  const predictions = candidates.map((rule) => payout(card, pending, rule));
  const amounts = [...new Set(predictions)].map(String);
  if (amounts.length === 1) {
    return { status: 'determined', fen: amounts[0], candidates };
  }

  // At most 8 choose 2 = 28 bits. Equal future payouts need no separation.
  const pairs = [];
  for (let i = 0; i < predictions.length; i++) {
    for (let j = 0; j < i; j++) {
      if (predictions[i] !== predictions[j]) pairs.push([i, j]);
    }
  }
  const all = (1 << pairs.length) - 1;
  const best = new Map([[0, { cost: 0n, ids: [] }]]);
  const seen = new Set();
  // Visit in reverse so an exact tie favors the earlier input position.
  for (const batch of [...available].reverse()) {
    const { id } = batch;
    assert.ok(
      typeof id === 'string' && id.trim() && !seen.has(id),
      'invalid or duplicate id'
    );
    seen.add(id);
    assert.ok(
      !Object.hasOwn(batch, 'observedFen'),
      'put observations in history'
    );
    const price = positive(batch.cost);
    const nets = candidates.map((rule) => payout(card, batch, rule));
    const cover = pairs.reduce(
      (mask, [i, j], bit) => (nets[i] === nets[j] ? mask : mask | (1 << bit)),
      0
    );
    if (!cover) continue;
    for (const [mask, prev] of [...best]) {
      const next = mask | cover;
      const cost = prev.cost + price;
      const old = best.get(next);
      if (
        !old ||
        cost < old.cost ||
        (cost === old.cost && prev.ids.length + 1 <= old.ids.length)
      ) {
        best.set(next, { cost, ids: [id, ...prev.ids] });
      }
    }
  }
  const answer = best.get(all);
  if (!answer) return { status: 'ambiguous', amounts };
  return {
    status: 'request',
    amounts,
    ids: answer.ids,
    cost: String(answer.cost),
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const local = (name) => new URL(name, import.meta.url);
  const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const input = json(process.argv[2] ?? local('example.json'));
  const receipt = json(process.argv[3] ?? local('cedarshop.json'));
  const card = schedule(readFileSync(local('files.v5')), receipt, input.shop);
  console.log(JSON.stringify(plan(card, input), null, 2));
}
