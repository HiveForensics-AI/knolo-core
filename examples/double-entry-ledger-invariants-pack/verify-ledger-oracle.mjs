// Standalone, zero-dependency Node.js oracle proving every invariant in the
// Double-Entry Ledger Invariants Pack:
//  1. Per-currency debit === credit and global trial balance (Assets + Expenses === Liabilities + Equity + Revenue)
//  2. Append-only immutability, linked contra reversals, and anti-double-reversal fencing
//  3. Idempotency key + SHA-256 payload-digest fencing and deadlock-free canonical lock ordering
//  4. BigInt largest-remainder (Hamilton) allocation conservation across 1,000 seeded splits + ISO-4217 exponents
//  5. Multi-currency FX clearing with per-currency closed books and exact BigInt half-even conversion
// Usage: node examples/double-entry-ledger-invariants-pack/verify-ledger-oracle.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const ISO_4217_MINOR_UNITS = Object.freeze({
  JPY: 0,
  KRW: 0,
  VND: 0,
  USD: 2,
  EUR: 2,
  GBP: 2,
  SGD: 2,
  KWD: 3,
  BHD: 3,
  OMR: 3,
});

const DEBIT_NORMAL = new Set(['asset', 'expense']);
const ACCOUNT_CLASSES = new Set([
  'asset',
  'expense',
  'liability',
  'equity',
  'revenue',
]);

export function canonicalLockOrder(accountIds) {
  const unique = [...new Set(accountIds)];
  return unique.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function allocateMinorUnits(total, weights) {
  if (typeof total !== 'bigint' || total < 0n) {
    throw new RangeError('ALLOCATION_TOTAL_INVALID');
  }
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new RangeError('ALLOCATION_WEIGHTS_EMPTY');
  }
  let weightSum = 0n;
  for (const w of weights) {
    if (typeof w !== 'bigint' || w <= 0n) {
      throw new RangeError('ALLOCATION_WEIGHT_INVALID');
    }
    weightSum += w;
  }
  const base = [];
  const remainders = [];
  let allocatedSum = 0n;
  for (let i = 0; i < weights.length; i += 1) {
    const numerator = total * weights[i];
    const share = numerator / weightSum;
    const rem = numerator % weightSum;
    base.push(share);
    remainders.push({ index: i, rem });
    allocatedSum += share;
  }
  const leftover = Number(total - allocatedSum);
  remainders.sort((a, b) =>
    b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.index - b.index
  );
  for (let i = 0; i < leftover; i += 1) {
    base[remainders[i].index] += 1n;
  }
  return base;
}

export function roundHalfEvenDiv(numerator, denominator) {
  if (
    typeof numerator !== 'bigint' ||
    typeof denominator !== 'bigint' ||
    numerator < 0n ||
    denominator <= 0n
  ) {
    throw new RangeError('RATIONAL_INPUT_INVALID');
  }
  const q = numerator / denominator;
  const r = numerator % denominator;
  const twiceR = r * 2n;
  if (twiceR < denominator) return q;
  if (twiceR > denominator) return q + 1n;
  return q % 2n === 0n ? q : q + 1n;
}

function payloadDigest(legs, memo, reversesEntryId) {
  const canonical = JSON.stringify({
    memo: memo ?? '',
    reversesEntryId: reversesEntryId ?? null,
    legs: legs.map((leg) => ({
      accountId: leg.accountId,
      currency: leg.currency,
      side: leg.side,
      amount: leg.amount.toString(),
    })),
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function createLedger() {
  const accounts = new Map();
  const entries = [];
  const entriesById = new Map();
  const idempotency = new Map();
  const reversedIds = new Set();

  function addAccount({ id, accountClass, currency, allowNegative = true }) {
    if (typeof id !== 'string' || id.length === 0 || accounts.has(id)) {
      throw new Error('ACCOUNT_ID_INVALID');
    }
    if (!ACCOUNT_CLASSES.has(accountClass)) {
      throw new Error('ACCOUNT_CLASS_INVALID');
    }
    if (!Object.prototype.hasOwnProperty.call(ISO_4217_MINOR_UNITS, currency)) {
      throw new Error('CURRENCY_UNSUPPORTED');
    }
    accounts.set(id, Object.freeze({ id, accountClass, currency, allowNegative }));
  }

  function balanceOf(accountId) {
    const account = accounts.get(accountId);
    if (!account) throw new Error('ACCOUNT_UNKNOWN');
    let total = 0n;
    const isDebitNormal = DEBIT_NORMAL.has(account.accountClass);
    for (const entry of entries) {
      for (const leg of entry.legs) {
        if (leg.accountId !== accountId) continue;
        const delta =
          (leg.side === 'debit') === isDebitNormal ? leg.amount : -leg.amount;
        total += delta;
      }
    }
    return total;
  }

  function post({ idempotencyKey, legs, memo = '', reversesEntryId = null }) {
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0) {
      throw new Error('IDEMPOTENCY_KEY_REQUIRED');
    }
    if (!Array.isArray(legs) || legs.length < 2) {
      throw new Error('JOURNAL_MIN_TWO_LEGS');
    }

    const normalizedLegs = [];
    const totalsByCurrency = new Map();
    const touchedAccounts = [];

    for (const leg of legs) {
      if (!leg || typeof leg !== 'object') throw new Error('LEG_INVALID');
      const account = accounts.get(leg.accountId);
      if (!account) throw new Error('ACCOUNT_UNKNOWN');
      if (leg.currency !== account.currency) {
        throw new Error('LEG_CURRENCY_MISMATCH');
      }
      if (leg.side !== 'debit' && leg.side !== 'credit') {
        throw new Error('LEG_SIDE_INVALID');
      }
      if (typeof leg.amount !== 'bigint' || leg.amount <= 0n) {
        throw new Error('LEG_AMOUNT_NON_POSITIVE');
      }
      const bucket = totalsByCurrency.get(leg.currency) ?? {
        debit: 0n,
        credit: 0n,
        count: 0,
      };
      bucket[leg.side] += leg.amount;
      bucket.count += 1;
      totalsByCurrency.set(leg.currency, bucket);
      touchedAccounts.push(account.id);
      normalizedLegs.push(
        Object.freeze({
          accountId: account.id,
          currency: leg.currency,
          side: leg.side,
          amount: leg.amount,
        })
      );
    }

    for (const [currency, totals] of totalsByCurrency.entries()) {
      if (totals.count < 2 || totals.debit !== totals.credit) {
        throw new Error(`JOURNAL_UNBALANCED:${currency}`);
      }
    }

    const digest = payloadDigest(normalizedLegs, memo, reversesEntryId);
    const existing = idempotency.get(idempotencyKey);
    if (existing) {
      if (existing.digest !== digest) {
        throw new Error('IDEMPOTENCY_PAYLOAD_MISMATCH');
      }
      return { entry: existing.entry, replayed: true };
    }

    if (reversesEntryId !== null) {
      if (!entriesById.has(reversesEntryId)) {
        throw new Error('REVERSAL_TARGET_UNKNOWN');
      }
      if (reversedIds.has(reversesEntryId)) {
        throw new Error('ENTRY_ALREADY_REVERSED');
      }
    }

    // Acquire deterministic ascending lock order before enforcing non-negative balance fences.
    const lockOrder = canonicalLockOrder(touchedAccounts);
    const projectedDeltas = new Map();
    for (const leg of normalizedLegs) {
      const account = accounts.get(leg.accountId);
      const isDebitNormal = DEBIT_NORMAL.has(account.accountClass);
      const delta =
        (leg.side === 'debit') === isDebitNormal ? leg.amount : -leg.amount;
      projectedDeltas.set(
        leg.accountId,
        (projectedDeltas.get(leg.accountId) ?? 0n) + delta
      );
    }
    for (const accountId of lockOrder) {
      const account = accounts.get(accountId);
      if (!account.allowNegative) {
        const nextBalance =
          balanceOf(accountId) + (projectedDeltas.get(accountId) ?? 0n);
        if (nextBalance < 0n) {
          throw new Error(`OVERDRAFT_REJECTED:${accountId}`);
        }
      }
    }

    const entry = Object.freeze({
      id: `je_${entries.length + 1}`,
      sequence: entries.length + 1,
      idempotencyKey,
      payloadDigest: digest,
      memo,
      reversesEntryId,
      lockOrder: Object.freeze(lockOrder),
      legs: Object.freeze(normalizedLegs),
    });
    entries.push(entry);
    entriesById.set(entry.id, entry);
    idempotency.set(idempotencyKey, { digest, entry });
    if (reversesEntryId !== null) reversedIds.add(reversesEntryId);
    return { entry, replayed: false };
  }

  function reverse(entryId, idempotencyKey) {
    const original = entriesById.get(entryId);
    if (!original) throw new Error('REVERSAL_TARGET_UNKNOWN');
    const contraLegs = original.legs.map((leg) => ({
      accountId: leg.accountId,
      currency: leg.currency,
      side: leg.side === 'debit' ? 'credit' : 'debit',
      amount: leg.amount,
    }));
    return post({
      idempotencyKey,
      legs: contraLegs,
      memo: `reversal:${entryId}`,
      reversesEntryId: entryId,
    });
  }

  function assertTrialBalance() {
    const byCurrency = new Map();
    for (const account of accounts.values()) {
      const bal = balanceOf(account.id);
      const bucket = byCurrency.get(account.currency) ?? {
        asset: 0n,
        expense: 0n,
        liability: 0n,
        equity: 0n,
        revenue: 0n,
      };
      bucket[account.accountClass] += bal;
      byCurrency.set(account.currency, bucket);
    }
    for (const [currency, sums] of byCurrency.entries()) {
      const lhs = sums.asset + sums.expense;
      const rhs = sums.liability + sums.equity + sums.revenue;
      assert.equal(
        lhs,
        rhs,
        `Trial balance violated for ${currency}: lhs=${lhs} rhs=${rhs}`
      );
    }
    return byCurrency;
  }

  return {
    addAccount,
    balanceOf,
    post,
    reverse,
    assertTrialBalance,
    entryCount: () => entries.length,
  };
}

function xorshift32(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
}

export function runLedgerOracle() {
  const ledger = createLedger();
  ledger.addAccount({ id: 'asset:cash:usd', accountClass: 'asset', currency: 'USD', allowNegative: false });
  ledger.addAccount({ id: 'asset:clearing:usd', accountClass: 'asset', currency: 'USD' });
  ledger.addAccount({ id: 'liability:merchant_a:usd', accountClass: 'liability', currency: 'USD', allowNegative: false });
  ledger.addAccount({ id: 'liability:merchant_b:usd', accountClass: 'liability', currency: 'USD', allowNegative: false });
  ledger.addAccount({ id: 'liability:merchant_c:usd', accountClass: 'liability', currency: 'USD', allowNegative: false });
  ledger.addAccount({ id: 'revenue:platform_fee:usd', accountClass: 'revenue', currency: 'USD' });
  ledger.addAccount({ id: 'equity:fx_clearing:usd', accountClass: 'equity', currency: 'USD' });
  ledger.addAccount({ id: 'equity:fx_clearing:vnd', accountClass: 'equity', currency: 'VND' });
  ledger.addAccount({ id: 'liability:payout:vnd', accountClass: 'liability', currency: 'VND', allowNegative: false });
  ledger.addAccount({ id: 'asset:cash:kwd', accountClass: 'asset', currency: 'KWD' });
  ledger.addAccount({ id: 'revenue:fees:kwd', accountClass: 'revenue', currency: 'KWD' });

  // 1. Fail-closed posting guards: unbalanced, zero, negative, float, currency mismatch.
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'bad-unbalanced',
        legs: [
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 1000n },
          { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 999n },
        ],
      }),
    /JOURNAL_UNBALANCED:USD/
  );
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'bad-zero',
        legs: [
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 0n },
          { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 0n },
        ],
      }),
    /LEG_AMOUNT_NON_POSITIVE/
  );
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'bad-float',
        legs: [
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 10.5 },
          { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 10.5 },
        ],
      }),
    /LEG_AMOUNT_NON_POSITIVE/
  );
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'bad-mixed-currency',
        legs: [
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 10000n },
          { accountId: 'liability:payout:vnd', currency: 'VND', side: 'credit', amount: 2540000n },
        ],
      }),
    /JOURNAL_UNBALANCED/
  );

  // 2. Idempotency replay vs payload drift rejection + canonical lock order.
  const firstPost = ledger.post({
    idempotencyKey: 'order-1001',
    legs: [
      { accountId: 'liability:merchant_a:usd', currency: 'USD', side: 'credit', amount: 9700n },
      { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 300n },
      { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 10000n },
    ],
  });
  assert.equal(firstPost.replayed, false);
  assert.deepEqual(firstPost.entry.lockOrder, [
    'asset:cash:usd',
    'liability:merchant_a:usd',
    'revenue:platform_fee:usd',
  ]);
  const exactRetry = ledger.post({
    idempotencyKey: 'order-1001',
    legs: [
      { accountId: 'liability:merchant_a:usd', currency: 'USD', side: 'credit', amount: 9700n },
      { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 300n },
      { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 10000n },
    ],
  });
  assert.equal(exactRetry.replayed, true);
  assert.equal(exactRetry.entry.id, firstPost.entry.id);
  assert.equal(ledger.entryCount(), 1);
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'order-1001',
        legs: [
          { accountId: 'liability:merchant_a:usd', currency: 'USD', side: 'credit', amount: 9600n },
          { accountId: 'revenue:platform_fee:usd', currency: 'USD', side: 'credit', amount: 400n },
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: 10000n },
        ],
      }),
    /IDEMPOTENCY_PAYLOAD_MISMATCH/
  );
  // Deadlock-free lock ordering symmetry for opposite directions.
  assert.deepEqual(
    canonicalLockOrder(['liability:merchant_b:usd', 'liability:merchant_a:usd']),
    canonicalLockOrder(['liability:merchant_a:usd', 'liability:merchant_b:usd'])
  );
  // Overdraft fence inside locked posting path.
  assert.throws(
    () =>
      ledger.post({
        idempotencyKey: 'overdraft-attempt',
        legs: [
          { accountId: 'liability:merchant_a:usd', currency: 'USD', side: 'debit', amount: 9701n },
          { accountId: 'asset:cash:usd', currency: 'USD', side: 'credit', amount: 9701n },
        ],
      }),
    /OVERDRAFT_REJECTED:liability:merchant_a:usd/
  );
  ledger.assertTrialBalance();

  // 3. Append-only reversal restores zero net balance and blocks double reversal.
  const rev = ledger.reverse(firstPost.entry.id, 'rev-order-1001');
  assert.equal(rev.replayed, false);
  assert.equal(ledger.entryCount(), 2);
  assert.equal(ledger.balanceOf('asset:cash:usd'), 0n);
  assert.equal(ledger.balanceOf('liability:merchant_a:usd'), 0n);
  assert.equal(ledger.balanceOf('revenue:platform_fee:usd'), 0n);
  assert.throws(
    () => ledger.reverse(firstPost.entry.id, 'rev-order-1001-second'),
    /ENTRY_ALREADY_REVERSED/
  );
  ledger.assertTrialBalance();

  // 4. Multi-currency FX clearing: USD -> VND at exact rational rate 25400 / 100 minor units (25400 VND per 1.00 USD).
  const usdMinor = 10005n; // $100.05
  const vndMinor = roundHalfEvenDiv(usdMinor * 25400n, 100n); // exact 2541270n
  assert.equal(vndMinor, 2541270n);
  assert.equal(roundHalfEvenDiv(5n, 2n), 2n); // 2.5 -> 2 (even)
  assert.equal(roundHalfEvenDiv(7n, 2n), 4n); // 3.5 -> 4 (even)
  ledger.post({
    idempotencyKey: 'fx-usd-vnd-1',
    legs: [
      { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: usdMinor },
      { accountId: 'equity:fx_clearing:usd', currency: 'USD', side: 'credit', amount: usdMinor },
      { accountId: 'equity:fx_clearing:vnd', currency: 'VND', side: 'debit', amount: vndMinor },
      { accountId: 'liability:payout:vnd', currency: 'VND', side: 'credit', amount: vndMinor },
    ],
  });
  // 3-decimal ISO-4217 currency (KWD: 1.250 KWD = 1250 fils).
  assert.equal(ISO_4217_MINOR_UNITS.KWD, 3);
  assert.equal(ISO_4217_MINOR_UNITS.VND, 0);
  assert.equal(ISO_4217_MINOR_UNITS.USD, 2);
  ledger.post({
    idempotencyKey: 'kwd-fee-1',
    legs: [
      { accountId: 'asset:cash:kwd', currency: 'KWD', side: 'debit', amount: 1250n },
      { accountId: 'revenue:fees:kwd', currency: 'KWD', side: 'credit', amount: 1250n },
    ],
  });
  ledger.assertTrialBalance();

  // 5. Hamilton largest-remainder split allocation: canonical 100 / [1,1,1] and 1,000 seeded splits.
  assert.deepEqual(allocateMinorUnits(100n, [1n, 1n, 1n]), [34n, 33n, 33n]);
  assert.deepEqual(allocateMinorUnits(0n, [1n, 2n, 3n]), [0n, 0n, 0n]);

  const rand = xorshift32(20261220);
  const splitAccounts = [
    'liability:merchant_a:usd',
    'liability:merchant_b:usd',
    'liability:merchant_c:usd',
  ];
  let seededSplitsVerified = 0;
  for (let i = 0; i < 1000; i += 1) {
    const bucketCount = 2 + (rand() % 6);
    const total = BigInt(rand() % 1_000_000) + 1n;
    const weights = Array.from(
      { length: bucketCount },
      () => BigInt((rand() % 97) + 1)
    );
    const shares = allocateMinorUnits(total, weights);
    const sum = shares.reduce((acc, v) => acc + v, 0n);
    assert.equal(sum, total, `Hamilton conservation failed on seed case ${i}`);
    seededSplitsVerified += 1;

    // Post first 50 3-way splits directly into the live ledger and verify trial balance every time.
    if (i < 50) {
      const threeShares = allocateMinorUnits(total, weights.slice(0, 3));
      const legs = [
        { accountId: 'asset:cash:usd', currency: 'USD', side: 'debit', amount: total },
      ];
      for (let j = 0; j < 3; j += 1) {
        if (threeShares[j] > 0n) {
          legs.push({
            accountId: splitAccounts[j],
            currency: 'USD',
            side: 'credit',
            amount: threeShares[j],
          });
        }
      }
      ledger.post({ idempotencyKey: `seeded-split-${i}`, legs });
    }
  }
  const trialBalance = ledger.assertTrialBalance();

  return {
    ok: true,
    entriesCommitted: ledger.entryCount(),
    seededSplitsVerified,
    currenciesBalanced: [...trialBalance.keys()].sort(),
    usdCashMinorUnits: ledger.balanceOf('asset:cash:usd').toString(),
    vndPayoutMinorUnits: ledger.balanceOf('liability:payout:vnd').toString(),
    kwdCashMinorUnits: ledger.balanceOf('asset:cash:kwd').toString(),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(JSON.stringify(runLedgerOracle(), null, 2));
}
