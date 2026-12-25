---
name: unicode-form
description: Vietnamese search fails when stored text and query use different Unicode forms (NFC and NFD). Read before indexing or searching Vietnamese text.
---

# Unicode form: NFC and NFD

## Hazard

`Đà Nẵng` can be stored precomposed (NFC) or decomposed (NFD). Both look the
same on screen, but their code points differ, so `===` and substring search
treat them as different text. Knolo V5 `SEARCH` ignores case and compares the
text otherwise as written: an NFD query does not find NFC text, and an NFC query
does not find NFD text.

## Checklist

1. Call `text.normalize('NFC')` on every document before you create a V5 image.
2. Call `query.normalize('NFC')` on every V5 `SEARCH` string.
3. Compare file names and pasted text only after normalizing both sides.
4. Do not rely on the display to tell the two forms apart; check code points.
