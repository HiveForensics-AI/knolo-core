# WKST Week-Start Boundaries and Biweekly INTERVAL Drift

## Hazard

RFC 5545 Section 3.3.10 defines the default week start day (`WKST`) as `MO`
(Monday), NOT `SU` (Sunday). Libraries or UI pickers that assume a US
Sunday-first calendar week silently diverge from RFC 5545 whenever
`FREQ=WEEKLY`, `INTERVAL > 1`, and `BYDAY` spans a Sunday/Monday boundary:

Consider `DTSTART` on Monday `2026-01-05` with
`FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO`:

- Under RFC 5545 default `WKST=MO`, week 0 runs Monday `2026-01-05` through
  Sunday `2026-01-11`, so the first four instances are `2026-01-05` (Mon),
  `2026-01-11` (Sun), `2026-01-19` (Mon), and `2026-01-25` (Sun).
- Under `WKST=SU`, week 0 runs Sunday `2026-01-04` through Saturday
  `2026-01-10` (`2026-01-04` is before `DTSTART` and excluded), and week 2 runs
  Sunday `2026-01-18` through Saturday `2026-01-24`, so the first four
  instances are `2026-01-05` (Mon), `2026-01-18` (Sun), `2026-01-19` (Mon), and
  `2026-02-01` (Sun).

Sunday `2026-01-11` occurs under `WKST=MO` and is skipped under `WKST=SU`,
whereas Sunday `2026-01-18` occurs under `WKST=SU` and is skipped under
`WKST=MO`.

## Checklist

1. Always emit `WKST` explicitly (e.g. `WKST=MO` or `WKST=SU`) on any
   `FREQ=WEEKLY` rule with `INTERVAL > 1` across a Sunday boundary (whether
   multiple `BYDAY` entries or a Monday `DTSTART` with `BYDAY=SU`), instead
   of relying on client locale defaults.
2. Anchor week stepping to the week containing `DTSTART` aligned to `WKST`, and
   never discard instances earlier in the same week that fall on or after
   `DTSTART`.
3. Ensure `DTSTART`'s own weekday matches `BYDAY`. Per RFC 5545 Section
   3.8.5.3, a `DTSTART` value that does not match the recurrence rule pattern
   leaves the generated recurrence set undefined across clients.
4. Test biweekly cross-Sunday rules (`INTERVAL=2;BYDAY=SU,MO`) with both
   `WKST=MO` and `WKST=SU` in integration tests.
