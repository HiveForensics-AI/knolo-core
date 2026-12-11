---
name: money-and-floats
description: Why decimal amounts drift in JavaScript numbers, and how to add, compare and split money without losing a cent.
---

# money-and-floats

A JavaScript number is a 64-bit binary float. Most decimal fractions, such as
0.1, 19.99 and 1.005, have no exact binary form, so every operation on them
carries a tiny error. Sometimes it shows and sometimes it does not, which is
what makes it dangerous: the same code passes on one amount and fails on the next.

## What goes wrong

```js
0.1 + 0.2 // 0.30000000000000004
0.1 + 0.2 === 0.3 // false
1.1 + 2.2 // 3.3000000000000003
19.99 * 100 // 1998.9999999999998
0.07 * 100 // 7.000000000000001
Array(10).fill(0.1).reduce((sum, n) => sum + n, 0) // 0.9999999999999999
```

A total can print as `0.30000000000000004` or fail an equality check even
though every input was typed with two decimals.

## Do this instead

Hold money as whole minor units (cents, paise) and convert only when reading
or printing.

```js
Math.round(19.99 * 100) // 1999
Math.round(19.99 * 100) + Math.round(0.01 * 100) // 2000
(1999 + 1) / 100 // 20
```

When you must compare floats, compare with a tolerance, and scale the
tolerance to the size of the numbers. `Number.EPSILON` is only right near 1.

```js
Math.abs(0.1 + 0.2 - 0.3) < Number.EPSILON // true
Math.abs(1000000.1 + 0.2 - 1000000.3) < Number.EPSILON // false
```

Split an amount in integers and hand out the remainder, so the parts add back
to the whole.

```js
Math.floor(10000 / 3) // 3333
10000 % 3 // 1
[3334, 3333, 3333].reduce((sum, n) => sum + n, 0) // 10000
```

## Rules for an agent

- Never add, compare or store currency as a float. Use integer minor units.
- Round once, at the end, with a stated rule (see `rounding-surprises`).
- If fractions of a cent matter, use a decimal library or integers at a finer
  unit, not `toFixed`.
- A receipt or a total that was computed with floats is not wrong by much,
  but it can still fail an exact comparison. Do not use `===` on it.
