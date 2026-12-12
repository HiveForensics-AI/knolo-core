---
name: foodservice-costing
description: Cost one portion of a foodservice ingredient from a supplier pack, compare two packs fairly, and say which numbers are missing before quoting a price.
---

# Foodservice yield and pack-size costing

Use this when the question is what an ingredient costs per portion, which of two
supplier packs is cheaper, or how many servings a case will give. Restaurant
purchasing asks this every week, and the answers go wrong in the same few ways:
gross weight is divided as if it were edible, a case price is compared against
another case price with a different pack size, and a thaw or drain loss is
dropped between steps.

One number settles most of these questions: **won per 100 g of edible
ingredient**. Produce it, show the divisor, and the comparison is checkable.

## Rules

1. Convert every pack to edible grams first. Edible grams are pack weight after
   the losses that belong to the ingredient: glaze on frozen shrimp, thaw loss
   on frozen meat, drain weight on canned or brined goods, trim on whole fish,
   peel and shell on shellfish.
2. Never divide a case price by the gross pack weight when a yield figure is
   available. If no yield figure is available, state the assumption you used and
   mark the answer as provisional. Do not present an assumed yield as measured.
3. Compare per portion or per 100 g, never per case. Two cases of the same
   ingredient at 10 kg and 12 kg are not comparable until both are divided by
   edible weight.
4. Do not convert volume to weight without a density. 18 L of frying oil is not
   18 kg. When only one side of the conversion is known, say so and stop.
5. Carry unit costs to one decimal place in won and round money only at the end.
   Rounding each step moves a per-portion figure by a few won, which is enough to
   flip a close supplier choice.
6. Keep value added tax outside the comparison. Compare supply value with supply
   value, or VAT-included with VAT-included. Adding 10 percent to a figure that
   already includes VAT overstates it.
7. Price does not carry grade, origin or freshness. Do not infer any of them from
   a lower unit price.

## Procedure

1. Write down the pack: price, gross weight, and the unit the supplier quotes in.
2. List the losses with a figure for each. Multiply the factors, do not add them.
   A 20 percent glaze and a 35 percent peel loss leave 80 percent times 65
   percent, which is 52 percent, not 45 percent.
3. Divide the pack price by edible grams, then multiply by 100 for won per 100 g.
4. Multiply by the portion size in edible grams for cost per portion.
5. Report the largest loss and its source. If it is an assumption, say so in the
   same sentence as the number.

Worked arithmetic is in the sections below. Every figure here is synthetic and
is meant to be recomputed, not quoted.

## Worked examples

### 1. One case, one loss

Frozen chicken thigh, boneless, 10 kg case at 89,000 won, thaw loss 8 percent,
portion 120 g.

Edible grams: 10,000 x (1 - 0.08) = 9,200 g.
Cost per 100 g: 89,000 / (9,200 / 100) = 967.4 won.
Cost per portion: 89,000 / 9,200 x 120 = 1,160.9 won, so 1,161 won.

Saying "8,900 won per kg" here describes the case, not the food. The edible
kilogram costs 9,674 won.

### 2. Two packs that look the wrong way round

Supplier A: 10 kg at 89,000 won, yield 92 percent.
Supplier B: 12 kg at 104,000 won, yield 85 percent.

Per gross kilogram, B is cheaper: 8,667 won against 8,900 won. Per edible
kilogram, A wins:

A: 89,000 / 9,200 x 100 = 967.4 won per 100 g.
B: 104,000 / 10,200 x 100 = 1,019.6 won per 100 g.

On 200 portions of 120 g the difference is 200 x (1,019.6 - 967.4) x 1.2, which
is 12,532 won. Report both lines: the gross comparison is what the invoice shows,
the edible comparison is what the kitchen pays.

### 3. Volume, density and a pack unit

Frying oil, 18 L (one mal), 52,000 won, density 0.91 kg per L.

Weight: 18 x 0.91 = 16.38 kg.
Cost per 100 g: 52,000 / 16,380 x 100 = 317.5 won.

If the supplier also quotes a 20 L drum, convert it the same way before
comparing. Comparing 18 L with 20 L by price alone is comparing two different
amounts of food.

### 4. Two losses that multiply

Frozen peeled shrimp, 5 kg box at 62,000 won, glaze 20 percent of pack weight,
peel loss 35 percent of the glazed weight, portion 40 g.

Edible grams: 5,000 x 0.80 x 0.65 = 2,600 g.
Cost per 100 g: 62,000 / 26 = 2,384.6 won.
Cost per portion: 62,000 / 2,600 x 40 = 953.8 won, so 954 won.

Adding the two losses (55 percent) would have left 2,250 g and overstated the
portion cost by about 90 won. Losses apply in sequence.

### 5. Quoting a menu line upward

Same chicken as example 1, portion 120 g, plus 180 won of other ingredients and
packaging, target food cost 30 percent of menu price.

Portion cost: 1,160.9 + 180 = 1,340.9 won.
Supply value at 30 percent: 1,340.9 / 0.30 = 4,469.6 won.
Menu price with 10 percent VAT: 4,469.6 x 1.10 = 4,916.5 won.

Say which of the two figures you are giving. A menu price of 4,917 won includes
VAT; 4,470 won does not.

## When the data is missing

Ask for the three figures that change the answer most, in this order: edible
yield, pack weight in the unit the kitchen measures in, and whether the price
includes VAT. If the answer is needed before those arrive, give the calculation
with the assumption written next to it, and repeat the assumption in the
conclusion. A cost built on an unstated yield is the one that gets quoted to a
customer and then argued about.

Trade units such as geun, gwan, doe and jeop are not standard measures. They
vary by product and by region, so take the gram figure from the supplier rather
than converting from the unit name. [pack sizes](pack-sizes.md) lists common
cases and the number each one needs.
