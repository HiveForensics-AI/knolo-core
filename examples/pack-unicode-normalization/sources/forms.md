# Unicode normalization (UAX #15) — the four forms

NFD recursively applies canonical decomposition and puts combining marks
in canonical order. NFC then composes eligible pairs. NFKD also uses
compatibility decompositions. NFKC starts from NFKD and composes eligible
pairs. Some decompositions are excluded from composition.

Each cell below is a sequence of Unicode code points in hexadecimal.

| Input | NFC | NFD | NFKC | NFKD |
| --- | --- | --- | --- | --- |
| 00E9 | 00E9 | 0065 0301 | 00E9 | 0065 0301 |
| 212A | 004B | 004B | 004B | 004B |
| FF2B | FF2B | FF2B | 004B | 004B |
| FB01 | FB01 | FB01 | 0066 0069 | 0066 0069 |
| 1100 1161 | AC00 | 1100 1161 | AC00 | 1100 1161 |

The Kelvin sign U+212A has a canonical mapping to Latin capital K.
Fullwidth K and the fi ligature illustrate compatibility mappings.
Hangul syllable composition and decomposition use an algorithm.

Source: [Unicode Standard Annex #15, Normalization Forms](https://www.unicode.org/reports/tr15/).
