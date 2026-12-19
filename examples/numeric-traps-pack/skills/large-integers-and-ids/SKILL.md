---
name: large-integers-and-ids
description: Why integers above 2^53 silently change in JavaScript, how JSON ids get corrupted, and how to carry big numbers as strings or BigInt.
---

# large-integers-and-ids

A JavaScript number holds integers exactly only up to 2^53 - 1. Above that,
neighbouring integers collapse onto the same value and nothing warns you. Ids,
counters, timestamps in nanoseconds and version segments can all cross that line.

## What goes wrong

```js
Number.MAX_SAFE_INTEGER // 9007199254740991
2 ** 53 === 2 ** 53 + 1 // true
Number.isSafeInteger(2 ** 53) // false
9007199254740993 // 9007199254740992
Number('9007199254740993') === Number('9007199254740992') // true
JSON.parse('{"id":12345678901234567890}').id // 12345678901234567000
```

The last line is the common one in practice: a 64-bit id from an API is parsed
by `JSON.parse` into a number, loses its low digits, and then points at a
different record. The value is wrong from the moment it is parsed. Printing it
back out does not restore it.

Version strings fail in a related way when someone parses them as decimals:

```js
Number('1.10') > Number('1.9') // false
```

`1.10` is the tenth minor release and `1.9` the ninth, but as numbers they are
1.1 and 1.9.

## Do this instead

Ask the API for ids as strings, or keep them as strings and never do arithmetic
on them. When you need to compare or add, use `BigInt`.

```js
JSON.parse('{"id":"12345678901234567890"}').id // '12345678901234567890'
BigInt('9007199254740993') // 9007199254740993n
BigInt('9007199254740993') > BigInt('9007199254740992') // true
String(2n ** 64n) // '18446744073709551616'
typeof 12345678901234567890n // 'bigint'
```

`BigInt` does not mix with numbers and does not serialise to JSON on its own:

```js
1n + 1 // throws TypeError
JSON.stringify({ n: 1n }) // throws TypeError
```

Compare dotted versions segment by segment, as integers, not as one decimal.

```js
'1.10'.split('.').map(Number) // [ 1, 10 ]
```

## Rules for an agent

- Treat any integer from outside the program above 9007199254740991 as a
  string until proven otherwise.
- Check `Number.isSafeInteger` before doing arithmetic on an id or a count.
- Do not round-trip a large id through `JSON.parse` and `JSON.stringify` and
  expect the same digits back.
- Never parse a version as a single decimal number.
