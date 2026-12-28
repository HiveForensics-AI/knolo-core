---
name: printing-numbers
description: How numbers turn into text in JavaScript, including exponent notation, JSON, negative zero and locale separators, and how to print them without changing them.
---

# printing-numbers

The last step is where a correct number can still be reported wrongly. The
default text for a number depends on its size, the format you ask for decides
whether you get a string back, and the locale decides the separators.

## What goes wrong

Very large and very small numbers switch to exponent notation:

```js
String(1e21) // '1e+21'
String(1e-7) // '1e-7'
String(0.000001) // '0.000001'
String(123456789012345680000) // '123456789012345680000'
```

`toFixed` and `toPrecision` return strings, not numbers, and they round.
`toFixed` also gives up on values from 1e21 up and returns exponent text:

```js
typeof (0.5).toFixed(1) // 'string'
(123.456).toPrecision(4) // '123.5'
(0).toFixed(2) // '0.00'
(-0).toFixed(1) // '0.0'
(1e21).toFixed(2) // '1e+21'
```

JSON has no `NaN`, `Infinity` or negative zero. They are rewritten or lost:

```js
JSON.stringify(NaN) // 'null'
JSON.stringify(Infinity) // 'null'
JSON.stringify(-0) // '0'
JSON.stringify({ x: NaN }) // '{"x":null}'
```

Locales change the separators, and separators can change the meaning of the
text. The same value reads differently to a person and to a parser:

```js
new Intl.NumberFormat('de-DE').format(1234.5) // '1.234,5'
new Intl.NumberFormat('en-IN').format(1234567.891) // '12,34,567.891'
new Intl.NumberFormat('en-US').format(1234567.891) // '1,234,567.891'
```

## Do this instead

Keep a number as a number until the last moment, and format with the locale
the reader uses. Never feed a formatted string back into arithmetic.

```js
Number((0.1 + 0.2).toFixed(2)) // 0.3
Number('1.234,5') // NaN
```

Send machine-to-machine values as plain strings of digits, or as numbers that
are known to be finite and inside the safe range.

```js
Number.isFinite(1e21) // true
Number.isSafeInteger(1e21) // false
```

## Rules for an agent

- Format for people with `Intl.NumberFormat` and the reader's locale. Do not
  build separators by hand.
- Never parse a number you formatted for display. Keep the original value.
- Check `Number.isFinite` before serialising to JSON, since `NaN` and
  `Infinity` become `null`.
- When quoting a number from a source, quote its text exactly. Do not
  re-print it through arithmetic.
