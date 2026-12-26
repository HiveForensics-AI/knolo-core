# EXDATE and RECURRENCE-ID Identity and Drift Hazards

## Hazard

`EXDATE` (RFC 5545 Section 3.8.5.1) excludes specific generated instances, and
`RECURRENCE-ID` (RFC 5545 Section 3.8.4.4) identifies an overridden single
instance of a recurring `VEVENT` sharing the same `UID`. Four subtle mismatches
silently break cancellations and overrides in production calendars:

1. Value-type mismatch: putting a `VALUE=DATE` `EXDATE` on a `DATE-TIME`
   event (or vice versa) does not match any generated instance, leaving a
   "cancelled" meeting visible in attendees' calendars.
2. Timezone or floating drift: emitting a floating `EXDATE` (no `TZID` and
   no `Z`) against a `TZID`-qualified `DTSTART` fails instant comparison across
   timezones. `EXDATE` and `RECURRENCE-ID` must identify the exact original
   occurrence instant in matching value type (`TZID` or UTC `Z`).
3. Orphaned exceptions after master `DTSTART` edits: changing the master
   event's wall-clock time (e.g. moving a daily standup from `09:00` to `09:30`)
   without remapping existing `EXDATE` and `RECURRENCE-ID` timestamps orphans
   every historical exception so cancelled meetings reappear and moved meetings
   duplicate.
4. `RANGE=THISANDFUTURE` fragility: many calendar clients ignore or
   misapply `RECURRENCE-ID;RANGE=THISANDFUTURE`. Splitting the series by
   truncating the original master's `UNTIL` and creating a new `UID` (or
   explicitly normalizing splits on the server) is far more interoperable.

## Checklist

1. Match every `EXDATE` and `RECURRENCE-ID` value type (`DATE` vs `DATE-TIME`)
   to the master `DTSTART`, and normalize instant equality in UTC for zoned and
   UTC events.
2. When editing a recurring master's `DTSTART` time-of-day or `TZID`, either
   split the series cleanly or rewrite every live `EXDATE` and `RECURRENCE-ID`
   in the same atomic transaction.
3. Verify that `EXDATE` values actually match an expanded occurrence (or warn on
   dangling `EXDATE` entries that suppress nothing).
4. Prefer splitting a series with a bounded `UNTIL` over emitting
   `RANGE=THISANDFUTURE` when interoperating across heterogeneous clients.
