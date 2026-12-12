// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileQuantity } from './quantity.mjs';

test('箱とばら個数の合計を個建ての納品数量と照合する', () => {
  assert.deepEqual(reconcileQuantity({
    ordered: { quantity: '２箱　＋ ３個', unitsPerCase: '１２' },
    received: { quantity: '27個' },
  }), { status: 'matched', orderedUnits: '27', receivedUnits: '27', difference: '0' });
});

test('注文と納品に各明細の入数を適用し不足を返す', () => {
  assert.deepEqual(reconcileQuantity({
    ordered: { quantity: '2箱', unitsPerCase: 12 },
    received: { quantity: '2箱', unitsPerCase: 10 },
  }), { status: 'short', orderedUnits: '24', receivedUnits: '20', difference: '-4' });
});

test('納品の余りを正の差分で表す', () => {
  assert.deepEqual(reconcileQuantity({
    ordered: { quantity: '2個' },
    received: { quantity: '1箱+2個', unitsPerCase: 3 },
  }), { status: 'over', orderedUnits: '2', receivedUnits: '5', difference: '3' });
});

test('明示された0個を欠損と区別する', () => {
  const ordered = { quantity: '0個' };
  assert.deepEqual(reconcileQuantity({ ordered, received: { quantity: '0個' } }), {
    status: 'matched', orderedUnits: '0', receivedUnits: '0', difference: '0',
  });
  assert.deepEqual(reconcileQuantity({ ordered, received: { quantity: '' } }), {
    status: 'review', side: 'received', reason: 'invalid_quantity',
  });
});

test('箱がある明細で入数が未確定なら差分を出さない', () => {
  const ordered = { quantity: '12個' };
  for (const unitsPerCase of [undefined, null, '　']) {
    assert.deepEqual(reconcileQuantity({ ordered, received: { quantity: '1箱', unitsPerCase } }), {
      status: 'review', side: 'received', reason: 'missing_units_per_case',
    });
  }
});

test('0、負数、小数、単位付き文字列、精度を失う数値の入数を拒む', () => {
  for (const unitsPerCase of [0, -2, 1.5, '0', '12個', '1e2', 9007199254740992]) {
    assert.deepEqual(reconcileQuantity({ ordered: { quantity: '1箱', unitsPerCase } }), {
      status: 'review', side: 'ordered', reason: 'invalid_units_per_case',
    });
  }
});

test('未対応の単位や曖昧な数量を要確認にする', () => {
  for (const quantity of ['2', '1ケース', '1箱3個', '半箱', '-1個', '1.5個', '1,200個', '1箱\n+2個', 12]) {
    assert.deepEqual(reconcileQuantity({ ordered: { quantity } }), {
      status: 'review', side: 'ordered', reason: 'invalid_quantity',
    });
  }
});

test('安全な整数範囲を超える個数も丸めずに照合する', () => {
  assert.deepEqual(reconcileQuantity({
    ordered: { quantity: '2箱', unitsPerCase: '9007199254740993' },
    received: { quantity: '18014398509481985個' },
  }), {
    status: 'short', orderedUnits: '18014398509481986', receivedUnits: '18014398509481985', difference: '-1',
  });
});
