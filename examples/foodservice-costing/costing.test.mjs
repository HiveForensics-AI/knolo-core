#!/usr/bin/env node
// Recomputes every worked example in skills/foodservice-costing/SKILL.md.
// The numbers in the markdown are the fixture: if a rule changes, this test
// fails and the document has to change with it.
//
//   node --test examples/foodservice-costing/costing.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  costPer100g,
  edibleGrams,
  menuPriceForFoodCost,
  portionCost,
  supplyFromMenuPrice,
  withVat,
  won,
} from './costing.mjs';

test('example 1: one case with a thaw loss', () => {
  const grams = edibleGrams(10_000, [1 - 0.08]);
  assert.equal(grams, 9_200);
  assert.equal(costPer100g(89_000, grams).toFixed(1), '967.4');
  assert.equal(won(portionCost(89_000, grams, 120)), 1_161);
});

test('example 2: the cheaper case per kilogram loses per edible kilogram', () => {
  const a = edibleGrams(10_000, [0.92]);
  const b = edibleGrams(12_000, [0.85]);
  assert.equal(costPer100g(89_000, a).toFixed(1), '967.4');
  assert.equal(costPer100g(104_000, b).toFixed(1), '1019.6');
  const gap = 200 * (costPer100g(104_000, b) - costPer100g(89_000, a)) * 1.2;
  assert.equal(won(gap), 12_532);
  // The gross comparison points the other way, which is the trap.
  assert.ok(104_000 / 12 < 89_000 / 10);
});

test('example 3: volume needs a density before it can be costed', () => {
  const grams = edibleGrams(18 * 0.91 * 1_000, [1]);
  assert.equal(Math.round(grams), 16_380);
  assert.equal(costPer100g(52_000, grams).toFixed(1), '317.5');
});

test('example 4: losses multiply instead of adding', () => {
  const grams = edibleGrams(5_000, [1 - 0.2, 1 - 0.35]);
  assert.equal(grams, 2_600);
  assert.equal(costPer100g(62_000, grams).toFixed(1), '2384.6');
  assert.equal(won(portionCost(62_000, grams, 40)), 954);
  const added = edibleGrams(5_000, [1 - 0.55]);
  assert.equal(added, 2_250);
  assert.ok(
    portionCost(62_000, added, 40) - portionCost(62_000, grams, 40) > 85
  );
});

test('example 5: supply value and menu price with VAT stay separate', () => {
  const portion = portionCost(89_000, 9_200, 120) + 180;
  assert.equal(portion.toFixed(1), '1340.9');
  const supply = menuPriceForFoodCost(portion, 0.3);
  assert.equal(supply.toFixed(1), '4469.6');
  assert.equal(won(withVat(supply)), 4_917);
  // Adding 10 percent to an already VAT-included price overstates it.
  assert.ok(supplyFromMenuPrice(withVat(supply)) - supply < 0.001);
});
