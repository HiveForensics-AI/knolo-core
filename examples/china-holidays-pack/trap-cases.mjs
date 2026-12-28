// Trap cases: where the naive "Monday-Friday = working day" rule gives the
// wrong answer for mainland China, and what the official schedule says.
// Each case is machine-checkable: `naive` is what a weekday-only rule
// predicts, `expected` is the official answer from calendar.mjs.
// Run: node examples/china-holidays-pack/trap-cases.mjs
import { addWorkingDays, checkDate, countWorkingDays } from './calendar.mjs';

export const TRAP_CASES = [
  { id: 'sat-before-spring-festival', question: 'Is Saturday 2026-02-14 a day off?',
    naive: 'yes (Saturday)', run: () => checkDate('2026-02-14'),
    expect: { isWorkingDay: true, dayType: 'makeup_workday' } },
  { id: 'sat-after-spring-festival', question: 'Is Saturday 2026-02-28 a day off?',
    naive: 'yes (Saturday)', run: () => checkDate('2026-02-28'),
    expect: { isWorkingDay: true, dayType: 'makeup_workday' } },
  { id: 'sun-after-new-year', question: 'Is Sunday 2026-01-04 a day off?',
    naive: 'yes (Sunday)', run: () => checkDate('2026-01-04'),
    expect: { isWorkingDay: true, dayType: 'makeup_workday' } },
  { id: 'tue-in-spring-festival', question: 'Is Tuesday 2026-02-17 a working day?',
    naive: 'yes (Tuesday)', run: () => checkDate('2026-02-17'),
    expect: { isWorkingDay: false, dayType: 'public_holiday' } },
  { id: 'thu-golden-week', question: 'Is Thursday 2026-10-01 a working day?',
    naive: 'yes (Thursday)', run: () => checkDate('2026-10-01'),
    expect: { isWorkingDay: false, dayType: 'public_holiday' } },
  { id: 'valentines-2027-sunday', question: 'Is Sunday 2027-02-14 a day off?',
    naive: 'yes (Sunday)', run: () => checkDate('2027-02-14'),
    expect: { isWorkingDay: true, dayType: 'makeup_workday' } },
  { id: 'one-working-day-after-fri', question: 'One working day after Friday 2026-02-13?',
    naive: '2026-02-16 (Monday)', run: () => addWorkingDays('2026-02-13', 1),
    expect: { resultDate: '2026-02-14' } },
  { id: 'two-working-days-after-fri', question: 'Two working days after Friday 2026-02-13?',
    naive: '2026-02-17 (Tuesday)', run: () => addWorkingDays('2026-02-13', 2),
    expect: { resultDate: '2026-02-24' } },
  { id: 'feb-2026-working-days', question: 'Working days in February 2026?',
    naive: '20 (weekdays only)', run: () => countWorkingDays('2026-02-01', '2026-02-28'),
    expect: { workingDays: 16, makeupWorkdays: 2, publicHolidayDays: 9 } },
  { id: 'unannounced-2028', question: 'Is 2028-02-14 a make-up workday?',
    naive: 'guess from weekday pattern', run: () => checkDate('2028-02-14'),
    expect: { status: 'error' } },
];

export function runTrapCases() {
  return TRAP_CASES.map((c) => {
    const actual = c.run();
    const pass = Object.entries(c.expect).every(([k, v]) => actual[k] === v);
    return { id: c.id, question: c.question, naive: c.naive, expect: c.expect, actual, pass };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = runTrapCases();
  console.log(JSON.stringify({ pack: 'china-holidays-pack', trapCases: results,
    passed: results.filter((r) => r.pass).length, total: results.length }, null, 2));
  if (results.some((r) => !r.pass)) process.exit(1);
}
