---
name: locale-invariant-serialization
description: Prevent silent decimal-separator corruption when parsing or formatting strategy parameters, prices, and configs across OS locales.
---

# Locale-Invariant Numeric Serialization

Trading configs, JSON strategy parameters, and CSV market bars serialize
numbers with `.` as the decimal separator. On systems configured with European
or Vietnamese regional settings where `,` is the decimal separator, calling
locale-sensitive parsers silently multiplies prices by 100 or fails outright.

## Rules

1. Pass an invariant culture or locale (`CultureInfo.InvariantCulture` in .NET,
   POSIX/ASCII parsing in C/C++, `JSON.parse` / explicit dot-decimal parsers in
   JS/TS) at every boundary that converts strings to or from numeric values:
   strategy parameters, CLI flags, CSV importers, report exporters, and REST
   payloads.
2. Never use default `ToString()`, `TryParse()`, or `strtod()` under an unknown
   process locale for financial values or timestamps. Format timestamps strictly
   in UTC ISO-8601 (`YYYY-MM-DDTHH:mm:ssZ`).
3. Validate that parsed parameter strings do not contain unexpected thousands
   separators, leading/trailing whitespace, `NaN`, or `Infinity` before
   constructing indicator or order objects.

## Regression Test Pattern

Write a unit test that temporarily runs the parser under a comma-decimal locale
(for example `fr-FR` or `de-DE`), parses `"0.025"` and `"100000.50"`, restores
the original locale in a `finally` block, and asserts exact numeric equality
(`0.025`, `100000.50`) and dot-decimal formatted output.
