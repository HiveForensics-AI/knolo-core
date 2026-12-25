---
name: letter-d
description: The Vietnamese letter Đ does not decompose, so removing diacritics leaves it in place and a query typed without it misses. Read when users search without Vietnamese keyboards.
---

# The letter Đ

## Hazard

`Đ` (U+0110) and `đ` (U+0111) have no Unicode decomposition. The usual recipe,
NFD or NFKD followed by removing combining marks, turns `Đà` into `Đa`, not
`Da`. Knolo's V4 tokenizer strips marks this way, so the term `da` does not
match `Đà`, while `đa` does.

## Checklist

1. After removing marks, replace `đ` with `d` and `Đ` with `D` yourself.
2. Apply the same folding to documents and queries.
3. Keep the original text for display and citations; fold only the search key.
4. Expect folding to merge different words such as `đa` and `da`.
