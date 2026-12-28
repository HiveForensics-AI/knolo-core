// Reviewer demo: five canonical questions plus one abstention, as JSON.
// No network, no build step. Usage: node examples/china-holidays-pack/demo.mjs
import { addWorkingDays, checkDate, countWorkingDays, nextHoliday, nextWorkingDay } from './calendar.mjs';

const answers = [
  { q: 'Is Saturday 2026-02-14 a working day in mainland China?', a: checkDate('2026-02-14') },
  { q: 'Is Tuesday 2026-02-17 a working day?', a: checkDate('2026-02-17') },
  { q: 'Working days from 2026-02-14 to 2026-02-28 inclusive?', a: countWorkingDays('2026-02-14', '2026-02-28') },
  { q: 'Two working days after Friday 2026-02-13?', a: addWorkingDays('2026-02-13', 2) },
  { q: 'Next working day after 2026-12-31, and next holiday after 2026-09-01?',
    a: { nextWorkingDay: nextWorkingDay('2026-12-31'), nextHoliday: nextHoliday('2026-09-01') } },
  { q: 'Is 2028-02-14 a make-up workday? (must abstain: not yet announced)', a: checkDate('2028-02-14') },
];
console.log(JSON.stringify({ pack: 'china-holidays-pack', answers }, null, 2));
