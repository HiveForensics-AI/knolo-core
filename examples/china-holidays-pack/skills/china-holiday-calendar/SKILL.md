# China Holiday Calendar: Make-Up Workdays (调休补班)

## The one rule agents get wrong

Mainland China does not simply add public holidays on top of weekends. To
build long breaks, the State Council **swaps** a nearby Saturday or Sunday
into a normal working day. That swapped weekend day is a make-up workday
(调休补班, also written 调休 or 补班). On a make-up workday, offices, banks,
factories, couriers and government counters run a normal weekday schedule.

Consequences for any date reasoning about mainland China:

1. "Saturday, so nobody works" is false on a make-up workday.
   Example: Saturday 2026-02-14 and Saturday 2026-10-10 are working days.
2. "Weekday, so it is a working day" is false inside a holiday break.
   Example: Tuesday 2026-02-17 is Spring Festival, a public holiday.
3. A make-up workday can be a Sunday too.
   Example: Sunday 2026-01-04 and Sunday 2026-09-20 are working days.
4. Never derive the schedule from weekday arithmetic. It is announced each
   autumn by the State Council General Office for the following year only.
   If a year has not been announced, say so instead of extrapolating.

## Authoritative sources

Each year's schedule is a State Council General Office notice
(国务院办公厅关于…部分节假日安排的通知). Cite the notice number, not a
blog or a generic holiday API:

- 2025: 国办发明电〔2024〕12号
- 2026: 国办发明电〔2025〕7号
- 2027: 国办发明电〔2026〕10号

## Official schedule 2026 (notice 国办发明电〔2025〕7号)

| Holiday | Rest days | Make-up workdays |
| --- | --- | --- |
| New Year's Day 元旦 | 2026-01-01 to 2026-01-03 | 2026-01-04 (Sun) |
| Spring Festival 春节 | 2026-02-15 to 2026-02-23 | 2026-02-14 (Sat), 2026-02-28 (Sat) |
| Qingming 清明节 | 2026-04-04 to 2026-04-06 | none |
| Labour Day 劳动节 | 2026-05-01 to 2026-05-05 | 2026-05-09 (Sat) |
| Dragon Boat 端午节 | 2026-06-19 to 2026-06-21 | none |
| Mid-Autumn 中秋节 | 2026-09-25 to 2026-09-27 | none |
| National Day 国庆节 | 2026-10-01 to 2026-10-07 | 2026-09-20 (Sun), 2026-10-10 (Sat) |

## Official schedule 2027 (notice 国办发明电〔2026〕10号)

| Holiday | Rest days | Make-up workdays |
| --- | --- | --- |
| New Year's Day 元旦 | 2027-01-01 to 2027-01-03 | none |
| Spring Festival 春节 | 2027-02-05 to 2027-02-13 | 2027-01-31 (Sun), 2027-02-14 (Sun) |
| Qingming 清明节 | 2027-04-03 to 2027-04-05 | none |
| Labour Day 劳动节 | 2027-05-01 to 2027-05-05 | 2027-05-08 (Sat) |
| Dragon Boat 端午节 | 2027-06-09 | none |
| Mid-Autumn 中秋节 | 2027-09-15 | none |
| National Day 国庆节 | 2027-10-01 to 2027-10-07 | 2027-09-26 (Sun), 2027-10-09 (Sat) |

2025 for reference: Spring Festival 2025-01-28 to 2025-02-04 with make-up
workdays 2025-01-26 and 2025-02-08; Labour Day 2025-05-01 to 2025-05-05
with 2025-04-27; National Day and Mid-Autumn combined 2025-10-01 to
2025-10-08 with 2025-09-28 and 2025-10-11.

## Scope limits

- Mainland China national schedule only. Hong Kong, Macau and Taiwan run
  different calendars; never apply this table to them.
- Some employers, factories and schools add their own shutdown or swap
  days on top of the national schedule. The national table is the floor,
  not a guarantee about one specific company.
- Ethnic-minority autonomous regions may add local holidays.
- Dates are calendar dates in China time (UTC+8, no daylight saving).
  Convert instants to Asia/Shanghai before classifying a date.

## How to answer

When asked whether a date is a working day in China, classify it into
exactly one of: working day, public holiday, make-up workday, weekend.
Name the holiday in English and Chinese, and cite the State Council notice
number for that year. If the year is outside the announced range, refuse to
guess and explain that the schedule is announced each autumn.
