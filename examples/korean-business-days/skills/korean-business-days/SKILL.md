# Korean business days

Rules for answering "when is this due?" for work that runs on Korean
business days: reviews, shipping windows, support SLAs, invoice due dates
and public-office filings.

A business day here means a weekday that is not a public holiday under the
Korean public holiday regulation. Saturdays, Sundays and public holidays are
not business days. A delivery or a support queue may still run on a
Saturday, so say which calendar the answer uses.

## Calendar facts that do not change

- Korea uses **Asia/Seoul, UTC+9, with no daylight saving time**. The last
  DST period ended in 1988, so an offset conversion is always +9 hours, in
  every month.
- The week is Monday to Sunday. Saturday and Sunday are not business days.
- A normal office day is about 09:00 to 18:00, with a lunch break around
  12:00 to 13:00. Times in a contract may differ; the calendar rule above
  does not.

## Public holidays

Public holidays are listed in 관공서의 공휴일에 관한 규정 (Presidential Decree
36290, in force from 2026-05-01; Article 2 amended 2026-04-30). Five kinds
matter for arithmetic:

1. Fixed-date holidays: January 1, March 1, May 1 (Labour Day, added in
   2026), May 5, June 6, July 17 (Constitution Day, added in 2026),
   August 15, October 3, October 9, December 25.
2. Lunar holidays whose Gregorian date moves every year: Seollal (the day
   before, the day, and the day after; lunar 12月 last day and 1月 1–2)
   and Chuseok (lunar 8月 14–16).
3. Buddha's Birthday (lunar 4月 8), also a moving date.
4. The election day of a term-expiring national election.
5. Days the government designates ad hoc (임시공휴일), decided by the
   Cabinet and announced in the official gazette.

Never calculate a lunar date yourself and never carry last year's Seollal or
Chuseok date into this year. Read the year's official calendar: the
Astronomy and Space Science Notice (월력요항) published by the Korea
Astronomy and Space Science Institute, or the holiday table of the Ministry
of the Interior and Safety. If you cannot read one, say the answer is
unverified instead of guessing.

## Substitute holidays (대체공휴일)

Article 3 of the same decree. When a holiday in the categories below
overlaps a weekend or another holiday, the **first non-holiday after it**
becomes a substitute holiday:

| Holiday | Overlaps Saturday | Overlaps Sunday | Overlaps another holiday on a weekday |
| --- | --- | --- | --- |
| National holidays (Mar 1, Jul 17, Aug 15, Oct 3, Oct 9) | yes | yes | yes |
| Buddha's Birthday | yes | yes | yes |
| Labour Day (May 1) | yes | yes | yes |
| Children's Day (May 5) | yes | yes | yes |
| Christmas (Dec 25) | yes | yes | yes |
| Seollal (three days) | **no** | yes | yes |
| Chuseok (three days) | **no** | yes | yes |
| January 1, Memorial Day (Jun 6), election day | no | no | no |

Two consequences worth remembering:

- A Seollal or Chuseok run that ends on a Saturday does **not** create a
  substitute holiday.
- If a substitute holiday itself lands on a Saturday, the next non-holiday
  becomes the substitute (Article 3, paragraph 3).

## How to answer a due date

1. Convert the start time to Asia/Seoul if it came from another zone. Add
   nine hours; there is no DST edge to handle.
2. If the start falls on a non-business day, the count starts at the next
   business day unless the contract says otherwise.
3. Count only business days. "Three business days" means three business
   days after the start day, not three calendar days.
4. State the rule you used and the holiday list you relied on. If the date
   is within two weeks of a lunar holiday, or the answer is a payment or
   filing deadline, re-check the official calendar for that year first.

## Worked examples (2026)

2026 has 22 public holiday days: 16 on weekdays, 4 on Saturdays, 2 on
Sundays. The substitute holidays are March 2 (for March 1), May 25 (for
Buddha's Birthday on May 24), August 17 (for August 15) and October 5 (for
October 3).

- **A three-business-day review starting Thursday 2026-12-24.** December 25
  is Christmas, December 26–27 are the weekend. Days one to three are
  December 28, 29 and 30. The review is due **Wednesday 2026-12-30**.
- **A five-business-day quote requested Friday 2026-09-25 (Chuseok).** The
  Chuseok run is September 24–26 (Thursday, Friday, Saturday) and Saturday
  does not add a substitute. The next business day is Monday September 28,
  so the quote is due **Friday 2026-10-02**. October 3 is a Saturday and
  October 5 is the substitute, so a six-day count would skip to October 6.
- **A same-day deadline on 2026-03-02.** March 1 is a Sunday and March 2 is
  its substitute holiday, so "today" is not a business day. Answer that the
  office is closed and give the next business day, March 3.

## What this pack does not decide

Whether a specific contract counts holidays as business days, whether a
Saturday counts for a particular carrier, and any deadline a court, agency
or counterparty has already set. Those are questions for the document or
the office, not for this calendar.
