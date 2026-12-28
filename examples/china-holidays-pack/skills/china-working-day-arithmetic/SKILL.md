# China Working-Day Arithmetic for SLAs and Deadlines

## Why weekday math fails

"Five business days" computed as Monday-to-Friday is wrong for mainland
China in both directions: it counts Spring Festival weekdays as working
days, and it misses make-up workday Saturdays and Sundays (调休补班) that
really are working days. Around Spring Festival 2026 the error is large:
2026-02-14 to 2026-02-28 contains only 6 China working days in 15 calendar
days (make-up Saturdays 02-14 and 02-28, plus 02-24 to 02-27), while naive
weekday counting gives 10.

## Definitions

- Working day: an ordinary weekday outside a holiday break, **or** a
  make-up workday weekend day.
- Non-working day: a public holiday, or an ordinary weekend day that was
  not swapped.
- Adding N working days: step one calendar day at a time and count only
  working days; the start date itself is not counted. State this
  convention explicitly in contracts and SLA text, because "within 3
  working days of Friday" is ambiguous without it.

## Worked examples (2026, notice 国办发明电〔2025〕7号)

- Friday 2026-02-13 plus 1 working day = Saturday 2026-02-14, because that
  Saturday is a make-up workday for Spring Festival.
- Friday 2026-02-13 plus 2 working days = Tuesday 2026-02-24, because
  2026-02-15 to 2026-02-23 is the 9-day Spring Festival break.
- Tuesday 2026-02-24 minus 1 working day = Saturday 2026-02-14.
- Thursday 2026-12-31 plus 1 working day = Monday 2027-01-04, because
  2027-01-01 to 2027-01-03 is the New Year break.
- A payment due "5 working days after 2026-09-30" lands on 2026-10-13:
  10-01 to 10-07 is Golden Week, 10-08 and 10-09 work, Saturday 10-10 is a
  make-up workday, 10-11 is a Sunday, then 10-12 and 10-13 complete the
  five working days.

## Checklist for agents computing China deadlines

1. Classify every date in the range; never assume weekends are off or
   weekdays are on.
2. Check both ends of a long break for make-up workdays: the swapped day
   can fall before the break, after it, or both (Spring Festival 2026 has
   one on each side).
3. Cross-year ranges need both years' notices; a range reaching into an
   unannounced year cannot be computed exactly. Say that instead of
   silently using weekday rules for the unknown part.
4. Convert timestamps to Asia/Shanghai (UTC+8, no DST) before taking the
   calendar date. A UTC evening timestamp is already the next China date.
5. Bank and payment cut-offs are a separate layer: a make-up workday is a
   bank working day, but interbank and cross-border settlement may still
   be limited on swapped days. Flag this for payment deadlines.
6. Courier and customs operations often run reduced service during Spring
   Festival and Golden Week even on nominal working days at the edges.
   Treat the official calendar as the legal schedule, not a capacity
   guarantee.

## Reference implementation

`calendar.mjs` in this pack implements `checkDate`, `listHolidays`,
`countWorkingDays`, `addWorkingDays` and `nextHoliday` for 2025-2027 with
no dependencies, and `calendar.test.mjs` pins the examples above as tests.
