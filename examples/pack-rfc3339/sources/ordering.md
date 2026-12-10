# RFC 3339 — ordering and leap seconds

Compare instants after accounting for their offsets. For example,
2026-01-01T09:00:00+07:00 and 2026-01-01T02:00:00Z name the same instant.
For ordinary string sorting, first use one offset and spell it the same way
throughout. Use the same separator, letter case, and number of fractional
digits. Mixing Z with +00:00 or mixing fractional precision can change the
order even when every timestamp is in UTC.

An inserted leap second uses 60 in the seconds field. The offset changes
the local clock reading, but the insertion occurs at the same instant
worldwide. The standard gives 1990-12-31T23:59:60Z and
1990-12-31T15:59:60-08:00 as two spellings of the same leap second.
Adding a numeric offset can also move the local date into the next day.

Source: [RFC 3339 §§5.1, 5.7, and 5.8](https://www.rfc-editor.org/rfc/rfc3339#section-5.1).
