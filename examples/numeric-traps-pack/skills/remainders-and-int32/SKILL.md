---
name: remainders-and-int32
description: Why % keeps the sign of the dividend, why bitwise operators wrap at 32 bits, and how division by zero behaves.
---

# remainders-and-int32

Two operator families surprise people who expect maths-class behaviour: `%`
is a remainder, not a modulo, and every bitwise operator first squeezes its
operand into 32 bits.

## What goes wrong

The result of `%` takes the sign of the left operand:

```js
5 % 3 // 2
-5 % 3 // -2
5 % -3 // 2
-7 / 2 // -3.5
Math.floor(-7 / 2) // -4
-7 / 2 | 0 // -3
```

Bitwise operators wrap to a signed 32-bit integer:

```js
2 ** 31 | 0 // -2147483648
2 ** 32 | 0 // 0
2 ** 32 + 5 | 0 // 5
2 ** 53 >>> 0 // 0
1 << 31 // -2147483648
1 << 32 // 1
```

Shift counts wrap too: shifting by 32 is shifting by 0. Using `| 0` to "floor" a number therefore works for small positives, rounds
toward zero for negatives and gives nonsense above 2147483647. Division never
throws:

```js
7 / 0 // Infinity
-7 / 0 // -Infinity
0 / 0 // NaN
1 / -0 // -Infinity
```

## Do this instead

For a true modulo that is never negative:

```js
((-5 % 3) + 3) % 3 // 1
```

For flooring, use the named functions. They are exact for the full float range.

```js
Math.floor(2 ** 40 + 0.5) // 1099511627776
Math.trunc(-7 / 2) // -3
```

Guard a divisor yourself and say what you do when it is zero.

```js
Number.isFinite(7 / 0) // false
Number.isFinite(0 / 0) // false
```

## Rules for an agent

- Use `((a % n) + n) % n` when an index or a clock must wrap into `0..n-1`.
- Do not use `| 0`, `>> 0` or `~~` on values that can exceed 2147483647,
  including timestamps in milliseconds.
- Check a divisor before dividing, and check the result with
  `Number.isFinite` when the input is not trusted.
