# UNTIL and COUNT Exclusivity and Value-Type Parity

## Hazard

RFC 5545 Section 3.3.10 enforces strict rules on recurrence termination parts
(`UNTIL` and `COUNT`) that calendar parsers handle inconsistently when violated:

1. Mutual exclusion: `UNTIL` and `COUNT` MUST NOT appear in the same
   `RRULE`. Some parsers silently ignore one part while others reject the entire
   `VEVENT`.
2. Value-type and UTC parity for `UNTIL`:
   - When `DTSTART` is `VALUE=DATE` (all-day), `UNTIL` MUST also be a `DATE`
     value (e.g. `UNTIL=20261231`), never a `DATE-TIME`.
   - When `DTSTART` is a UTC `DATE-TIME` (`Z`) or carries a `TZID` parameter,
     `UNTIL` MUST be specified in UTC ending in `Z` (e.g.
     `UNTIL=20261231T235959Z`). Emitting a local `UNTIL` without `Z` alongside
     a `TZID` `DTSTART` causes clients to interpret `UNTIL` in different zones,
     dropping or adding the final occurrence.
   - When `DTSTART` is a floating local `DATE-TIME` (no `TZID` and no `Z`),
     `UNTIL` MUST also be a floating `DATE-TIME` without `Z`.
3. Inclusive boundary: `UNTIL` is inclusive (`instance <= UNTIL`). Treating
   `UNTIL` as an exclusive upper bound (`< UNTIL`) drops the final occurrence
   when `UNTIL` equals the exact final `DTSTART` instant.

## Checklist

1. Reject or fail closed on any `RRULE` containing both `COUNT` and `UNTIL`.
2. Enforce `COUNT >= 1` (integer) and reject `COUNT=0` or negative values.
3. Validate `UNTIL` format against `DTSTART`: `YYYYMMDD` for `VALUE=DATE`,
   `YYYYMMDDTHHMMSSZ` for zoned or UTC `DATE-TIME`, and `YYYYMMDDTHHMMSS`
   (no `Z`) for floating `DATE-TIME`.
4. Compare materialized instants with inclusive `<=` against `UNTIL`, and convert
   zoned `DTSTART` end-of-day cutoffs to UTC before emitting `UNTIL=...Z`.
