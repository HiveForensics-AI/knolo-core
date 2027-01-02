# BYMONTHDAY Silent Skipping and BYSETPOS Month-End Patterns

## Hazard

Under RFC 5545 Section 3.3.10, recurrence rules that name a calendar day absent
from a shorter month MUST silently skip that month rather than clamping to
the month's last day:

- `FREQ=MONTHLY;BYMONTHDAY=31` generates only 7 occurrences per year
  (January, March, May, July, August, October, December), skipping February,
  April, June, September, and November completely.
- `FREQ=MONTHLY;BYMONTHDAY=29` or `BYMONTHDAY=30` silently skips February in
  common years (and `BYMONTHDAY=30` skips February even in leap years).
- `FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29` skips non-leap years, including an
  8-year gap across century non-leap years such as `2100`.

Billing jobs, SLA reviews, and contract reminders built with `BYMONTHDAY=31` or
`DTSTART` on the 31st without an explicit negative day or `BYSETPOS` silently
miss 5 months of every year.

## Checklist

1. For "last calendar day of every month," emit `FREQ=MONTHLY;BYMONTHDAY=-1`
   instead of `BYMONTHDAY=31`. That produces all 12 month-ends (`Jan 31`,
   `Feb 28/29`, `Mar 31`, `Apr 30`, ..., `Dec 31`).
2. For "last business day of every month," emit
   `FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1` so weekends roll back to the
   final Friday.
3. For "30th or last day if shorter" (clamped month-day), combine
   `BYMONTHDAY=28,29,30;BYSETPOS=-1`: RFC 5545 selects the last valid candidate
   day in each month (`28` or `29` in February, `30` in all other months).
4. Treat `BYMONTHDAY` values `+/-29`, `+/-30`, or `+/-31` without sufficient
   `BYSETPOS` coverage as a lint warning unless skipping short months is
   explicitly intended and tested.
