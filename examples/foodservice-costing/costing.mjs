#!/usr/bin/env node
// The arithmetic used by the worked examples in
// skills/foodservice-costing/SKILL.md, in one place so the numbers in the
// markdown can be recomputed instead of trusted.
//
// Losses are given as the fraction that survives each step, in the order the
// kitchen meets them: glaze, then thaw, then peel. They multiply.

export function edibleGrams(packGrams, survivors) {
  return survivors.reduce((grams, share) => grams * share, packGrams);
}

export function costPer100g(packPriceKrw, grams) {
  return (packPriceKrw / grams) * 100;
}

export function portionCost(packPriceKrw, grams, portionGrams) {
  return (packPriceKrw / grams) * portionGrams;
}

export function withVat(supplyValueKrw, rate = 0.1) {
  return supplyValueKrw * (1 + rate);
}

export function supplyFromMenuPrice(menuPriceKrw, rate = 0.1) {
  return menuPriceKrw / (1 + rate);
}

export function menuPriceForFoodCost(portionCostKrw, targetFoodCostShare) {
  return portionCostKrw / targetFoodCostShare;
}

export function won(value) {
  return Math.round(value);
}
