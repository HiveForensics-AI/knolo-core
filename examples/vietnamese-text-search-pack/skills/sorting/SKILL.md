---
name: sorting
description: Default JavaScript sorting misorders Vietnamese words because it compares code units. Read before showing sorted Vietnamese lists.
---

# Sorting Vietnamese

## Hazard

`Array.prototype.sort` compares UTF-16 code units, so `đa` lands after `e` and
`a` with marks is scattered after the plain Latin letters.

## Checklist

1. Sort with `new Intl.Collator('vi').compare`.
2. Make sure the runtime ships full ICU data, or the locale falls back silently.
3. Do not use the folded search key as the sort key; it loses the letter order.
