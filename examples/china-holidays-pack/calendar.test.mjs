// Run: node --test examples/china-holidays-pack/calendar.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addWorkingDays,
  checkDate,
  countWorkingDays,
  listHolidays,
  nextHoliday,
} from './calendar.mjs';

test('make-up workday: a Saturday that is a normal working day', () => {
  const r = checkDate('2026-02-14'); // Saturday before Spring Festival 2026
  assert.equal(r.weekday, 'Saturday');
  assert.equal(r.dayType, 'makeup_workday');
  assert.equal(r.isWorkingDay, true);
  assert.equal(r.isMakeupWorkday, true);
  assert.match(r.makeupForHolidayEn, /Spring Festival/);
  assert.equal(r.sourceNotice, '国办发明电〔2025〕7号');
});

test('make-up workday can also be a Sunday', () => {
  const r = checkDate('2026-01-04'); // Sunday swapped for New Year break
  assert.equal(r.weekday, 'Sunday');
  assert.equal(r.isWorkingDay, true);
  assert.equal(r.dayType, 'makeup_workday');
});

test('Spring Festival weekday is a public holiday, not a working day', () => {
  const r = checkDate('2026-02-17');
  assert.equal(r.dayType, 'public_holiday');
  assert.equal(r.isWorkingDay, false);
  assert.equal(r.holidayNameZh, '春节');
});

test('ordinary weekend and ordinary weekday', () => {
  assert.equal(checkDate('2026-03-07').dayType, 'weekend'); // Saturday
  assert.equal(checkDate('2026-03-09').dayType, 'working_day'); // Monday
});

test('Golden Week 2026 spans 7 rest days with two make-up workdays', () => {
  const golden = listHolidays(2026).find((h) => h.holidayNameZh === '国庆节');
  assert.equal(golden.startDate, '2026-10-01');
  assert.equal(golden.endDate, '2026-10-07');
  assert.equal(golden.restDays, 7);
  assert.deepEqual(golden.makeupWorkdays, ['2026-09-20', '2026-10-10']);
  assert.equal(checkDate('2026-10-10').isWorkingDay, true); // Saturday
});

test('countWorkingDays across Spring Festival 2026', () => {
  // 2026-02-14 (make-up Sat) .. 2026-02-28 (make-up Sat):
  // working: 14, 24, 25, 26, 27, 28 = 6; holiday 15-23 = 9; weekend 0 extra.
  const r = countWorkingDays('2026-02-14', '2026-02-28');
  assert.equal(r.status, 'ok');
  assert.equal(r.calendarDays, 15);
  assert.equal(r.workingDays, 6);
  assert.equal(r.publicHolidayDays, 9);
  assert.equal(r.makeupWorkdays, 2);
});

test('addWorkingDays skips the whole Spring Festival break', () => {
  // Friday 2026-02-13 + 1 working day = make-up Saturday 2026-02-14.
  assert.equal(addWorkingDays('2026-02-13', 1).resultDate, '2026-02-14');
  // +2 working days crosses the 9-day break to Tuesday 2026-02-24.
  assert.equal(addWorkingDays('2026-02-13', 2).resultDate, '2026-02-24');
  // Backwards from 2026-02-24 by one working day lands on the make-up Saturday.
  assert.equal(addWorkingDays('2026-02-24', -1).resultDate, '2026-02-14');
  assert.equal(addWorkingDays('2026-02-13', 0).resultDate, '2026-02-13');
});

test('addWorkingDays across the 2026/2027 year boundary', () => {
  // 2026-12-31 is a Thursday; 2027-01-01..03 is the New Year break,
  // so +1 working day is Monday 2027-01-04.
  assert.equal(addWorkingDays('2026-12-31', 1).resultDate, '2027-01-04');
});

test('nextHoliday reports make-up workdays and days until start', () => {
  const r = nextHoliday('2026-09-01');
  assert.equal(r.holidayNameZh, '中秋节');
  assert.equal(r.startDate, '2026-09-25');
  assert.equal(r.daysUntilStart, 24);
  const during = nextHoliday('2026-10-03');
  assert.equal(during.isOngoing, true);
  assert.equal(during.daysUntilStart, 0);
});

test('every listed make-up workday is a weekend that works, every year', () => {
  for (const year of [2025, 2026, 2027]) {
    for (const h of listHolidays(year)) {
      assert.equal(h.status, 'ok');
      for (const d of h.makeupWorkdays) {
        const r = checkDate(d);
        assert.equal(r.isWeekend, true, `${d} should be a weekend`);
        assert.equal(r.isWorkingDay, true, `${d} should be a working day`);
        assert.equal(r.isPublicHoliday, false, `${d} must not overlap a holiday`);
      }
      // No holiday period may contain a make-up workday of any period.
      for (let t = Date.parse(h.startDate); t <= Date.parse(h.endDate); t += 86_400_000) {
        const ds = new Date(t).toISOString().slice(0, 10);
        assert.equal(checkDate(ds).isMakeupWorkday, false, `${ds} inside ${h.holidayNameEn}`);
      }
    }
  }
});

test('invalid and unsupported dates fail explicitly, never guess', () => {
  assert.equal(checkDate('2026-02-30').status, 'error');
  assert.equal(checkDate('14/02/2026').status, 'error');
  assert.equal(checkDate('2028-01-01').status, 'error');
  assert.match(checkDate('2028-01-01').error, /do not extrapolate/);
  assert.equal(addWorkingDays('2027-12-31', 5).status, 'error');
  assert.equal(countWorkingDays('2026-02-28', '2026-02-14').status, 'error');
});

import { HOLIDAYS, nextWorkingDay, previousWorkingDay } from './calendar.mjs';

test('next/previous working day treat make-up workdays as working', () => {
  assert.equal(nextWorkingDay('2026-02-13').date, '2026-02-14'); // make-up Sat
  assert.equal(nextWorkingDay('2026-02-14').date, '2026-02-24'); // skips 9-day break
  assert.equal(previousWorkingDay('2026-02-24').date, '2026-02-14');
  assert.equal(nextWorkingDay('2026-12-31').date, '2027-01-04'); // year boundary
  assert.equal(previousWorkingDay('2025-01-01').status, 'error'); // abstains outside range
});

test('exhaustive invariants over every day of 2025-2027', () => {
  let days = 0;
  for (let t = Date.UTC(2025, 0, 1); t <= Date.UTC(2027, 11, 31); t += 86_400_000) {
    const ds = new Date(t).toISOString().slice(0, 10);
    const r = checkDate(ds);
    assert.equal(r.status, 'ok', ds);
    assert.equal(r.isWorkingDay, r.dayType === 'working_day' || r.dayType === 'makeup_workday', ds);
    assert.ok(!(r.isPublicHoliday && r.isMakeupWorkday), ds);
    if (r.isMakeupWorkday) assert.equal(r.isWeekend, true, ds);
    days += 1;
  }
  assert.equal(days, 1095);
  // Holiday periods never overlap and stay inside their own year.
  for (const year of [2025, 2026, 2027]) {
    const periods = HOLIDAYS[year].map((h) => [h.start, h.end]).sort();
    for (let i = 1; i < periods.length; i += 1) assert.ok(periods[i][0] > periods[i - 1][1]);
    for (const [s, e] of periods) { assert.ok(s.startsWith(String(year))); assert.ok(e.startsWith(String(year))); }
  }
});

test('addWorkingDays and countWorkingDays are inverse on working days', () => {
  for (const [start, n] of [['2026-02-13', 2], ['2026-09-18', 5], ['2025-09-26', 3], ['2027-01-29', 4]]) {
    const end = addWorkingDays(start, n).resultDate;
    // Inclusive count from the day after start to end equals n.
    const dayAfter = new Date(Date.parse(start) + 86_400_000).toISOString().slice(0, 10);
    assert.equal(countWorkingDays(dayAfter, end).workingDays, n, `${start} +${n} -> ${end}`);
    assert.equal(addWorkingDays(end, -n).resultDate, start);
  }
});
