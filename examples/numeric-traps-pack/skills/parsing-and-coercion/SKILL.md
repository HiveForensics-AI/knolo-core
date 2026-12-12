---
name: parsing-and-coercion
description: How Number, parseInt, parseFloat and implicit coercion turn text and empty values into numbers, and which inputs silently become 0 or NaN.
---

# parsing-and-coercion

Reading a number out of text is where most silent errors enter. `Number` is
strict about junk but treats blank input as zero. `parseInt` and `parseFloat`
read as far as they can and stop. Neither tells you when it gave up.

## What goes wrong

Blank values and `null` become zero. Only `undefined` becomes `NaN`:

```js
Number('') // 0
Number('   ') // 0
Number(null) // 0
Number(undefined) // NaN
Number([]) // 0
```

Junk is rejected by `Number` but half-accepted by the parsers:

```js
Number('12px') // NaN
parseInt('12px') // 12
parseFloat('3.14.15') // 3.14
parseInt('1e3') // 1
parseFloat('1e3') // 1000
Number('1,000') // NaN
parseInt('1,000') // 1
```

`0x` and `0b` prefixes change the base. A leading zero does not mean octal:

```js
Number('0x1f') // 31
Number('0b101') // 5
parseInt('0x1f') // 31
parseInt('08') // 8
```

`+` joins text but `-` does arithmetic, and the default `sort` compares text:

```js
'5' + 2 // '52'
'5' - 2 // 3
[10, 9, 1].sort() // [ 1, 10, 9 ]
[10, 9, 1].sort((a, b) => a - b) // [ 1, 9, 10 ]
```

## Do this instead

Reject empty input yourself, then use `Number` and check the result.

```js
Number.isNaN(Number('12px')) // true
Number.isFinite(Number('1e999')) // false
Number.isInteger(Number('42')) // true
```

Never use the global `isNaN`: it coerces its argument first, so text counts
as "not a number" even when it was never a number to begin with.

```js
isNaN('abc') // true
Number.isNaN('abc') // false
NaN === NaN // false
Object.is(NaN, NaN) // true
```

## Rules for an agent

- A field that is empty is not zero. Test for empty before converting.
- Prefer `Number(text)` plus `Number.isNaN` over `parseInt` for user input.
- Always pass a comparator to `sort` when sorting numbers.
- Thousands separators and decimal commas are not understood. Strip or parse
  them for the locale you were given.
