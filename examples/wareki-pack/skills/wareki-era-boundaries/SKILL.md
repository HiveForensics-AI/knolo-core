---
name: wareki-era-boundaries
description: Gregorian date boundaries used by the modern Japanese era date converter, plus the Meiji proclamation date.
---

# Wareki era boundaries (eraboundary note)

Use this note when converting a Japanese era date (wareki, 和暦) to or from a
Gregorian date. Year 1 of an era is called gannen (元年). The converter
supports Gregorian dates from 1873-01-01, the first day of Meiji 6.

- Meiji (明治, M) covers 1873-01-01 through 1912-07-29 in this converter.
- Taisho (大正, T) covers 1912-07-30 through 1926-12-24.
- Showa (昭和, S) covers 1926-12-25 through 1989-01-07.
- Heisei (平成, H) covers 1989-01-08 through 2019-04-30.
- Reiwa (令和, R) starts on 2019-05-01. The converter assumes it continues
  through the four-digit ISO year 9999.

Add the era's offset to its year to obtain the Gregorian year. The offsets
are 1867 for Meiji, 1911 for Taisho, 1925 for Showa, 1988 for Heisei and
2018 for Reiwa. Check the month and day against the era's bounds as well.
The converter assigns each transition day to the new era. Official gazette
issues dated 1912-07-30 use both Meiji 45 and Taisho 1. Issues dated
1926-12-25 use both Taisho 15 and Showa 1. Preserve the original label
when transcribing historical records.

The Meiji proclamation renamed the whole lunisolar year Keio 4 to Meiji 1.
The era change was proclaimed on Keio 4, month 9, day 8 of the lunisolar
calendar, which corresponds to 1868-10-23 in the Gregorian calendar. Use a
lunisolar table for Japanese dates before 1873-01-01.

Showa 64 covered the first seven days of 1989. Showa 1 covered the
last seven days of 1926 under the converter's date convention.

See the [Meiji proclamation](https://www.archives.go.jp/ayumi/kobetsu/m01_1868_04.html),
[calendar reform](https://www.ndl.go.jp/koyomi/chapter1/s2.html),
[gazette dates](https://www.stat.go.jp/library/pdf/pcolumn14.pdf#page=3),
and [era decrees](https://eco.mtk.nao.ac.jp/koyomi/wiki/CEF2BBCB2FB8B5B9E6.html).
