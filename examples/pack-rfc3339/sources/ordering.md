# RFC 3339 — comparison, ordering, and leap seconds

Timestamps are ordered by the instant they name, not by their text. Convert
each value to UTC before comparing: 2026-01-01T09:00:00+07:00 and
2026-01-01T02:00:00Z name the same instant. Lexical string order equals
instant order only when every value is already in UTC (or in the same fixed
offset) and uses the same precision. A leap second is written as the 60th
second, for example 23:59:60Z; only UTC may use it, and parsers that reject
60 must still accept 59. Store timestamps in UTC and format them to a local
offset only for display.
