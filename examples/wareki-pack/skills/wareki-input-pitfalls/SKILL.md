---
name: wareki-input-pitfalls
description: Input forms that break wareki parsers - full-width digits, era letters, the square Reiwa sign and pre-1873 lunisolar dates.
---

# Wareki input pitfalls (inputpitfall note)

Normalize before parsing:

1. Full-width digits (０-９) appear in typed Japanese text. Map them to ASCII
   digits first. NFKC normalization does this.
2. The single-character era signs ㍾ (Meiji), ㍽ (Taisho), ㍼ (Showa),
   ㍻ (Heisei) and ㋿ (Reiwa, U+32FF, added in Unicode 12.1) expand to the
   two-character names under NFKC. Old fonts may not show ㋿.
3. Era letters M, T, S, H and R are common in forms, for example H31.04.30
   or R1.5.1. Lower-case letters appear too.
4. Separators vary: 年月日, dots, slashes and hyphens.

Range limits:

- Japan used a lunisolar calendar until Meiji 5. The day after Meiji 5,
  12th month, 2nd day was 1873-01-01 (Meiji 6). A plain Gregorian conversion
  of a date before Meiji 6 is wrong. Refuse it or use a lunisolar table.
- Reiwa has no fixed end in this pack. Conversion uses the Reiwa label
  for later dates through the four-digit ISO year 9999. Update the boundary
  data when a new era is announced.
