---
name: wareki-gannen-and-overlap
description: How to format gannen (year 1) and choose the right era for a date in a year that two eras share.
---

# Gannen and shared years (gannenoverlap note)

When a Gregorian year contains an era change, the era depends on the day, not
the year. Convert the full date, never the year alone.

- 1989 maps to Showa 64 for 1 to 7 January and to Heisei 1 from 8 January.
- 2019 maps to Heisei 31 until 30 April and to Reiwa 1 from 1 May.
- 1926 maps to Taisho 15 until 24 December and to Showa 1 from 25 December.
- 1912 maps to Meiji 45 until 29 July and to Taisho 1 from 30 July.

Formatting year 1:

- Japanese prose often writes year 1 as gannen: 令和元年5月1日.
- Machine formats and forms that need digits write 令和1年5月1日 or R1.05.01.
- A parser must accept both 元年 and 1年 and treat them as the same year.

The strict converter rejects an old-era label such as 平成31年5月1日
and suggests the standard label 令和元年5月1日. Japanese government
guidance allows some documents and applications to retain Heisei labels.
Use the relevant document or system rules when processing those records.

Sources: [Cabinet Office guidance](https://www.cao.go.jp/others/soumu/gengou/index.html)
and [registry guidance](https://houmukyoku.moj.go.jp/homu/page7_000026.html).
