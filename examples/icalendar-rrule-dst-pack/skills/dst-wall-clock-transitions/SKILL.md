# DST Wall-Clock Transitions in Recurring Events

## Hazard

RFC 5545 recurrence expansion preserves local wall-clock time in the event's
`TZID` rather than adding fixed 86,400-second UTC intervals. Expanding a
recurring series in UTC causes local meeting times to drift by one hour after
every daylight saving transition. Conversely, expanding in local wall-clock time
hits two transition anomalies twice a year in DST-observing zones:

1. Nonexistent wall-clock times (spring-forward gap): in `America/New_York`,
   clocks jump from `01:59:59 EST` (`UTC-5`) to `03:00:00 EDT` (`UTC-4`) on
   `2026-03-08`, so `2026-03-08T02:30:00` never exists. Silently dropping the
   instance or advancing it by 24 hours violates user expectations unless the
   policy is explicit.
2. Ambiguous wall-clock times (fall-back overlap): in `America/New_York`,
   `2026-11-01T01:30:00` occurs twice: first at `2026-11-01T05:30:00Z` (`EDT`,
   `UTC-4`) and again at `2026-11-01T06:30:00Z` (`EST`, `UTC-5`). Choosing the
   second offset or emitting duplicate instances causes double-booking and
   broken `RECURRENCE-ID` matching.

## Checklist

1. Store recurring `DTSTART` as `(local wall-clock datetime, IANA TZID)` plus
   the `RRULE`. Never collapse a recurring master into a bare UTC epoch plus
   fixed-second stride.
2. On fall-back ambiguous wall times, follow RFC 5545 Section 3.3.5 and resolve
   to the first occurrence (pre-transition offset, e.g. `UTC-4` for
   `2026-11-01 01:30` in `America/New_York`).
3. On spring-forward nonexistent wall times, apply an explicit, documented
   resolution rule: RFC 5545 Section 3.3.5 prescribes shifting forward by the
   gap length using the UTC offset before the gap (for example `03:30 EDT`),
   while Section 3.3.10 states that nonexistent recurrence instances MUST be
   ignored (RFC 5545 Errata 4271 clarifies that DST gaps follow Section 3.3.5
   while invalid calendar dates remain ignored). Pick one policy consistently
   across client and server and record the exact resolved UTC instant in any
   materialized override.
4. Re-materialize future UTC notification schedules whenever the host `tzdata`
   database updates; cached UTC instances go stale when governments change DST
   rules.
