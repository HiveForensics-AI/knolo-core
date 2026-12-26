// Deterministic reference oracle for RFC 5545 RRULE, EXDATE, and DST traps.
// Zero external dependencies; uses Node's built-in ICU/IANA Intl timezone data.

const DAY_NAMES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY_INDEX = new Map(DAY_NAMES.map((name, idx) => [name, idx]));

function isValidDateParts(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(year, month - 1, day);
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso);
  if (!match) throw new Error(`Invalid ISO date: ${iso}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidDateParts(year, month, day)) {
    throw new Error(`Invalid calendar date: ${iso}`);
  }
  return { year, month, day };
}

function formatIsoDate(date) {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysUtc(date, days) {
  return new Date(date.getTime() + days * 86_400_000);
}

function wallPartsInZone(epochMs, zone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.create(null);
  for (const part of formatter.formatToParts(new Date(epochMs))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

function matchesWall(parts, target) {
  return (
    parts.year === target.year &&
    parts.month === target.month &&
    parts.day === target.day &&
    parts.hour === target.hour &&
    parts.minute === target.minute &&
    parts.second === (target.second ?? 0)
  );
}

/**
 * Classifies a local wall-clock time in an IANA timezone as 'unique',
 * 'nonexistent' (spring-forward gap), or 'ambiguous' (fall-back overlap),
 * returning all matching UTC instants in chronological order.
 * Per RFC 5545 Section 3.3.5, ambiguous times resolve to matches[0].
 */
export function inspectWallClockTransition({
  zone,
  year,
  month,
  day,
  hour,
  minute,
  second = 0,
}) {
  const target = { year, month, day, hour, minute, second };
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const candidateOffsetsMin = new Set();

  // Probe surrounding instants (-16h to +16h in 15-minute steps) to collect
  // every active UTC offset around the target day (handles half-hour & 45-min zones).
  for (let deltaMin = -960; deltaMin <= 960; deltaMin += 15) {
    const probeMs = naiveUtcMs + deltaMin * 60_000;
    const p = wallPartsInZone(probeMs, zone);
    const localAsUtc = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second
    );
    candidateOffsetsMin.add(Math.round((localAsUtc - probeMs) / 60_000));
  }

  const matches = [];
  for (const offsetMin of [...candidateOffsetsMin].sort((a, b) => b - a)) {
    const utcMs = naiveUtcMs - offsetMin * 60_000;
    if (matchesWall(wallPartsInZone(utcMs, zone), target)) {
      matches.push({
        utcIso: new Date(utcMs).toISOString(),
        offsetMinutes: offsetMin,
      });
    }
  }
  matches.sort((a, b) => a.utcIso.localeCompare(b.utcIso));

  const kind =
    matches.length === 0
      ? 'nonexistent'
      : matches.length === 1
        ? 'unique'
        : 'ambiguous';

  return {
    zone,
    kind,
    matches,
    rfc5545FirstOccurrenceUtc: matches.length > 0 ? matches[0].utcIso : null,
  };
}

/**
 * Expands a monthly BYMONTHDAY rule (positive 1..31 or negative -31..-1)
 * over `months` calendar months, demonstrating RFC 5545 silent skipping of
 * nonexistent calendar days (e.g., BYMONTHDAY=31 -> 7 occurrences/year).
 */
export function expandMonthlyDay({
  startYear,
  startMonth,
  byMonthDay,
  months = 12,
}) {
  if (
    !Number.isInteger(byMonthDay) ||
    byMonthDay === 0 ||
    Math.abs(byMonthDay) > 31
  ) {
    throw new RangeError(`Invalid BYMONTHDAY: ${byMonthDay}`);
  }
  const dates = [];
  for (let i = 0; i < months; i += 1) {
    const totalMonth = startMonth - 1 + i;
    const year = startYear + Math.floor(totalMonth / 12);
    const month = (totalMonth % 12) + 1;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const resolvedDay =
      byMonthDay > 0 ? byMonthDay : daysInMonth + 1 + byMonthDay;
    if (resolvedDay >= 1 && resolvedDay <= daysInMonth) {
      dates.push(
        formatIsoDate(new Date(Date.UTC(year, month - 1, resolvedDay)))
      );
    }
  }
  return dates;
}

/**
 * Expands a weekly RRULE with INTERVAL and BYDAY anchored at startDate under
 * the given WKST ('MO' default per RFC 5545 Section 3.3.10, or 'SU', etc.).
 */
export function expandWeeklyByDay({
  startDate,
  byDay,
  interval = 1,
  wkst = 'MO',
  count = 4,
}) {
  const wkstIndex = DAY_INDEX.get(wkst);
  if (wkstIndex === undefined) throw new RangeError(`Invalid WKST: ${wkst}`);
  if (!Number.isInteger(interval) || interval < 1) {
    throw new RangeError(`Invalid INTERVAL: ${interval}`);
  }
  if (!Array.isArray(byDay) || byDay.length === 0) {
    throw new RangeError('BYDAY must not be empty.');
  }
  const wantedDays = new Set(
    byDay.map((code) => {
      const idx = DAY_INDEX.get(code);
      if (idx === undefined) throw new RangeError(`Invalid BYDAY: ${code}`);
      return idx;
    })
  );

  const { year, month, day } = parseIsoDate(startDate);
  const startUtc = new Date(Date.UTC(year, month - 1, day));
  const startDow = startUtc.getUTCDay();
  const offsetFromWkst = (startDow - wkstIndex + 7) % 7;
  const week0Start = addDaysUtc(startUtc, -offsetFromWkst);

  const out = [];
  let step = 0;
  while (out.length < count) {
    const weekStart = addDaysUtc(week0Start, step * interval * 7);
    for (let d = 0; d < 7 && out.length < count; d += 1) {
      const candidate = addDaysUtc(weekStart, d);
      if (candidate.getTime() < startUtc.getTime()) continue;
      if (
        wantedDays.has(candidate.getUTCDay()) ||
        candidate.getTime() === startUtc.getTime()
      ) {
        out.push(formatIsoDate(candidate));
      }
    }
    step += 1;
  }
  return out;
}

function parseRRuleParts(rrule) {
  const cleaned = rrule.replace(/^RRULE:/iu, '').trim();
  const parts = Object.create(null);
  for (const segment of cleaned.split(';')) {
    if (!segment) continue;
    const eq = segment.indexOf('=');
    if (eq <= 0) throw new Error(`Malformed RRULE part: ${segment}`);
    const key = segment.slice(0, eq).toUpperCase();
    if (Object.hasOwn(parts, key)) {
      throw new Error(`Duplicate RRULE part: ${key}`);
    }
    parts[key] = segment.slice(eq + 1).toUpperCase();
  }
  return parts;
}

function classifyIcalTimestamp(value, tzid) {
  const dateMatch = /^(\d{4})(\d{2})(\d{2})$/u.exec(value);
  if (dateMatch) {
    if (tzid) return 'INVALID';
    return isValidDateParts(
      Number(dateMatch[1]),
      Number(dateMatch[2]),
      Number(dateMatch[3])
    )
      ? 'DATE'
      : 'INVALID';
  }
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/u.exec(
    value
  );
  if (!dtMatch) return 'INVALID';
  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = Number(dtMatch[6]);
  if (
    !isValidDateParts(year, month, day) ||
    hour > 23 ||
    minute > 59 ||
    second > 60
  ) {
    return 'INVALID';
  }
  if (dtMatch[7] === 'Z') {
    return tzid ? 'INVALID' : 'UTC_DATE_TIME';
  }
  return tzid ? 'ZONED_DATE_TIME' : 'FLOATING_DATE_TIME';
}

/**
 * Deterministic RFC 5545 linter catching the five recurrence hazards covered
 * by this Knowledge Pack.
 */
export function lintRRuleSpec({ dtstart, tzid, rrule, exdates = [] }) {
  const findings = [];
  const dtKind = classifyIcalTimestamp(dtstart, tzid);
  if (dtKind === 'INVALID') {
    findings.push({
      code: 'DTSTART_INVALID',
      detail: `DTSTART "${dtstart}" is not a valid RFC 5545 DATE or DATE-TIME.`,
    });
    return { ok: false, findings };
  }

  const parts = parseRRuleParts(rrule);
  if (parts.FREQ === undefined) {
    findings.push({
      code: 'FREQ_MISSING',
      detail: 'RRULE must specify a FREQ value.',
    });
    return { ok: false, findings };
  }

  // 1. COUNT and UNTIL mutual exclusion and COUNT >= 1 (RFC 5545 §3.3.10)
  if (parts.COUNT !== undefined) {
    if (!/^\d+$/u.test(parts.COUNT) || Number(parts.COUNT) < 1) {
      findings.push({
        code: 'COUNT_INVALID',
        detail: `COUNT "${parts.COUNT}" must be an integer >= 1.`,
      });
    }
  }
  if (parts.COUNT !== undefined && parts.UNTIL !== undefined) {
    findings.push({
      code: 'COUNT_AND_UNTIL_MUTUALLY_EXCLUSIVE',
      detail: 'RRULE must not specify both COUNT and UNTIL.',
    });
  }

  // 2. UNTIL value-type and UTC parity with DTSTART
  if (parts.UNTIL !== undefined) {
    const untilKind = classifyIcalTimestamp(parts.UNTIL, undefined);
    if (untilKind === 'INVALID') {
      findings.push({
        code: 'UNTIL_INVALID',
        detail: `UNTIL "${parts.UNTIL}" is not a valid RFC 5545 DATE or DATE-TIME.`,
      });
    } else if (dtKind === 'DATE' && untilKind !== 'DATE') {
      findings.push({
        code: 'UNTIL_TYPE_MISMATCH',
        detail: 'VALUE=DATE DTSTART requires a DATE UNTIL (YYYYMMDD).',
      });
    } else if (
      (dtKind === 'ZONED_DATE_TIME' || dtKind === 'UTC_DATE_TIME') &&
      untilKind !== 'UTC_DATE_TIME'
    ) {
      findings.push({
        code: 'UNTIL_MUST_BE_UTC',
        detail:
          'Zoned or UTC DTSTART requires UNTIL in UTC ending with Z (YYYYMMDDTHHMMSSZ).',
      });
    } else if (
      dtKind === 'FLOATING_DATE_TIME' &&
      untilKind !== 'FLOATING_DATE_TIME'
    ) {
      findings.push({
        code: 'UNTIL_MUST_BE_FLOATING',
        detail:
          'Floating DTSTART requires a floating UNTIL without Z (YYYYMMDDTHHMMSS).',
      });
    }
  }

  // 3. BYMONTHDAY validation and +/-29|30|31 silent month skipping
  const parseStrictInts = (raw) =>
    raw
      .split(',')
      .map((token) => (/^[+-]?\d+$/u.test(token) ? Number(token) : NaN));
  if (parts.BYMONTHDAY !== undefined) {
    const days = parseStrictInts(parts.BYMONTHDAY);
    if (days.some((d) => !Number.isInteger(d) || d === 0 || Math.abs(d) > 31)) {
      findings.push({
        code: 'BYMONTHDAY_INVALID',
        detail: `BYMONTHDAY "${parts.BYMONTHDAY}" contains invalid day value(s) (must be -31..-1 or 1..31).`,
      });
    } else {
      const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      const byMonths =
        parts.FREQ === 'YEARLY' && parts.BYMONTH !== undefined
          ? parseStrictInts(parts.BYMONTH)
          : null;
      const shortestMonthDays =
        byMonths &&
        byMonths.length > 0 &&
        byMonths.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)
          ? Math.min(...byMonths.map((m) => monthLengths[m - 1]))
          : 28;
      const hasRiskyDay = days.some((d) => Math.abs(d) > shortestMonthDays);
      // Resolve distinct candidate days in a month of length shortestMonthDays
      // so duplicates (28,28) or positive/negative overlaps (28,-1) are not double-counted.
      const distinctGuaranteedDays = new Set();
      for (const d of days) {
        if (Math.abs(d) <= shortestMonthDays) {
          distinctGuaranteedDays.add(d > 0 ? d : shortestMonthDays + 1 + d);
        }
      }
      const setPosValues =
        parts.BYSETPOS !== undefined ? parseStrictInts(parts.BYSETPOS) : null;
      const setPosSafe =
        parts.BYDAY === undefined &&
        setPosValues !== null &&
        setPosValues.length > 0 &&
        setPosValues.every(
          (pos) =>
            Number.isInteger(pos) &&
            pos !== 0 &&
            Math.abs(pos) <= distinctGuaranteedDays.size
        );
      if (hasRiskyDay && !setPosSafe) {
        findings.push({
          code: 'BYMONTHDAY_SILENT_SKIP',
          detail:
            'BYMONTHDAY values +/-29, +/-30, or +/-31 silently skip shorter months; use BYMONTHDAY=-1 or BYSETPOS=-1 for month-end.',
        });
      }
    }
  }

  // 4. Weekly INTERVAL validation and Sunday boundary WKST check
  let interval = 1;
  if (parts.INTERVAL !== undefined) {
    if (!/^\d+$/u.test(parts.INTERVAL) || Number(parts.INTERVAL) < 1) {
      findings.push({
        code: 'INTERVAL_INVALID',
        detail: `INTERVAL "${parts.INTERVAL}" must be an integer >= 1.`,
      });
    } else {
      interval = Number(parts.INTERVAL);
    }
  }
  if (parts.FREQ === 'WEEKLY' && parts.BYDAY !== undefined) {
    const rawDays = parts.BYDAY.split(',');
    if (rawDays.some((d) => /^[+-]?\d+/u.test(d))) {
      findings.push({
        code: 'WEEKLY_BYDAY_ORDINAL_INVALID',
        detail: `FREQ=WEEKLY forbids ordinal prefixes in BYDAY ("${parts.BYDAY}").`,
      });
    } else if (interval > 1 && parts.WKST === undefined) {
      const startDt = new Date(0);
      startDt.setUTCFullYear(
        Number(dtstart.slice(0, 4)),
        Number(dtstart.slice(4, 6)) - 1,
        Number(dtstart.slice(6, 8))
      );
      const dtStartDow = startDt.getUTCDay();
      if (
        (rawDays.includes('SU') || dtStartDow === 0) &&
        (rawDays.some((d) => d !== 'SU') || dtStartDow !== 0)
      ) {
        findings.push({
          code: 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY',
          detail:
            'FREQ=WEEKLY with INTERVAL>1 and a Sunday boundary depends on WKST (RFC 5545 defaults to MO, not SU); emit WKST explicitly.',
        });
      }
    }
  }

  // 5. EXDATE value-type / timezone parity with DTSTART
  for (const ex of exdates) {
    const exValue = typeof ex === 'string' ? ex : ex.value;
    const exTzid = typeof ex === 'string' ? undefined : ex.tzid;
    const exKind = classifyIcalTimestamp(exValue, exTzid);
    if (exKind === 'INVALID') {
      findings.push({
        code: 'EXDATE_INVALID',
        detail: `EXDATE "${exValue}" is not a valid RFC 5545 DATE or DATE-TIME.`,
      });
      continue;
    }
    const dtIsDate = dtKind === 'DATE';
    const exIsDate = exKind === 'DATE';
    if (dtIsDate !== exIsDate) {
      findings.push({
        code: 'EXDATE_TYPE_MISMATCH',
        detail: `EXDATE "${exValue}" value type does not match DTSTART (${dtKind}).`,
      });
    } else if (
      (dtKind === 'ZONED_DATE_TIME' || dtKind === 'UTC_DATE_TIME') &&
      exKind === 'FLOATING_DATE_TIME'
    ) {
      findings.push({
        code: 'EXDATE_FLOATING_DRIFT',
        detail: `Floating EXDATE "${exValue}" will not reliably suppress a zoned/UTC DTSTART.`,
      });
    } else if (
      dtKind === 'FLOATING_DATE_TIME' &&
      (exKind === 'ZONED_DATE_TIME' || exKind === 'UTC_DATE_TIME')
    ) {
      findings.push({
        code: 'EXDATE_FLOATING_DRIFT',
        detail: `Zoned or UTC EXDATE "${exValue}" does not match a floating DTSTART.`,
      });
    }
  }

  return { ok: findings.length === 0, findings };
}
