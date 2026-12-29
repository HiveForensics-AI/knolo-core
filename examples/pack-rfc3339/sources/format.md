# RFC 3339 — the date-time format

An RFC 3339 timestamp is a full-date, the letter T (or a space, by mutual
agreement), and a full-time. The full-date is YYYY-MM-DD (year, month,
day). The full-time is HH:MM:SS plus an optional fraction of a second after
a period, plus a time-offset. The time-offset is either the letter Z for
UTC or a sign, two-digit hours, a colon, and two-digit minutes, such as
+07:00. A value without an offset is not a valid RFC 3339 timestamp, because
it does not identify an instant without additional information.

Source: [RFC 3339 §5.6](https://www.rfc-editor.org/rfc/rfc3339#section-5.6).
