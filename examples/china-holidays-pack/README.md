# China Holidays & Make-Up Workdays Knowledge Pack

An original Apache-2.0 Knowledge Pack for agents that reason about dates,
deadlines, rotas or supply chains involving mainland China. The knowledge
that generic holiday data gets wrong is the make-up workday (调休补班): a
Saturday or Sunday swapped into a normal working day to build a long
holiday break. Saturday 2026-02-14 and Saturday 2026-10-10 are working
days; Tuesday 2026-02-17 is not. This pack teaches that rule, the official
2025-2027 schedules with their State Council notice numbers
(国办发明电〔2024〕12号 / 〔2025〕7号 / 〔2026〕10号), working-day
arithmetic for SLAs, and shutdown planning around Spring Festival and
Golden Week.

All notes were authored from scratch under Apache-2.0. The schedule data is
transcribed from the official State Council General Office notices; there
is no scraped content, no private data and no hosted dependency.

## Contents

| Path | What it covers |
| --- | --- |
| `skills/china-holiday-calendar/SKILL.md` | The make-up workday rule, official 2025-2027 tables, notice numbers, scope limits (mainland only, not Hong Kong/Macau/Taiwan) |
| `skills/china-working-day-arithmetic/SKILL.md` | Counting and adding China working days, worked SLA examples, Asia/Shanghai conversion, cross-year ranges |
| `skills/china-holiday-operations/SKILL.md` | Spring Festival / Golden Week shutdown planning, payroll distinction between make-up workdays and holiday overtime, bilingual terms |
| `calendar.mjs` | Dependency-free reference implementation: `checkDate`, `listHolidays`, `countWorkingDays`, `addWorkingDays`, `nextHoliday` |
| `calendar.test.mjs` | 14 `node:test` cases pinning make-up Saturdays/Sundays, break-spanning arithmetic and explicit failure for unannounced years |
| `build.mjs` | Builds and exports the pinned V5 image into `verification/` |
| `demo.mjs` | Reviewer quick-check: five canonical questions plus one abstention, JSON out |
| `trap-cases.mjs` | 10 machine-checkable cases where the naive Mon-Fri rule fails (make-up weekends, holiday weekdays, break-spanning arithmetic, unannounced-year abstention) |
| `verify.mjs` | Mounts the image, searches it, exports a redacted receipt bundle, runs `knolo receipt verify` and `knolo receipt cite`, asserts a tampered bundle is rejected |

## Run the calendar tests (no build needed)

```bash
node --test examples/china-holidays-pack/calendar.test.mjs
node examples/china-holidays-pack/trap-cases.mjs   # 10/10 naive-rule traps
```

```text
✔ make-up workday: a Saturday that is a normal working day
✔ make-up workday can also be a Sunday
✔ Spring Festival weekday is a public holiday, not a working day
✔ Golden Week 2026 spans 7 rest days with two make-up workdays
✔ countWorkingDays across Spring Festival 2026
✔ addWorkingDays skips the whole Spring Festival break
✔ invalid and unsupported dates fail explicitly, never guess
ℹ tests 11
ℹ pass 11
ℹ fail 0
```

## Build and verify the Knowledge Image

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/china-holidays-pack/build.mjs
node examples/china-holidays-pack/verify.mjs
```

`build.mjs` exports `verification/skills.v5` with `verification/pins.json`,
`verification/policy.json` and `verification/export-report.json`.
`verify.mjs` then mounts the pinned image, runs
`FROM chunk SEARCH "make-up workday" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1`, verifies and cites it through the CLI, and
confirms that a tampered bundle fails verification. It prints the image
SHA-256, state root and bundle SHA-256 as JSON.

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0

## Reviewer quick check (no build, no network)

```bash
node --test examples/china-holidays-pack/calendar.test.mjs
node examples/china-holidays-pack/trap-cases.mjs   # 10/10 naive-rule traps  # 14 tests, incl. exhaustive 2025-2027 invariants
node examples/china-holidays-pack/demo.mjs                  # 5 canonical answers + 2028 abstention, JSON
```
