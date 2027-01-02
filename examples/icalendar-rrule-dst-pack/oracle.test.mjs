import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expandMonthlyDay,
  expandWeeklyByDay,
  inspectWallClockTransition,
  lintRRuleSpec,
} from './oracle.mjs';

test('inspectWallClockTransition classifies America/New_York 2026 spring-forward gap and fall-back overlap', () => {
  const springGap = inspectWallClockTransition({
    zone: 'America/New_York',
    year: 2026,
    month: 3,
    day: 8,
    hour: 2,
    minute: 30,
  });
  assert.equal(springGap.kind, 'nonexistent');
  assert.deepEqual(springGap.matches, []);
  assert.equal(springGap.rfc5545FirstOccurrenceUtc, null);

  const fallOverlap = inspectWallClockTransition({
    zone: 'America/New_York',
    year: 2026,
    month: 11,
    day: 1,
    hour: 1,
    minute: 30,
  });
  assert.equal(fallOverlap.kind, 'ambiguous');
  assert.equal(fallOverlap.matches.length, 2);
  // RFC 5545 §3.3.5: first occurrence (EDT, UTC-4) before second (EST, UTC-5).
  assert.equal(fallOverlap.matches[0].utcIso, '2026-11-01T05:30:00.000Z');
  assert.equal(fallOverlap.matches[0].offsetMinutes, -240);
  assert.equal(fallOverlap.matches[1].utcIso, '2026-11-01T06:30:00.000Z');
  assert.equal(fallOverlap.matches[1].offsetMinutes, -300);
  assert.equal(
    fallOverlap.rfc5545FirstOccurrenceUtc,
    '2026-11-01T05:30:00.000Z'
  );

  const normal = inspectWallClockTransition({
    zone: 'America/New_York',
    year: 2026,
    month: 6,
    day: 15,
    hour: 9,
    minute: 0,
  });
  assert.equal(normal.kind, 'unique');
  assert.equal(normal.rfc5545FirstOccurrenceUtc, '2026-06-15T13:00:00.000Z');
});

test('expandMonthlyDay proves BYMONTHDAY=31 yields 7 dates/year while BYMONTHDAY=-1 yields 12', () => {
  const day31 = expandMonthlyDay({
    startYear: 2026,
    startMonth: 1,
    byMonthDay: 31,
    months: 12,
  });
  assert.equal(day31.length, 7);
  assert.deepEqual(day31, [
    '2026-01-31',
    '2026-03-31',
    '2026-05-31',
    '2026-07-31',
    '2026-08-31',
    '2026-10-31',
    '2026-12-31',
  ]);

  const monthEnd = expandMonthlyDay({
    startYear: 2026,
    startMonth: 1,
    byMonthDay: -1,
    months: 12,
  });
  assert.equal(monthEnd.length, 12);
  assert.equal(monthEnd[1], '2026-02-28');
  assert.equal(monthEnd[3], '2026-04-30');
});

test('expandWeeklyByDay proves WKST=MO vs WKST=SU divergence on INTERVAL=2;BYDAY=SU,MO', () => {
  const wkstMo = expandWeeklyByDay({
    startDate: '2026-01-05',
    byDay: ['SU', 'MO'],
    interval: 2,
    wkst: 'MO',
    count: 4,
  });
  assert.deepEqual(wkstMo, [
    '2026-01-05',
    '2026-01-11',
    '2026-01-19',
    '2026-01-25',
  ]);

  const wkstSu = expandWeeklyByDay({
    startDate: '2026-01-05',
    byDay: ['SU', 'MO'],
    interval: 2,
    wkst: 'SU',
    count: 4,
  });
  assert.deepEqual(wkstSu, [
    '2026-01-05',
    '2026-01-18',
    '2026-01-19',
    '2026-02-01',
  ]);
});

test('lintRRuleSpec catches all five RFC 5545 hazards and accepts clean specs', () => {
  const badCountUntil = lintRRuleSpec({
    dtstart: '20260105T090000',
    tzid: 'America/New_York',
    rrule: 'FREQ=DAILY;COUNT=10;UNTIL=20260131T235959Z',
  });
  assert.equal(badCountUntil.ok, false);
  assert.ok(
    badCountUntil.findings.some(
      (f) => f.code === 'COUNT_AND_UNTIL_MUTUALLY_EXCLUSIVE'
    )
  );

  const badLocalUntil = lintRRuleSpec({
    dtstart: '20260105T090000',
    tzid: 'America/New_York',
    rrule: 'FREQ=WEEKLY;UNTIL=20260331T235959',
  });
  assert.equal(badLocalUntil.ok, false);
  assert.ok(badLocalUntil.findings.some((f) => f.code === 'UNTIL_MUST_BE_UTC'));

  const badMonthDay = lintRRuleSpec({
    dtstart: '20260131',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=31;UNTIL=20261231',
  });
  assert.equal(badMonthDay.ok, false);
  assert.ok(
    badMonthDay.findings.some((f) => f.code === 'BYMONTHDAY_SILENT_SKIP')
  );

  const badWkst = lintRRuleSpec({
    dtstart: '20260105',
    rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;COUNT=6',
  });
  assert.equal(badWkst.ok, false);
  assert.ok(
    badWkst.findings.some((f) => f.code === 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY')
  );

  const badExdate = lintRRuleSpec({
    dtstart: '20260105T090000',
    tzid: 'America/New_York',
    rrule: 'FREQ=WEEKLY;COUNT=4',
    exdates: ['20260112', '20260119T090000'],
  });
  assert.equal(badExdate.ok, false);
  assert.ok(badExdate.findings.some((f) => f.code === 'EXDATE_TYPE_MISMATCH'));
  assert.ok(badExdate.findings.some((f) => f.code === 'EXDATE_FLOATING_DRIFT'));

  const clean = lintRRuleSpec({
    dtstart: '20260105T090000',
    tzid: 'America/New_York',
    rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=MO;UNTIL=20260331T235959Z',
    exdates: [{ value: '20260119T090000', tzid: 'America/New_York' }],
  });
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.findings, []);
});

test('oracle rejects empty BYDAY and lints lowercase values, invalid COUNT, negative/BYSETPOS BYMONTHDAY, Sunday DTSTART WKST, and EXDATE edge cases', () => {
  assert.throws(
    () =>
      expandWeeklyByDay({
        startDate: '2026-01-05',
        byDay: [],
        interval: 1,
        wkst: 'MO',
        count: 3,
      }),
    RangeError
  );

  const lower = lintRRuleSpec({
    dtstart: '20260105',
    rrule: 'freq=weekly;interval=2;byday=su,mo;count=4',
  });
  assert.equal(lower.ok, false);
  assert.ok(
    lower.findings.some((f) => f.code === 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY')
  );

  for (const badCount of ['COUNT=0', 'COUNT=-5']) {
    const res = lintRRuleSpec({
      dtstart: '20260105',
      rrule: `FREQ=DAILY;${badCount}`,
    });
    assert.equal(res.ok, false);
    assert.ok(res.findings.some((f) => f.code === 'COUNT_INVALID'));
  }

  for (const badDay of [
    'FREQ=MONTHLY;BYMONTHDAY=31;BYSETPOS=-1',
    'FREQ=MONTHLY;BYMONTHDAY=-31',
  ]) {
    const res = lintRRuleSpec({ dtstart: '20260101', rrule: badDay });
    assert.equal(res.ok, false);
    assert.ok(res.findings.some((f) => f.code === 'BYMONTHDAY_SILENT_SKIP'));
  }

  const clampedMonthEnd = lintRRuleSpec({
    dtstart: '20260131',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;COUNT=12',
  });
  assert.equal(clampedMonthEnd.ok, true);

  const sundayStart = lintRRuleSpec({
    dtstart: '20260104',
    rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TU;COUNT=4',
  });
  assert.equal(sundayStart.ok, false);
  assert.ok(
    sundayStart.findings.some(
      (f) => f.code === 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY'
    )
  );

  const invalidEx = lintRRuleSpec({
    dtstart: '20260105T090000',
    tzid: 'America/New_York',
    rrule: 'FREQ=WEEKLY;COUNT=4',
    exdates: ['not-a-date'],
  });
  assert.equal(invalidEx.ok, false);
  assert.ok(invalidEx.findings.some((f) => f.code === 'EXDATE_INVALID'));

  const floatingVsUtc = lintRRuleSpec({
    dtstart: '20260105T090000',
    rrule: 'FREQ=WEEKLY;COUNT=4',
    exdates: ['20260112T090000Z'],
  });
  assert.equal(floatingVsUtc.ok, false);
  assert.ok(
    floatingVsUtc.findings.some((f) => f.code === 'EXDATE_FLOATING_DRIFT')
  );

  // Floating DTSTART requires floating UNTIL without Z.
  const floatingUntilUtc = lintRRuleSpec({
    dtstart: '20260105T090000',
    rrule: 'FREQ=WEEKLY;UNTIL=20260331T235959Z',
  });
  assert.equal(floatingUntilUtc.ok, false);
  assert.ok(
    floatingUntilUtc.findings.some((f) => f.code === 'UNTIL_MUST_BE_FLOATING')
  );

  // Monday DTSTART with BYDAY=SU still diverges between WKST=MO and WKST=SU.
  const mondayStartSundayRule = lintRRuleSpec({
    dtstart: '20260105',
    rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU;COUNT=4',
  });
  assert.equal(mondayStartSundayRule.ok, false);
  assert.ok(
    mondayStartSundayRule.findings.some(
      (f) => f.code === 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY'
    )
  );

  // BYMONTHDAY=0, insufficient BYSETPOS, and INTERVAL=0.
  const zeroMonthDay = lintRRuleSpec({
    dtstart: '20260105',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=0;COUNT=3',
  });
  assert.equal(zeroMonthDay.ok, false);
  assert.ok(zeroMonthDay.findings.some((f) => f.code === 'BYMONTHDAY_INVALID'));

  const unsafeSetPos = lintRRuleSpec({
    dtstart: '20260101',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=1,31;BYSETPOS=2;COUNT=3',
  });
  assert.equal(unsafeSetPos.ok, false);
  assert.ok(
    unsafeSetPos.findings.some((f) => f.code === 'BYMONTHDAY_SILENT_SKIP')
  );

  const yearlyJan31 = lintRRuleSpec({
    dtstart: '20260131',
    rrule: 'FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=31;COUNT=3',
  });
  assert.equal(yearlyJan31.ok, true);

  const zeroInterval = lintRRuleSpec({
    dtstart: '20260105',
    rrule: 'FREQ=WEEKLY;INTERVAL=0;COUNT=3',
  });
  assert.equal(zeroInterval.ok, false);
  assert.ok(zeroInterval.findings.some((f) => f.code === 'INTERVAL_INVALID'));

  // Impossible calendar date, tzid on UTC Z timestamp, and duplicate RRULE key.
  assert.equal(
    lintRRuleSpec({ dtstart: '20260230', rrule: 'FREQ=DAILY;COUNT=2' })
      .findings[0].code,
    'DTSTART_INVALID'
  );
  assert.equal(
    lintRRuleSpec({
      dtstart: '20260105T090000Z',
      tzid: 'America/New_York',
      rrule: 'FREQ=DAILY;COUNT=2',
    }).findings[0].code,
    'DTSTART_INVALID'
  );
  assert.throws(
    () =>
      lintRRuleSpec({
        dtstart: '20260105',
        rrule: 'FREQ=DAILY;COUNT=2;COUNT=5',
      }),
    /Duplicate RRULE part: COUNT/u
  );

  // Missing FREQ, lowercase rrule: prefix, invalid UNTIL date, ordinal WEEKLY BYDAY,
  // non-decimal BYMONTHDAY tokens, and deduplicated/BYDAY-aware BYSETPOS checks.
  assert.equal(
    lintRRuleSpec({ dtstart: '20260105', rrule: '' }).findings[0].code,
    'FREQ_MISSING'
  );
  assert.ok(
    lintRRuleSpec({
      dtstart: '20260105',
      rrule: 'rrule:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO',
    }).findings.some((f) => f.code === 'WKST_IMPLICIT_BIWEEKLY_BOUNDARY')
  );
  assert.equal(
    lintRRuleSpec({
      dtstart: '20260105',
      rrule: 'FREQ=DAILY;UNTIL=20260230',
    }).findings[0].code,
    'UNTIL_INVALID'
  );
  assert.equal(
    lintRRuleSpec({
      dtstart: '20260105',
      rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=1SU',
    }).findings[0].code,
    'WEEKLY_BYDAY_ORDINAL_INVALID'
  );
  assert.equal(
    lintRRuleSpec({
      dtstart: '20260105',
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=0x10,1e1;COUNT=3',
    }).findings[0].code,
    'BYMONTHDAY_INVALID'
  );
  for (const rrule of [
    'FREQ=MONTHLY;BYMONTHDAY=28,28,31;BYSETPOS=2',
    'FREQ=MONTHLY;BYMONTHDAY=28,-1,31;BYSETPOS=2',
    'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
  ]) {
    assert.ok(
      lintRRuleSpec({ dtstart: '20260101', rrule }).findings.some(
        (f) => f.code === 'BYMONTHDAY_SILENT_SKIP'
      ),
      `expected BYMONTHDAY_SILENT_SKIP for ${rrule}`
    );
  }
});
