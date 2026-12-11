---
name: rounding-surprises
description: Where Math.round and toFixed disagree with school rounding, and how to pick a rounding rule on purpose.
---

# rounding-surprises

"Round to two decimals" is not one operation in JavaScript. `Math.round` and
`toFixed` use different rules on halves, and both are affected by the float
error described in `money-and-floats`.

## What goes wrong

```js
Math.round(2.5) // 3
Math.round(-2.5) // -2
Math.round(-0.5) // -0
(2.5).toFixed(0) // '3'
(-2.5).toFixed(0) // '-3'
(1.005).toFixed(2) // '1.00'
(1.45).toFixed(1) // '1.4'
Math.round(1.005 * 100) / 100 // 1
```

`Math.round` sends a half toward positive infinity, so -2.5 becomes -2 but 2.5
becomes 3. `toFixed` sends a half away from zero, so it gives -3 for -2.5. And
`(1.005).toFixed(2)` is `'1.00'` because 1.005 is stored a hair below 1.005,
so it is not a half at all. `(1.45).toFixed(1)` is `'1.4'` for the same reason.

`Math.round(-0.5)` is negative zero. It prints as `0` almost everywhere, but
it is a different value:

```js
String(-0) // '0'
Object.is(-0, 0) // false
1 / -0 // -Infinity
```

## Do this instead

State the rule, then write it down once.

```js
Math.floor(-2.5) // -3
Math.trunc(-2.5) // -2
Math.ceil(-2.5) // -2
((n) => Math.sign(n) * Math.round(Math.abs(n)))(-2.5) // -3
((n) => Math.sign(n) * Math.round(Math.abs(n)))(2.5) // 3
```

For banker's rounding (halves go to the even neighbour):

```js
((n) => { const f = Math.floor(n); return n - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(n); })(2.5) // 2
((n) => { const f = Math.floor(n); return n - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(n); })(3.5) // 4
((n) => { const f = Math.floor(n); return n - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(n); })(-2.5) // -2
```

To round a decimal that was typed by a person, nudge it past the stored error
first, or work in integer units.

```js
Math.round((1.005 + Number.EPSILON) * 100) / 100 // 1.01
Math.round(1005 / 10) // 101
```

## Rules for an agent

- Say which rule you used (half up, half away from zero, half to even) in the answer.
- Do not use `toFixed` as a rounding function for money. It returns a string
  and rounds the stored float, not the number that was typed.
- Round once, after all arithmetic, never between steps.
