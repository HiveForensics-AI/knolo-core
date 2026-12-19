// SPDX-License-Identifier: Apache-2.0

const quantityPattern = /^(?:([0-9]+)箱(?:[ \u3000]*\+[ \u3000]*([0-9]+)個)?|([0-9]+)個)$/u;

function digitsAndPlus(value) {
  return value.trim().replace(/[０-９＋]/gu, (character) =>
    String.fromCharCode(character.charCodeAt(0) - 0xfee0));
}

function readUnitsPerCase(value) {
  if (value == null || (typeof value === 'string' && value.trim() === '')) {
    return { reason: 'missing_units_per_case' };
  }
  const digits = typeof value === 'string' ? digitsAndPlus(value) : value;
  const isInteger = typeof digits === 'string' ? /^[0-9]+$/u.test(digits) : Number.isSafeInteger(digits);
  if (!isInteger || BigInt(digits) <= 0n) return { reason: 'invalid_units_per_case' };
  return { units: BigInt(digits) };
}

function countPieces(entry) {
  const quantity = entry?.quantity;
  const match = typeof quantity === 'string' && quantityPattern.exec(digitsAndPlus(quantity));
  if (!match) return { reason: 'invalid_quantity' };
  const [, cases, loosePieces, pieces] = match;
  if (cases === undefined) return { units: BigInt(pieces) };

  const pack = readUnitsPerCase(entry.unitsPerCase);
  if (pack.reason) return pack;
  return { units: BigInt(cases) * pack.units + BigInt(loosePieces ?? '0') };
}

/** 同一品目について、注文行と納品行を各時点の入数で基準個数に換算する。 */
export function reconcileQuantity({ ordered, received } = {}) {
  const order = countPieces(ordered);
  if (order.reason) return { status: 'review', side: 'ordered', reason: order.reason };
  const delivery = countPieces(received);
  if (delivery.reason) return { status: 'review', side: 'received', reason: delivery.reason };

  const difference = delivery.units - order.units;
  let status = 'matched';
  if (difference < 0n) status = 'short';
  if (difference > 0n) status = 'over';
  return {
    status,
    orderedUnits: order.units.toString(),
    receivedUnits: delivery.units.toString(),
    difference: difference.toString(),
  };
}
