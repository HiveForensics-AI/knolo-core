// Mainland China public-holiday and working-day calendar, 2025-2027.
//
// The part generic holiday data gets wrong is the make-up workday
// (调休补班): a Saturday or Sunday that is an ordinary working day because a
// weekday was swapped into a long holiday break. Every date below is
// transcribed from the official State Council General Office notices:
//   2025: 国办发明电〔2024〕12号
//   2026: 国办发明电〔2025〕7号
//   2027: 国办发明电〔2026〕10号
// No network calls, no scraping, no personal data. Apache-2.0.

export const SUPPORTED_YEARS = [2025, 2026, 2027];

export const SOURCE_NOTICES = {
  2025: '国办发明电〔2024〕12号',
  2026: '国办发明电〔2025〕7号',
  2027: '国办发明电〔2026〕10号',
};

export const HOLIDAYS = {
  2025: [
    { nameEn: "New Year's Day", nameZh: '元旦', start: '2025-01-01', end: '2025-01-01', makeupWorkdays: [] },
    { nameEn: 'Spring Festival (Chinese New Year)', nameZh: '春节', start: '2025-01-28', end: '2025-02-04', makeupWorkdays: ['2025-01-26', '2025-02-08'] },
    { nameEn: 'Qingming Festival (Tomb-Sweeping Day)', nameZh: '清明节', start: '2025-04-04', end: '2025-04-06', makeupWorkdays: [] },
    { nameEn: 'Labour Day', nameZh: '劳动节', start: '2025-05-01', end: '2025-05-05', makeupWorkdays: ['2025-04-27'] },
    { nameEn: 'Dragon Boat Festival', nameZh: '端午节', start: '2025-05-31', end: '2025-06-02', makeupWorkdays: [] },
    { nameEn: 'National Day & Mid-Autumn Festival (Golden Week)', nameZh: '国庆节、中秋节', start: '2025-10-01', end: '2025-10-08', makeupWorkdays: ['2025-09-28', '2025-10-11'] },
  ],
  2026: [
    { nameEn: "New Year's Day", nameZh: '元旦', start: '2026-01-01', end: '2026-01-03', makeupWorkdays: ['2026-01-04'] },
    { nameEn: 'Spring Festival (Chinese New Year)', nameZh: '春节', start: '2026-02-15', end: '2026-02-23', makeupWorkdays: ['2026-02-14', '2026-02-28'] },
    { nameEn: 'Qingming Festival (Tomb-Sweeping Day)', nameZh: '清明节', start: '2026-04-04', end: '2026-04-06', makeupWorkdays: [] },
    { nameEn: 'Labour Day', nameZh: '劳动节', start: '2026-05-01', end: '2026-05-05', makeupWorkdays: ['2026-05-09'] },
    { nameEn: 'Dragon Boat Festival', nameZh: '端午节', start: '2026-06-19', end: '2026-06-21', makeupWorkdays: [] },
    { nameEn: 'Mid-Autumn Festival', nameZh: '中秋节', start: '2026-09-25', end: '2026-09-27', makeupWorkdays: [] },
    { nameEn: 'National Day (Golden Week)', nameZh: '国庆节', start: '2026-10-01', end: '2026-10-07', makeupWorkdays: ['2026-09-20', '2026-10-10'] },
  ],
  2027: [
    { nameEn: "New Year's Day", nameZh: '元旦', start: '2027-01-01', end: '2027-01-03', makeupWorkdays: [] },
    { nameEn: 'Spring Festival (Chinese New Year)', nameZh: '春节', start: '2027-02-05', end: '2027-02-13', makeupWorkdays: ['2027-01-31', '2027-02-14'] },
    { nameEn: 'Qingming Festival (Tomb-Sweeping Day)', nameZh: '清明节', start: '2027-04-03', end: '2027-04-05', makeupWorkdays: [] },
    { nameEn: 'Labour Day', nameZh: '劳动节', start: '2027-05-01', end: '2027-05-05', makeupWorkdays: ['2027-05-08'] },
    { nameEn: 'Dragon Boat Festival', nameZh: '端午节', start: '2027-06-09', end: '2027-06-09', makeupWorkdays: [] },
    { nameEn: 'Mid-Autumn Festival', nameZh: '中秋节', start: '2027-09-15', end: '2027-09-15', makeupWorkdays: [] },
    { nameEn: 'National Day (Golden Week)', nameZh: '国庆节', start: '2027-10-01', end: '2027-10-07', makeupWorkdays: ['2027-09-26', '2027-10-09'] },
  ],
};

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const [y, m, d] = value.trim().split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return t;
}

export function formatDate(t) {
  return new Date(t).toISOString().slice(0, 10);
}

function holidayOn(t) {
  const year = new Date(t).getUTCFullYear();
  return (HOLIDAYS[year] ?? []).find((h) => t >= parseDate(h.start) && t <= parseDate(h.end)) ?? null;
}

function makeupFor(t) {
  const ds = formatDate(t);
  for (const year of SUPPORTED_YEARS) {
    const hit = HOLIDAYS[year].find((h) => h.makeupWorkdays.includes(ds));
    if (hit) return hit;
  }
  return null;
}

function unsupported(year) {
  return {
    status: 'error',
    error: `Year ${year} is not covered (supported: ${SUPPORTED_YEARS.join(', ')}). ` +
      'The State Council announces each following year\'s schedule in autumn; ' +
      'do not extrapolate a future schedule from weekday rules.',
  };
}

/** Classify one YYYY-MM-DD date. */
export function checkDate(dateStr) {
  const t = parseDate(dateStr);
  if (t === null) return { date: dateStr ?? null, status: 'error', error: 'Expected a real YYYY-MM-DD date' };
  const year = new Date(t).getUTCFullYear();
  if (!SUPPORTED_YEARS.includes(year)) return { date: formatDate(t), ...unsupported(year) };

  const dow = new Date(t).getUTCDay();
  const isWeekend = dow === 0 || dow === 6;
  const holiday = holidayOn(t);
  const makeup = makeupFor(t);

  let dayType;
  let isWorkingDay;
  if (holiday) { dayType = 'public_holiday'; isWorkingDay = false; }
  else if (makeup) { dayType = 'makeup_workday'; isWorkingDay = true; }
  else if (isWeekend) { dayType = 'weekend'; isWorkingDay = false; }
  else { dayType = 'working_day'; isWorkingDay = true; }

  return {
    date: formatDate(t),
    weekday: WEEKDAYS[dow],
    isWorkingDay,
    isPublicHoliday: Boolean(holiday),
    isMakeupWorkday: Boolean(makeup),
    isWeekend,
    dayType,
    holidayNameEn: holiday?.nameEn ?? null,
    holidayNameZh: holiday?.nameZh ?? null,
    makeupForHolidayEn: makeup?.nameEn ?? null,
    makeupForHolidayZh: makeup?.nameZh ?? null,
    sourceNotice: SOURCE_NOTICES[year],
    status: 'ok',
  };
}

/** Official holiday periods for one supported year. */
export function listHolidays(year) {
  if (!SUPPORTED_YEARS.includes(year)) return [{ year: year ?? null, ...unsupported(year) }];
  return HOLIDAYS[year].map((h) => ({
    year,
    holidayNameEn: h.nameEn,
    holidayNameZh: h.nameZh,
    startDate: h.start,
    endDate: h.end,
    restDays: Math.round((parseDate(h.end) - parseDate(h.start)) / DAY_MS) + 1,
    makeupWorkdays: [...h.makeupWorkdays],
    sourceNotice: SOURCE_NOTICES[year],
    status: 'ok',
  }));
}

/** Inclusive working-day counts between two dates. */
export function countWorkingDays(startStr, endStr) {
  const s = parseDate(startStr);
  const e = parseDate(endStr);
  if (s === null || e === null) return { status: 'error', error: 'startDate and endDate must be YYYY-MM-DD' };
  if (e < s) return { status: 'error', error: 'endDate is before startDate' };
  for (const t of [s, e]) {
    const y = new Date(t).getUTCFullYear();
    if (!SUPPORTED_YEARS.includes(y)) return unsupported(y);
  }
  let workingDays = 0;
  let publicHolidayDays = 0;
  let makeupWorkdays = 0;
  let weekendDays = 0;
  for (let t = s; t <= e; t += DAY_MS) {
    const r = checkDate(formatDate(t));
    if (r.isWorkingDay) workingDays += 1;
    if (r.isPublicHoliday) publicHolidayDays += 1;
    if (r.isMakeupWorkday) makeupWorkdays += 1;
    if (r.dayType === 'weekend') weekendDays += 1;
  }
  return {
    startDate: formatDate(s),
    endDate: formatDate(e),
    calendarDays: Math.round((e - s) / DAY_MS) + 1,
    workingDays,
    publicHolidayDays,
    makeupWorkdays,
    weekendDays,
    status: 'ok',
  };
}

/** The date N China working days after (or before) start; start is not counted. */
export function addWorkingDays(startStr, n) {
  const s = parseDate(startStr);
  if (s === null) return { status: 'error', error: 'startDate must be YYYY-MM-DD' };
  if (!Number.isInteger(n) || Math.abs(n) > 730) {
    return { status: 'error', error: 'workingDays must be an integer between -730 and 730' };
  }
  const startYear = new Date(s).getUTCFullYear();
  if (!SUPPORTED_YEARS.includes(startYear)) return unsupported(startYear);
  if (n === 0) {
    return { startDate: formatDate(s), workingDaysAdded: 0, resultDate: formatDate(s), result: checkDate(formatDate(s)), status: 'ok' };
  }
  const step = n > 0 ? DAY_MS : -DAY_MS;
  let remaining = Math.abs(n);
  let t = s;
  while (remaining > 0) {
    t += step;
    const y = new Date(t).getUTCFullYear();
    if (!SUPPORTED_YEARS.includes(y)) return unsupported(y);
    if (checkDate(formatDate(t)).isWorkingDay) remaining -= 1;
  }
  return {
    startDate: formatDate(s),
    workingDaysAdded: n,
    resultDate: formatDate(t),
    result: checkDate(formatDate(t)),
    status: 'ok',
  };
}

/** Next official holiday period on or after fromDate. */
export function nextHoliday(fromStr) {
  const f = parseDate(fromStr);
  if (f === null) return { status: 'error', error: 'fromDate must be YYYY-MM-DD' };
  const y = new Date(f).getUTCFullYear();
  if (!SUPPORTED_YEARS.includes(y)) return unsupported(y);
  for (const year of SUPPORTED_YEARS) {
    for (const h of HOLIDAYS[year]) {
      if (parseDate(h.end) >= f) {
        return {
          fromDate: formatDate(f),
          holidayNameEn: h.nameEn,
          holidayNameZh: h.nameZh,
          startDate: h.start,
          endDate: h.end,
          restDays: Math.round((parseDate(h.end) - parseDate(h.start)) / DAY_MS) + 1,
          makeupWorkdays: [...h.makeupWorkdays],
          daysUntilStart: Math.max(0, Math.round((parseDate(h.start) - f) / DAY_MS)),
          isOngoing: f >= parseDate(h.start) && f <= parseDate(h.end),
          sourceNotice: SOURCE_NOTICES[year],
          status: 'ok',
        };
      }
    }
  }
  return { fromDate: formatDate(f), status: 'error', error: 'No upcoming holiday in the supported years' };
}

/** First working day strictly after dateStr (make-up workdays count). */
export function nextWorkingDay(dateStr) {
  const r = addWorkingDays(dateStr, 1);
  return r.status === 'ok' ? { fromDate: r.startDate, date: r.resultDate, result: r.result, status: 'ok' } : r;
}

/** First working day strictly before dateStr (make-up workdays count). */
export function previousWorkingDay(dateStr) {
  const r = addWorkingDays(dateStr, -1);
  return r.status === 'ok' ? { fromDate: r.startDate, date: r.resultDate, result: r.result, status: 'ok' } : r;
}
